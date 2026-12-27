import { app, type EngineInterface } from '../app/state.ts'
import { git, GitError, runGit } from '../io/git.ts'
import { baseName, dirName, joinPath } from '../io/paths.ts'
import { parseStatus, type Change } from './status.ts'

export function repoRoot(): string {
  if (app.scm.root === undefined) throw new Error('This folder is not in a Git repository')
  return app.scm.root
}

export function changePath(change: Change): string {
  return joinPath(repoRoot(), change.path)
}

export async function findRepo($: EngineInterface): Promise<void> {
  const found = await runGit($, ['rev-parse', '--show-toplevel', '--absolute-git-dir'], { cwd: app.cwd, isBackground: true })
  const [root, gitDir] = found.stdout.split('\n')
  app.scm.root = found.exitCode === 0 && root ? root : undefined
  app.scm.gitDir = gitDir ?? ''
}

/** Reads the repository's state again; answers whether anything on screen changed. */
export async function refreshStatus($: EngineInterface): Promise<boolean> {
  const { scm } = app
  if (scm.root === undefined) return false
  const raw = await git($, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all'], { cwd: scm.root, isBackground: true })
  if (raw === scm.raw) return false
  scm.raw = raw
  scm.status = parseStatus(raw)
  if (scm.isMessageHandedOver && scm.status.stagedKey === '') {
    scm.isMessageHandedOver = false
    scm.message.set('')
  }
  scm.letters = new Map()
  scm.changedDirs = new Map()
  for (const change of scm.status.changes) {
    const path = joinPath(scm.root, change.path)
    scm.letters.set(path, change.letter)
    for (let dir = dirName(path); dir.length > scm.root.length; dir = dirName(dir)) {
      const isNew = change.letter === 'U' || change.letter === 'A'
      scm.changedDirs.set(dir, isNew && scm.changedDirs.get(dir) !== 'M' ? 'U' : 'M')
    }
  }
  const known = new Set(scm.status.changes.map(changeKey))
  scm.marks = new Set([...scm.marks].filter((key) => known.has(key)))
  return true
}

export function changeKey(change: Change): string {
  return `${change.section}:${change.path}`
}

/** Text of a Git object like `HEAD:src/a.ts` or `:0:src/a.ts`; undefined when there is none. */
export async function readBlob($: EngineInterface, spec: string): Promise<string | undefined> {
  const result = await runGit($, ['cat-file', 'blob', spec], { cwd: repoRoot(), isBackground: true })
  if (result.isStdoutTruncated) throw new Error('This version is too large to show')
  return result.exitCode === 0 ? result.stdout : undefined
}

export async function stage($: EngineInterface, changes: readonly Change[]): Promise<void> {
  if (changes.length > 0) await git($, ['add', '-A', '--', ...pathsOf(changes)], { cwd: repoRoot() })
}

export async function unstage($: EngineInterface, changes: readonly Change[]): Promise<void> {
  if (changes.length > 0) await git($, ['reset', '-q', '--', ...pathsOf(changes)], { cwd: repoRoot() })
}

/** The conflicted files whose text on disk still holds conflict markers. */
export async function filesWithMarkers($: EngineInterface, changes: readonly Change[]): Promise<string[]> {
  const paths = changes.filter((c) => c.section === 'conflicts').map((c) => c.path)
  if (paths.length === 0) return []
  const args = ['grep', '-l', '-z', '-I', '-E', '--no-color', '-e', '^(<{7}|>{7})( |$)', '--', ...paths]
  const found = await runGit($, args, { cwd: repoRoot(), isBackground: true })
  // 1 is how grep says that nothing matched
  if (found.exitCode > 1) throw new GitError(args, found)
  // Git names a conflicted file once for each side
  return [...new Set(found.stdout.split('\0').filter((path) => path !== ''))]
}

/** Whether Git waits for a commit that finishes a merge. */
export async function isMerging($: EngineInterface): Promise<boolean> {
  return $.fs.exists(joinPath(app.scm.gitDir, 'MERGE_HEAD'))
}

/** A rename is two paths to Git, and leaving one out would split it. */
function pathsOf(changes: readonly Change[]): string[] {
  return changes.flatMap((c) => (c.origPath === undefined ? [c.path] : [c.path, c.origPath]))
}

/** Replaces a file's staged text, leaving the file on disk alone. */
export async function writeIndex($: EngineInterface, path: string, text: string, expected: string): Promise<void> {
  const cwd = repoRoot()
  const filter = await git($, ['check-attr', '-z', 'filter', '--', path], { cwd })
  if (!['unspecified', 'unset'].includes(filter.split('\0')[2] ?? '')) throw new Error('Git transforms this file when it is staged, so only the whole file can be staged')
  const entry = /^(\d+) ([0-9a-f]+) 0\t/.exec(await git($, ['ls-files', '-s', '-z', '--', path], { cwd }))
  if (!entry) throw new Error('Only a file Git already tracks can be staged in parts')
  const current = await readBlob($, entry[2]!)
  if (current !== expected) throw new Error('The staged version changed. Look again, then repeat.')
  const id = (await git($, ['hash-object', '-w', '--stdin'], { cwd, stdin: text })).trim()
  await git($, ['update-index', '--cacheinfo', `${entry[1]},${id},${path}`], { cwd })
}

/** Throws away a file's unstaged changes, keeping a copy so the last discard can be undone. */
export async function discardFile($: EngineInterface, change: Change): Promise<void> {
  if (change.path.endsWith('/')) throw new Error('This folder is a repository of its own, so Canopy leaves it alone')
  const path = changePath(change)
  const isOnDisk = await $.fs.exists(path)
  if (isOnDisk && (await $.fs.stat(path)).isLink) throw new Error('Canopy does not discard links')
  const backup = isOnDisk ? await backUp($, path) : undefined
  if (change.letter === 'U') await $.fs.remove(path)
  else await git($, ['restore', '--worktree', '--', change.path], { cwd: repoRoot() })
  await rememberDiscard($, path, backup)
}

export async function discardLines($: EngineInterface, path: string, text: string, expected: string): Promise<void> {
  const { version } = await $.fs.stat(path)
  if ((await $.fs.read(path)) !== expected || version === undefined) throw new Error('The file changed on disk. Look again, then repeat.')
  const backup = await backUp($, path)
  const written = await $.fs.write(path, text, { ifVersion: version })
  if (!written.isSet) throw new Error('The file changed on disk. Look again, then repeat.')
  await rememberDiscard($, path, backup)
}

async function backUp($: EngineInterface, path: string): Promise<string> {
  const backup = joinPath(app.scm.gitDir, `canopy/discarded/${await $.clock.now()}-${baseName(path)}`)
  await $.fs.copy(path, backup)
  return backup
}

async function rememberDiscard($: EngineInterface, path: string, backup: string | undefined): Promise<void> {
  const after = (await $.fs.exists(path)) ? await $.fs.read(path).catch(() => undefined) : undefined
  app.scm.discards.push({ path, ...(backup === undefined ? {} : { backup }), ...(after === undefined ? {} : { after }) })
}

export async function undoDiscard($: EngineInterface): Promise<string> {
  const last = app.scm.discards.at(-1)
  if (!last) throw new Error('Nothing to undo')
  const now = (await $.fs.exists(last.path)) ? await $.fs.read(last.path) : undefined
  if (now !== last.after) throw new Error(`${baseName(last.path)} changed since. Its discarded version is kept in ${last.backup ?? 'Git'}`)
  if (last.backup) await $.fs.copy(last.backup, last.path)
  else await $.fs.remove(last.path)
  app.scm.discards.pop()
  return last.path
}
