import { app, type EngineInterface, type TreeRow } from '../app/state.ts'
import { runGit } from '../io/git.ts'
import { baseName, dirName, isInside, joinPath, relativePath } from '../io/paths.ts'

/** Folders re-read on each poll; beyond this, `R` still refreshes everything. */
const MAX_POLLED_DIRS = 40
const MAX_WALKED_FILES = 20_000
const MAX_WALKED_DIRS = 2000
const SKIPPED_IN_WALK = new Set(['.git', 'node_modules', '.venv', 'target', 'dist', '.next', '__pycache__'])

/** Reads one folder; answers whether its content differs from what the tree had. */
export async function loadDir($: EngineInterface, dir: string): Promise<boolean> {
  const listed = await $.fs.list(dir)
  const entries = await Promise.all(listed.filter((e) => e.name !== '.git').map(async (e) => ({ name: e.name, isDir: e.isLink ? await isDirLink($, joinPath(dir, e.name)) : e.kind === 'dir' })))
  entries.sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name, undefined, { numeric: true }))
  const known = app.tree.entries.get(dir)
  const isSame = known !== undefined && known.length === entries.length && known.every((e, at) => e.name === entries[at]!.name && e.isDir === entries[at]!.isDir)
  if (isSame) return false
  app.tree.entries.set(dir, entries)
  await markIgnored($, dir, entries.map((e) => joinPath(dir, e.name)))
  return true
}

async function isDirLink($: EngineInterface, path: string): Promise<boolean> {
  // A broken link has nothing to stat; it is listed as a file
  return $.fs.stat(path).then((s) => s.kind === 'dir', () => false)
}

async function markIgnored($: EngineInterface, dir: string, paths: string[]): Promise<void> {
  const { ignored } = app.tree
  for (const path of paths) ignored.delete(path)
  if (app.scm.root === undefined || paths.length === 0) return
  if (ignored.has(dir)) return void paths.forEach((path) => ignored.add(path))
  const found = await $.process.run(['git', 'check-ignore', '--stdin', '-z'], { cwd: app.scm.root, stdin: paths.join('\0') + '\0' })
  for (const path of found.stdout.split('\0')) if (path !== '') ignored.add(path)
}

export function rebuildRows(): void {
  const { tree } = app
  const at = tree.rows[tree.cursor]?.path
  tree.rows = []
  addRows(app.cwd, 0)
  const found = tree.rows.findIndex((row) => row.path === at)
  tree.cursor = Math.max(0, Math.min(found < 0 ? tree.cursor : found, tree.rows.length - 1))
}

function addRows(dir: string, depth: number): void {
  const { tree } = app
  for (const entry of tree.entries.get(dir) ?? []) {
    const path = joinPath(dir, entry.name)
    if (!tree.showsHidden && entry.name.startsWith('.')) continue
    if (!tree.showsIgnored && tree.ignored.has(path)) continue
    const isOpen = entry.isDir && tree.open.has(path)
    const row: TreeRow = { path, name: entry.name, depth, isDir: entry.isDir, isOpen }
    tree.rows.push(row)
    if (isOpen) addRows(path, depth + 1)
  }
}

export async function openDir($: EngineInterface, path: string): Promise<void> {
  if (!app.tree.entries.has(path)) await loadDir($, path)
  app.tree.open.add(path)
  rebuildRows()
}

export function closeDir(path: string): void {
  app.tree.open.delete(path)
  rebuildRows()
}

/** Opens the folders above a path and puts the cursor on it. */
export async function reveal($: EngineInterface, path: string): Promise<void> {
  if (!isInside(app.cwd, path)) return
  const parents: string[] = []
  for (let dir = dirName(path); dir.length > app.cwd.length; dir = dirName(dir)) parents.unshift(dir)
  const { open } = app.tree
  for (const dir of [app.cwd, ...parents]) if (!app.tree.entries.has(dir)) await loadDir($, dir)
  // Typing on in a search starts over from another set of open folders
  if (open !== app.tree.open) return
  for (const dir of parents) open.add(dir)
  rebuildRows()
  const at = app.tree.rows.findIndex((row) => row.path === path)
  if (at >= 0) app.tree.cursor = at
}

export async function pollDirs($: EngineInterface): Promise<boolean> {
  const dirs = [app.cwd, ...[...app.tree.open].filter((dir) => app.tree.entries.has(dir))].slice(0, MAX_POLLED_DIRS)
  const changed = await Promise.all(dirs.map((dir) => loadDir($, dir).catch(() => forgetDir(dir))))
  if (!changed.includes(true)) return false
  rebuildRows()
  return true
}

/** A folder that can no longer be read was removed or renamed. */
function forgetDir(dir: string): boolean {
  app.tree.open.delete(dir)
  return app.tree.entries.delete(dir)
}

/** Lists every file for the finder and tree search, relative to the working folder. */
export async function loadIndex($: EngineInterface): Promise<void> {
  if (app.scm.root === undefined) {
    app.tree.index = await walk($)
    return
  }
  const listed = await runGit($, ['ls-files', '-co', '--exclude-standard', '-z', '--deduplicate'], { cwd: app.cwd, isBackground: true })
  const paths = listed.stdout.split('\0')
  // Output cut in the middle of a name would name a file that does not exist
  if (listed.isStdoutTruncated) paths.pop()
  app.tree.index = paths.filter((path) => path !== '').sort()
}

async function walk($: EngineInterface): Promise<string[]> {
  const files: string[] = []
  const queue = [app.cwd]
  for (let n = 0; n < queue.length && n < MAX_WALKED_DIRS && files.length < MAX_WALKED_FILES; n++) {
    // A folder without read permission is simply not searchable
    for (const entry of await $.fs.list(queue[n]!).catch(() => [])) {
      const path = joinPath(queue[n]!, entry.name)
      if (entry.kind === 'file') files.push(relativePath(app.cwd, path))
      else if (entry.kind === 'dir' && !entry.isLink && !SKIPPED_IN_WALK.has(entry.name)) queue.push(path)
    }
  }
  return files.sort()
}

/** Files matching the tree search, in tree order; a match in the name beats one in a folder. */
export function searchMatches(query: string): string[] {
  const needle = query.toLowerCase()
  if (needle === '') return []
  const inName = app.tree.index.filter((path) => baseName(path).toLowerCase().includes(needle))
  return inName.length > 0 ? inName : app.tree.index.filter((path) => path.toLowerCase().includes(needle))
}

export async function goToMatch($: EngineInterface, direction: 1 | -1): Promise<void> {
  const matches = searchMatches(app.tree.query)
  if (matches.length === 0) throw new Error(app.tree.query === '' ? 'Search first with /' : `Not found: ${app.tree.query}`)
  const row = app.tree.rows[app.tree.cursor]
  const here = row ? matches.indexOf(relativePath(app.cwd, row.path)) : -1
  const next = here < 0 ? (direction === 1 ? 0 : matches.length - 1) : (here + direction + matches.length) % matches.length
  await reveal($, joinPath(app.cwd, matches[next]!))
  app.notice = { text: `/${app.tree.query}  ${next + 1} of ${matches.length}`, isError: false }
}
