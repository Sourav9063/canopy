import { app, isModified, touch, type EngineInterface, type FileView } from '../app/state.ts'
import { ask, say } from '../app/feedback.ts'
import { recordEdit } from '../app/context.ts'
import { formatText, parseText } from '../editor/text.ts'
import { Vim } from '../editor/vim.ts'
import { coloredText, outdateColors } from '../io/highlight.ts'
import { baseName, isInside, relativePath } from '../io/paths.ts'
import { diffLines } from '../scm/diff.ts'
import { readBlob } from '../scm/repo.ts'
import { showView } from './open.ts'

const MAX_FILE_BYTES = 4 * 1024 * 1024
const MAX_RECENT = 50

export type Place = { row: number; col?: number; /** Text to search for, starting at this place. */ query?: string }

function goToPlace(vim: Vim, { row, col = 0, query }: Place): void {
  if (query === undefined) vim.moveTo({ row, col })
  else vim.showMatch(query, { row, col })
}

export async function openFile($: EngineInterface, path: string, place?: Place, takesKeys = (): boolean => true): Promise<void> {
  const known = app.view
  if (known?.kind === 'file' && known.path === path) {
    if (place) goToPlace(known.vim, place)
    return showView($, known, takesKeys)
  }
  const { text, version } = await readText($, path)
  const { lines, format } = parseText(text)
  const vim = new Vim(lines)
  if (place) goToPlace(vim, place)
  const view: FileView = { kind: 'file', path, vim, format, version, saved: vim.lines, color: coloredText(path), left: 0, isConflicted: false }
  app.lastPath = path
  const name = relativePath(app.cwd, path)
  app.recent = [name, ...app.recent.filter((p) => p !== name)].slice(0, MAX_RECENT)
  await showView($, view, takesKeys)
  await loadHead($, view)
}

async function readText($: EngineInterface, path: string): Promise<{ text: string; version: number }> {
  const stat = await $.fs.stat(path)
  if (stat.kind !== 'file') throw new Error(`${baseName(path)} is not a regular file`)
  if (stat.size > MAX_FILE_BYTES) throw new Error(`${baseName(path)} is larger than 4 MB`)
  if (stat.version === undefined) throw new Error(`${baseName(path)} cannot be opened safely`)
  const text = await $.fs.read(path)
  // Bytes that are not text would come back changed, and a save would write them that way
  if (text.includes('\0') || text.includes('\uFFFD')) throw new Error(`${baseName(path)} is not a UTF-8 text file`)
  return { text, version: stat.version }
}

/** Reads the committed version, which the change marks compare with. */
export async function loadHead($: EngineInterface, view: FileView): Promise<void> {
  const { root } = app.scm
  if (root === undefined || !isInside(root, view.path)) return
  const text = await readBlob($, `HEAD:${relativePath(root, view.path)}`)
  if (text === undefined) return
  view.head = parseText(text).lines
  refreshMarks(view)
  touch()
}

export function refreshMarks(view: FileView): void {
  if (view.head) view.gitDiff = diffLines(view.head, view.vim.lines)
}

export async function saveFile($: EngineInterface, view: FileView): Promise<boolean> {
  const from = formatText(view.saved, view.format)
  const lines = view.vim.lines
  const to = formatText(lines, view.format)
  const written = await $.fs.write(view.path, to, { ifVersion: view.version })
  if (!written.isSet) {
    view.isConflicted = true
    say($, 'Not saved: the file changed on disk.  :e! loads it   :w! keeps yours', true)
    return false
  }
  view.version = written.version
  view.saved = lines
  view.isConflicted = false
  if (app.options.attachesEdits) recordEdit(view.path, from, to)
  refreshMarks(view)
  say($, `Saved ${relativePath(app.cwd, view.path)}`)
  $.ui.invalidate('ui.render')
  return true
}

/** Saves over a version from someone else, after the user asked for exactly that. */
export async function overwriteFile($: EngineInterface, view: FileView): Promise<boolean> {
  const { text, version } = await readText($, view.path).catch(() => ({ text: '', version: 0 }))
  const theirs = parseText(text)
  view.saved = theirs.lines
  view.version = version
  return saveFile($, view)
}

export async function reloadFile($: EngineInterface, view: FileView): Promise<void> {
  const { text, version } = await readText($, view.path)
  const { lines, format } = parseText(text)
  Object.assign(view, { version, format, isConflicted: false })
  view.vim.replaceAll(lines)
  view.saved = view.vim.lines
  outdateColors(view.color, 0)
  view.vim.dirtyFrom = Infinity
  refreshMarks(view)
  touch()
}

/** Follows changes made by Claude or another program. Unsaved work is never replaced. */
export async function checkDisk($: EngineInterface, view: FileView): Promise<void> {
  if (view.isConflicted) return
  const stat = await $.fs.stat(view.path).catch(() => undefined)
  if (stat?.version === view.version || app.view !== view) return
  if (stat && !isModified(view) && !view.vim.isTyping) return reloadFile($, view)
  if (!stat && view.version === 0) return
  view.isConflicted = true
  say($, stat ? 'Changed on disk while you were editing.  :e! loads it   :w! keeps yours' : 'Deleted on disk.  :w! writes it again', true)
}

/** Runs `then` once no unsaved change would be lost by it. */
export function leaveFile($: EngineInterface, then: () => void): void {
  const { view } = app
  if (view?.kind !== 'file' || !isModified(view)) return then()
  ask(`Save changes to ${baseName(view.path)}?  y yes  n no  Esc stay`, () => {
    saveFile($, view).then((isSaved) => isSaved && then(), (error: unknown) => say($, String(error), true))
  }, () => {
    view.vim.lines = view.saved
    then()
  })
}

