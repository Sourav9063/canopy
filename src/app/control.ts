import { baseName, joinPath, relativePath } from '../io/paths.ts'
import { commit, draftMessage, fetchRemote, pull, push } from '../scm/commands.ts'
import { changeKey, changePath, discardFile, filesWithMarkers, refreshStatus, stage, undoDiscard, unstage } from '../scm/repo.ts'
import { allChanges, changesIn, scmRows, shownIn, type ScmRow } from '../scm/rows.ts'
import type { Change, Section } from '../scm/status.ts'
import { latestTurn, openReplay, play, stepFile, stepReplay, stepTurn } from '../replay/player.ts'
import { closeDir, loadDir, loadIndex, openDir, pollDirs, rebuildRows, reveal, searchTree } from '../tree/model.ts'
import { alignSides, applyLayout, discardAtCursor, goToHunk, openNextChange, switchSide, toggleStaged } from '../view/diff.ts'
import { leaveFile, openFile, overwriteFile, refreshMarks, reloadFile, saveFile } from '../view/file.ts'
import { closeView, placeRow, showView } from '../view/open.ts'
import { outdateColors } from '../io/highlight.ts'
import { LineInput } from '../editor/line-input.ts'
import { Vim } from '../editor/vim.ts'
import { attachChange, attachMentions, attachPaths, attachSelection } from './attach.ts'
import { ask, say, start } from './feedback.ts'
import { KEY_REPEAT_MS, LEADER_MS } from './keys.ts'
import { holdDraft } from './prompt-box.ts'
import { HELP } from './help.ts'
import { acceptPicker, closePicker, enterResults, filterPicker, markKey, openBranches, openFinder, openTextSearch, pickedMentions } from './picker.ts'
import { movePreview, previewChange, previewFile } from './preview.ts'
import { activeVim, app, isPreviewing, isTyping, touch, type DiffView, type EngineInterface, type FileView, type Focus, type View } from './state.ts'

const PANE_ID = 'canopy'
const BUTTON_COUNT = 3
/** Claude Code docks a pane at the side from this width; below it, the pane would sit above the prompt for good. */
const MIN_DOCK_COLUMNS = 110

/** Whether a key press belongs to the mod; anything else stays with Claude Code. */
export function handleKey($: EngineInterface, key: string): boolean {
  touch()
  if (app.confirm) return answerConfirm(key)
  if (isTyping()) return typeKey($, key)
  app.notice = undefined
  if (app.hasLeader) {
    // Two spaces lead at the prompt, so a second one here is habit
    if (key === ' ') return true
    app.hasLeader = false
    runLeader($, key)
    return true
  }
  if (key === ' ' && !wantsRawKey()) {
    app.hasLeader = true
    return true
  }
  if (app.focus === 'view' && app.view) return viewKey($, app.view, key)
  if ((key === 'n' || key === 'N') && isPreviewing()) {
    movePreview($, key === 'n' ? 1 : -1)
    return true
  }
  if (app.focus === 'commit') return buttonKey($, key)
  if (app.focus === 'picker') return pickerListKey($, key)
  return app.focus === 'files' ? filesKey($, key) : scmKey($, key)
}

/** Vim is waiting for the character of a command like `f` or `r`, where a space is a space. */
function wantsRawKey(): boolean {
  return app.focus === 'view' && app.view !== undefined && activeVim(app.view).pendingKeys !== ''
}

function answerConfirm(key: string): boolean {
  const { confirm } = app
  if (key === 'y' || key === 'Y') {
    app.confirm = undefined
    confirm?.onYes()
  } else if (key === 'n' || key === 'N') {
    app.confirm = undefined
    confirm?.onNo?.()
  } else if (key === 'Esc' || key === 'q') app.confirm = undefined
  return true
}

// ---- focus ----

export async function focusOn($: EngineInterface, focus: Focus): Promise<void> {
  // Held already after the leader keys: then nothing is awaited, and the next key finds the new focus
  if (focus !== 'prompt' && !app.isDraftHeld) await holdDraft($)
  // Text matches stay listed beside the file they opened, until the tree is wanted back
  if (app.picker && (app.picker.kind !== 'text' || focus === 'files')) app.picker = undefined
  app.prefix = ''
  app.hasLeader = false
  app.focus = focus === 'view' && !app.view ? 'prompt' : focus
  touch()
  if (focus !== 'prompt' && focus !== 'view') await openSidebar($)
}

export async function openSidebar($: EngineInterface): Promise<void> {
  if (app.isSidebarOpen && app.sidebarSeat === 'pane') return
  app.isSidebarOpen = true
  start($, Promise.all([refreshStatus($), pollDirs($)]))
  if (app.columns > 0 && app.columns < MIN_DOCK_COLUMNS) {
    app.sidebarSeat = 'band'
    return
  }
  const opened = await openPane($)
  app.sidebarSeat = opened.isPlaced ? 'pane' : 'band'
}

/** Shows the sidebar beside a new session, where Claude Code has room to dock it unasked. The prompt keeps the keyboard. */
export async function openAtStart($: EngineInterface): Promise<void> {
  const { isPlaced } = await openPane($)
  // The user was faster, and their own request decided where the sidebar goes
  if (app.isSidebarOpen) return
  // An undrawn pane would show up by itself once the window is wider
  if (!isPlaced) return $.ui.close({ id: PANE_ID })
  app.isSidebarOpen = true
  touch()
  await Promise.all([refreshStatus($), pollDirs($)])
  touch()
}

function openPane($: EngineInterface) {
  return $.ui.open({ id: PANE_ID, title: 'Canopy', columns: app.options.sidebarWidth, rows: 16, backgroundColor: 'transparent' })
}

function toPrompt(): boolean {
  if (app.picker && app.picker.kind !== 'text') app.picker = undefined
  app.focus = 'prompt'
  return true
}

/** Commands that work the same wherever the mod has the keyboard, and after two spaces at the prompt. */
export function runLeader($: EngineInterface, key: string): void {
  const { view } = app
  switch (key) {
    case 'e': return start($, focusOn($, 'files'))
    case 's': return start($, focusOn($, 'scm'))
    case 'f': return start($, Promise.all([openFinder($), openSidebar($)]))
    case 't': return start($, Promise.all([openTextSearch($), openSidebar($)]))
    case 'b': return start($, Promise.all([openBranches($), openSidebar($)]))
    case 'r': return leaveFile($, () => start($, openReplay($)))
    case ' ': case 'o': return start($, returnToFile($))
    case '?': return leaveFile($, () => start($, showHelp($)))
    case 'p': toPrompt(); return
    case 'x': return removeLastChip($)
    case 'Enter': case 'S-Enter': handleKey($, 'S-Enter'); return
    case 'g': return start($, draftMessage($))
    case 'Esc':
      if (view) return closeAndLeave($)
      toPrompt()
      return
    case 'q': return start($, closeAll($))
    case 'a': return attachWhole($)
  }
  if (view && app.focus === 'view') {
    if (key === 'w' && view.kind === 'file') return start($, saveFile($, view))
    if (key === 'd' || key === 'u') {
      activeVim(view).feed(key === 'd' ? 'HalfDown' : 'HalfUp')
      return
    }
  }
}

async function closeAll($: EngineInterface): Promise<void> {
  leaveFile($, () => {
    if (app.view) closeView($)
    app.isSidebarOpen = false
    toPrompt()
    start($, $.ui.close({ id: PANE_ID }))
  })
}

async function returnToFile($: EngineInterface): Promise<void> {
  if (app.view) {
    await focusOn($, 'view')
    return placeRow($)
  }
  if (app.lastPath === undefined) throw new Error('No file opened yet')
  await openFile($, app.lastPath)
}

async function showHelp($: EngineInterface): Promise<void> {
  await showView($, { kind: 'text', title: 'Canopy keys', vim: new Vim(HELP.split('\n'), true), left: 0 })
}

function removeLastChip($: EngineInterface): void {
  const removed = app.chips.pop()
  if (!removed) return say($, 'Nothing is attached')
  say($, removed.kind === 'edit' ? `Claude will not be told about the edit of ${baseName(removed.path)}` : 'Removed the last attachment')
  $.ui.invalidate('ui.render')
}

function attachWhole($: EngineInterface): void {
  const { view } = app
  if (app.focus === 'scm') {
    const row = scmRows()[app.scm.cursor]
    if (row?.type === 'change') start($, attachChange($, row.change))
    return
  }
  if (view && view.kind !== 'text') return attachPaths($, [relativePath(app.cwd, view.path)])
  if (app.focus === 'files') filesKey($, 'S-Enter')
}

/** Closes the open view; the list it came from gets the keyboard back. */
function closeAndLeave($: EngineInterface): void {
  leaveFile($, () => {
    const { view } = app
    closeView($)
    if (app.focus !== 'view') return
    const isChange = view?.kind === 'diff' && view.source.type === 'change'
    app.focus = isChange && app.isSidebarOpen ? 'scm' : 'prompt'
  })
}

// ---- typing ----

/** Adds typed or pasted text where the user is typing; `erased` characters before it go first. */
export function typeText($: EngineInterface, text: string, erased: number): void {
  touch()
  app.notice = undefined
  const input = activeInput()
  const vim = app.view && activeVim(app.view)
  if (erased > 0) app.hasLeader = false
  for (let n = 0; n < erased; n++) input ? input.feed('BS') : vim?.feed('BS')
  if (text !== '') {
    // Keys pressed fast can arrive together; a paste that merely holds spaces is text
    if (input && /^ +\S?$|^\S$/.test(text)) {
      if ([...text].some((ch) => typeInField($, input, ch))) return
    } else if (input) input.insert(text)
    else if (vim) [...text].length === 1 ? vim.feed(text) : vim.paste(text)
  }
  afterTyping($)
}

/** Leader keys that make sense from a text field. */
const FIELD_LEADER_KEYS = 'esftbrpgx?'
let lastSpace = { at: 0, input: undefined as LineInput | undefined, cursor: -1 }

/** Types one character; true when it completed a command after two quick spaces, which then leave the text. */
function typeInField($: EngineInterface, input: LineInput, ch: string): boolean {
  const now = Date.now()
  const before = input.text.slice(0, input.cursor)
  if (app.hasLeader) {
    app.hasLeader = false
    // A held space, or three in the middle of text, are spaces
    const isLastFile = ch === ' ' && before.trim() === '' && now - lastSpace.at >= KEY_REPEAT_MS
    if (before.endsWith('  ') && (isLastFile || FIELD_LEADER_KEYS.includes(ch))) {
      input.feed('BS')
      input.feed('BS')
      afterTyping($)
      app.tree.search = undefined
      app.scm.search = undefined
      runLeader($, ch)
      return true
    }
  } else if (ch === ' ' && lastSpace.input === input && lastSpace.cursor === input.cursor && now - lastSpace.at < LEADER_MS) {
    // Two spaces after a sentence are how some people type
    app.hasLeader = !/[.!?:] $/.test(before)
  }
  input.insert(ch)
  if (ch === ' ') lastSpace = { at: now, input, cursor: input.cursor }
  return false
}

function activeInput(): LineInput | undefined {
  if (app.focus === 'commit') return app.scm.message
  if (app.focus === 'picker') return app.picker?.input
  if (app.focus === 'files') return app.tree.search
  if (app.focus === 'scm') return app.scm.search
  return undefined
}

function afterTyping($: EngineInterface): void {
  if (app.focus === 'picker') filterPicker($)
  if (app.focus === 'files' && app.tree.search) searchTree(app.tree.search.text)
  if (app.focus === 'scm' && app.scm.search) {
    app.scm.query = app.scm.search.text
    app.scm.cursor = firstChange()
  }
  if (app.focus === 'view' && app.view) afterVim(app.view)
}

function typeKey($: EngineInterface, key: string): boolean {
  app.notice = undefined
  if (app.hasLeader) {
    app.hasLeader = false
    if (key === 'Esc') return true
  }
  if (app.focus === 'view' && app.view) {
    vimKey($, app.view, key)
    return true
  }
  switch (app.focus) {
    case 'picker': return pickerKey($, key)
    case 'commit':
      if (key === 'Esc') app.focus = 'scm'
      else if (key === 'Enter' || key === 'Tab') app.scm.button = 0
      else if (key === 'S-Enter') app.scm.message.insert('\n')
      else return app.scm.message.feed(key)
      return true
  }
  const list = app.focus === 'files' ? app.tree : app.scm
  if (key === 'Up' || key === 'Down' || key === 'S-Enter') return app.focus === 'files' ? filesKey($, key) : scmKey($, key)
  if (key === 'Esc') {
    clearSearch($)
    return true
  }
  if (key === 'Enter' || key === 'Tab') {
    // The matches stay listed, and letters are commands again
    list.search = undefined
    return true
  }
  if (!list.search?.feed(key)) return false
  afterTyping($)
  return true
}

function firstChange(): number {
  return Math.max(0, scmRows().findIndex((row) => row.type === 'change'))
}

/** Ends a search; the tree opens at the match the cursor was on. */
function clearSearch($: EngineInterface): void {
  if (app.focus === 'scm') {
    const row = scmRows()[app.scm.cursor]
    app.scm.search = undefined
    app.scm.query = ''
    const at = scmRows().findIndex((r) => r.type === 'change' && row?.type === 'change' && changeKey(r.change) === changeKey(row.change))
    app.scm.cursor = at < 0 ? firstChange() : at
    return
  }
  const { results } = app.tree
  app.tree.search = undefined
  app.tree.results = undefined
  const path = results?.paths[results.cursor]
  if (path !== undefined) start($, reveal($, joinPath(app.cwd, path)))
}

function pickerKey($: EngineInterface, key: string): boolean {
  const { picker } = app
  if (!picker) return false
  const last = picker.items.length - 1
  switch (key) {
    case 'Esc': closePicker(); return true
    case 'Enter': case 'Tab':
      enterResults($)
      return true
    case 'Down': case 'C-n': picker.cursor = Math.min(last, picker.cursor + 1); return true
    case 'Up': case 'C-p': picker.cursor = Math.max(0, picker.cursor - 1); return true
    case 'S-Enter': addPicked($); return true
  }
  if (!picker.input.feed(key)) return false
  filterPicker($)
  return true
}

function addPicked($: EngineInterface): void {
  const mentions = pickedMentions()
  if (mentions.length > 0) attachMentions($, mentions, app.picker?.kind === 'text' ? 'places' : 'files')
  app.picker?.marks.clear()
}

/** Keys in a picker's results after Tab: the same as in the other lists. */
function pickerListKey($: EngineInterface, key: string): boolean {
  const { picker } = app
  if (!picker) return false
  const moved = listMove(key, picker.cursor, picker.items.length, 15)
  if (moved !== undefined) {
    picker.cursor = moved
    return true
  }
  app.prefix = ''
  switch (key) {
    case 'n': picker.cursor = Math.min(picker.items.length - 1, picker.cursor + 1); return true
    case 'N': picker.cursor = Math.max(0, picker.cursor - 1); return true
    case 'a': case 'S-Enter': addPicked($); return true
    case 'm': {
      const item = picker.items[picker.cursor]
      if (item && picker.kind !== 'branches') toggle(picker.marks, markKey(item))
      picker.cursor = Math.min(picker.items.length - 1, picker.cursor + 1)
      return true
    }
    case 'Enter': case 'l': case 'Right': acceptPicker($); return true
    case 'o':
      if (picker.kind !== 'branches') acceptPicker($, true)
      return true
    case '/':
      picker.input = new LineInput()
      picker.isListing = false
      filterPicker($)
      return true
    case 'Tab': case 'i': picker.isListing = false; return true
    case 'Esc':
      if (picker.marks.size > 0) picker.marks.clear()
      else closePicker()
      return true
    case 'q': closePicker(); return true
  }
  return !key.includes('-')
}

// ---- lists ----

/** Shared list movement: answers the new position, or undefined when the key is not a movement. */
function listMove(key: string, at: number, size: number, page: number): number | undefined {
  const clamp = (n: number) => Math.max(0, Math.min(size - 1, n))
  if (/^[1-9]$/.test(key) || (key === '0' && /^\d+$/.test(app.prefix))) {
    app.prefix += key
    return at
  }
  const count = Number(/^\d+/.exec(app.prefix)?.[0] ?? 0)
  const isAfterG = app.prefix.endsWith('g')
  if (key === 'g' && !isAfterG) {
    app.prefix += 'g'
    return at
  }
  const steps = Math.max(1, count)
  const target = {
    j: at + steps, Down: at + steps, k: at - steps, Up: at - steps, 'C-f': at + page, PgDn: at + page, 'C-b': at - page, PgUp: at - page,
    G: count > 0 ? count - 1 : size - 1, End: size - 1, Home: 0, ...(isAfterG ? { g: count > 0 ? count - 1 : 0 } : {}),
  }[key]
  if (target === undefined) return undefined
  app.prefix = ''
  return clamp(target)
}

/** Takes the pending `g`, `]` or `[` off, so that a command key can read it once. */
function takePrefix(): string {
  const { prefix } = app
  app.prefix = ''
  return prefix
}

export function filesKey($: EngineInterface, key: string): boolean {
  const { tree } = app
  if (tree.results) return resultsKey($, key)
  const moved = /[\][]$/.test(app.prefix) ? undefined : listMove(key, tree.cursor, tree.rows.length, 15)
  if (moved !== undefined) {
    tree.cursor = moved
    return true
  }
  const prefix = takePrefix()
  if (prefix.endsWith(']') || prefix.endsWith('[')) {
    if (key === 'g' || key === 'c') start($, goToChangedFile($, prefix.endsWith(']') ? 1 : -1))
    return true
  }
  const row = tree.rows[tree.cursor]
  switch (key) {
    case ']': case '[': app.prefix = key; return true
    case 'l': case 'Right': case 'Enter':
      if (!row) return true
      if (!row.isDir) previewFile($, row.path)
      else if (!row.isOpen) start($, openDir($, row.path))
      else if (key === 'Enter') closeDir(row.path)
      else tree.cursor = Math.min(tree.rows.length - 1, tree.cursor + 1)
      return true
    case 'o':
      if (row && !row.isDir) previewFile($, row.path, undefined, true)
      return true
    case 'h': case 'Left': case 'BS': {
      if (!row) return true
      if (row.isDir && row.isOpen) closeDir(row.path)
      else tree.cursor = Math.max(0, tree.rows.findLastIndex((r, at) => at < tree.cursor && r.depth < row.depth))
      return true
    }
    case 'S-Enter': case 'a': {
      const paths = tree.marks.size > 0 ? [...tree.marks] : row ? [row.path] : []
      const isDir = (path: string) => tree.entries.has(path) || (row?.path === path && row.isDir)
      if (paths.length > 0) attachPaths($, paths.map((path) => relativePath(app.cwd, path) + (isDir(path) ? '/' : '')))
      tree.marks.clear()
      return true
    }
    case 'm':
      if (row) toggle(tree.marks, row.path)
      tree.cursor = Math.min(tree.rows.length - 1, tree.cursor + 1)
      return true
    case '/':
      tree.search = new LineInput()
      // Letters typed before the file list arrived matched nothing yet
      start($, loadIndex($).then(() => (tree.search ? searchTree(tree.search.text) : undefined)))
      return true
    case 'H': tree.showsHidden = !tree.showsHidden; rebuildRows(); return true
    case 'I': tree.showsIgnored = !tree.showsIgnored; rebuildRows(); return true
    case 'W': tree.open.clear(); rebuildRows(); return true
    case 'R': start($, refreshAll($)); return true
    case 'y':
      if (row) start($, $.ui.copy({ text: relativePath(app.cwd, row.path) }).then(() => say($, 'Copied the path')))
      return true
    case '?': runLeader($, '?'); return true
    case 'Tab': app.focus = 'scm'; return true
    case 'Esc':
      if (tree.marks.size > 0) return tree.marks.clear(), true
      return toPrompt()
    case 'q': return toPrompt()
  }
  return !key.includes('-')
}

/** Keys in the list of search matches. */
function resultsKey($: EngineInterface, key: string): boolean {
  const { tree } = app
  const { results } = tree
  if (!results) return false
  const last = results.paths.length - 1
  const moved = listMove(key, results.cursor, results.paths.length, 15)
  if (moved !== undefined) {
    results.cursor = moved
    return true
  }
  app.prefix = ''
  const name = results.paths[results.cursor]
  const path = name === undefined ? undefined : joinPath(app.cwd, name)
  switch (key) {
    case 'n': results.cursor = results.cursor === last ? 0 : results.cursor + 1; return true
    case 'N': results.cursor = results.cursor === 0 ? Math.max(0, last) : results.cursor - 1; return true
    case 'Enter': case 'l': case 'Right':
      if (path !== undefined) previewFile($, path)
      return true
    case 'o':
      if (path !== undefined) previewFile($, path, undefined, true)
      return true
    case 'S-Enter': case 'a': {
      const paths = tree.marks.size > 0 ? [...tree.marks].map((marked) => relativePath(app.cwd, marked) + (tree.entries.has(marked) ? '/' : '')) : name === undefined ? [] : [name]
      if (paths.length > 0) attachPaths($, paths)
      tree.marks.clear()
      return true
    }
    case 'm':
      if (path !== undefined) toggle(tree.marks, path)
      results.cursor = Math.min(Math.max(0, last), results.cursor + 1)
      return true
    case 'y':
      if (name !== undefined) start($, $.ui.copy({ text: name }).then(() => say($, 'Copied the path')))
      return true
    case '/': case 'i':
      tree.search = new LineInput()
      if (key === 'i') tree.search.set(results.query)
      else tree.results = undefined
      return true
    case '?': runLeader($, '?'); return true
    case 'Tab': app.focus = 'scm'; return true
    case 'Esc': case 'h': case 'Left': case 'BS': clearSearch($); return true
    case 'q': return toPrompt()
  }
  return !key.includes('-')
}

function toggle(set: Set<string>, value: string): void {
  if (!set.delete(value)) set.add(value)
}

async function goToChangedFile($: EngineInterface, direction: 1 | -1): Promise<void> {
  const paths = [...new Set(allChanges().map(changePath))].sort()
  if (paths.length === 0) throw new Error('No changed files')
  const here = app.tree.rows[app.tree.cursor]?.path ?? ''
  const next = direction === 1 ? paths.find((p) => p > here) ?? paths[0]! : paths.findLast((p) => p < here) ?? paths.at(-1)!
  await reveal($, next)
}

export async function refreshAll($: EngineInterface): Promise<void> {
  await refreshStatus($)
  app.tree.entries.clear()
  await Promise.all([app.cwd, ...app.tree.open].map((dir) => loadDir($, dir).catch(() => app.tree.open.delete(dir))))
  rebuildRows()
}

// ---- Source Control ----

function selectedChanges(row: ScmRow | undefined): Change[] {
  if (app.scm.marks.size > 0) return allChanges().filter((c) => app.scm.marks.has(changeKey(c)))
  if (!row) return []
  return row.type === 'section' ? shownIn(row.section) : [row.change]
}

export function scmKey($: EngineInterface, key: string): boolean {
  const { scm } = app
  if (scm.root === undefined) return key === 'Esc' || key === 'q' ? toPrompt() : key === 'Tab' ? ((app.focus = 'files'), true) : !key.includes('-')
  const rows = scmRows()
  if (app.prefix.endsWith('g') && 'cplf'.includes(key)) {
    app.prefix = ''
    if (key === 'c') start($, commit($))
    if (key === 'p') start($, push($))
    if (key === 'l') start($, pull($))
    if (key === 'f') start($, fetchRemote($))
    return true
  }
  const moved = listMove(key, scm.cursor, rows.length, 10)
  if (moved !== undefined) {
    scm.cursor = moved
    return true
  }
  app.prefix = ''
  const row = rows[scm.cursor]
  switch (key) {
    case 'Enter': case 'l': case 'Right': case 'h': case 'Left':
      if (row?.type === 'section') toggle(scm.collapsed, row.section)
      else if (row && key !== 'h' && key !== 'Left') previewChange($, row.change)
      return true
    case 'o':
      if (row?.type === 'change') leaveFile($, () => start($, openFile($, changePath(row.change))))
      return true
    case 's': start($, stageSelected($, row)); return true
    case 'S': case '+': start($, stageAll($)); return true
    case 'U': case '-': start($, unstage($, shownIn('staged')).then(() => refreshStatus($))); return true
    case 'x': askDiscard($, row); return true
    case 'u': start($, undoDiscard($).then((path) => refreshStatus($).then(() => say($, `Restored ${baseName(path)}`)))); return true
    case 'm':
      if (row?.type === 'change') toggle(scm.marks, changeKey(row.change))
      scm.cursor = Math.min(rows.length - 1, scm.cursor + 1)
      return true
    case 'S-Enter': case 'a': addChanges($, row); return true
    case 'c': case 'i':
      // A commit takes every staged file, so none may stay hidden by a search
      if (scm.query !== '') clearSearch($)
      app.focus = 'commit'
      scm.button = undefined
      return true
    case 'b': start($, openBranches($)); return true
    case '/':
      scm.search = new LineInput()
      scm.query = ''
      return true
    case 'n': scm.cursor = Math.min(rows.length - 1, scm.cursor + 1); return true
    case 'N': scm.cursor = Math.max(0, scm.cursor - 1); return true
    case '}': case '{': {
      const heads = rows.flatMap((r, at) => (r.type === 'section' ? [at] : []))
      scm.cursor = (key === '}' ? heads.find((at) => at > scm.cursor) : heads.findLast((at) => at < scm.cursor)) ?? scm.cursor
      return true
    }
    case 'R': start($, refreshAll($)); return true
    case '?': runLeader($, '?'); return true
    case 'Tab': app.focus = 'files'; return true
    case 'Esc':
      if (scm.marks.size > 0) return scm.marks.clear(), true
      if (scm.query !== '') return clearSearch($), true
      return toPrompt()
    case 'q': return toPrompt()
  }
  return !key.includes('-')
}

async function stageSelected($: EngineInterface, row: ScmRow | undefined): Promise<void> {
  const changes = selectedChanges(row)
  // One press does one thing: a mixed selection is staged, a staged one is unstaged
  const isUnstage = changes.every((c) => c.section === 'staged')
  const work = async () => {
    await (isUnstage ? unstage($, changes) : stage($, changes.filter((c) => c.section !== 'staged')))
    app.scm.marks.clear()
    await refreshStatus($)
  }
  const unresolved = await filesWithMarkers($, changes)
  if (unresolved.length === 0) return work()
  const what = unresolved.length === 1 ? `${baseName(unresolved[0]!)} still has` : `${unresolved.length} files still have`
  ask(`${what} conflict markers. Stage anyway?  y / n`, () => start($, work()))
}

/** Staging marks a conflict as resolved, so that takes a key press meant for it. */
async function stageAll($: EngineInterface): Promise<void> {
  await stage($, shownIn('changes'))
  await refreshStatus($)
  if (shownIn('conflicts').length > 0) say($, 'Conflicts are left out. Stage them with s once resolved')
}

function askDiscard($: EngineInterface, row: ScmRow | undefined): void {
  const changes = selectedChanges(row).filter((c) => c.section === 'changes')
  if (changes.length === 0) return say($, 'Only unstaged changes can be discarded. Unstage first with s')
  const what = changes.length === 1 ? baseName(changes[0]!.path) : `${changes.length} files`
  const verb = changes.every((c) => c.letter === 'U') ? 'Delete new' : 'Discard changes in'
  ask(`${verb} ${what}?  y / n`, () => start($, discardAll($, changes, what)))
}

async function discardAll($: EngineInterface, changes: readonly Change[], what: string): Promise<void> {
  try {
    for (const change of changes) await discardFile($, change)
  } finally {
    app.scm.marks.clear()
    await refreshStatus($)
  }
  app.notes.push(`The user discarded uncommitted changes in: ${changes.map((c) => c.path).join(', ')}.`)
  say($, `Discarded ${what}.  u brings it back`)
}

function addChanges($: EngineInterface, row: ScmRow | undefined): void {
  const changes = selectedChanges(row)
  const present = changes.filter((c) => c.letter !== 'D')
  if (present.length > 0) attachPaths($, [...new Set(present.map((c) => relativePath(app.cwd, changePath(c))))])
  for (const change of changes) if (change.letter === 'D') start($, attachChange($, change))
  app.scm.marks.clear()
}

function buttonKey($: EngineInterface, key: string): boolean {
  const { scm } = app
  const at = scm.button ?? 0
  switch (key) {
    case 'Enter': pressButton($, at); return true
    case 'Tab': case 'l': case 'Right': scm.button = (at + 1) % BUTTON_COUNT; return true
    case 'S-Tab': case 'h': case 'Left': scm.button = (at + BUTTON_COUNT - 1) % BUTTON_COUNT; return true
    case 'i': case 'k': case 'Up': case 'c': scm.button = undefined; return true
    case 'j': case 'Down': case 'Esc': case 'q':
      app.focus = 'scm'
      return true
  }
  return !key.includes('-')
}

/** The + and − beside a section's title. */
export function moveSection($: EngineInterface, section: Section): void {
  const changes = shownIn(section)
  start($, (section === 'staged' ? unstage($, changes) : stage($, changes)).then(() => refreshStatus($)))
}

/** The buttons on the commit box's border: Commit, Push, branch. */
export function pressButton($: EngineInterface, button: number): void {
  if (button === 2) start($, openBranches($))
  else if (button === 1) start($, push($))
  else start($, commit($))
}

// ---- view ----

function viewKey($: EngineInterface, view: View, key: string): boolean {
  const vim = activeVim(view)
  if (vim.pendingKeys === '' || app.prefix !== '') {
    const handled = view.kind === 'diff' && view.source.type === 'replay' ? replayKey($, view, key) : commonViewKey($, view, key)
    if (handled) return true
  }
  vimKey($, view, key)
  return true
}

function commonViewKey($: EngineInterface, view: View, key: string): boolean {
  if (key === 'S-Enter') return start($, attachSelection($, view)), true
  const prefix = takePrefix()
  if (prefix === ']' || prefix === '[') return bracketKey($, view, key, prefix === ']' ? 1 : -1), true
  if (prefix === 'C-w') return windowKey($, view, key), true
  if (key === ']' || key === '[' || key === 'C-w') return (app.prefix = key), true
  if (activeVim(view).isVisual && key !== 's' && key !== 'x') return false
  if (view.kind === 'diff') return diffKey($, view, key)
  if (view.kind === 'text' && (key === 'q' || key === 'Esc')) return closeAndLeave($), true
  return false
}

function bracketKey($: EngineInterface, view: View, key: string, direction: 1 | -1): void {
  if (view.kind === 'diff') {
    if (key === 'f') start($, openNextChange($, view, direction))
    if (key === 'c' && !goToHunk(view, direction)) say($, direction === 1 ? 'Last change.  ]f next file' : 'First change.  [f previous file')
    return
  }
  if (view.kind !== 'file' || key !== 'c') return
  refreshMarks(view)
  const starts = view.gitDiff?.hunks.map((h) => Math.min(h.newStart, view.vim.lines.length - 1)) ?? []
  const next = direction === 1 ? starts.find((row) => row > view.vim.row) : starts.findLast((row) => row < view.vim.row)
  if (next === undefined) return say($, 'No more changes in this direction')
  view.vim.moveTo({ row: next, col: 0 })
}

function windowKey($: EngineInterface, view: View, key: string): void {
  const isLeft = key === 'h' || key === 'Left'
  if (view.kind === 'diff' && view.vims.length === 2 && (isLeft || view.side === 0)) return switchSide(view, isLeft ? 0 : 1)
  if (key === 'l' || key === 'Right' || key === 'w' || key === 'C-w') start($, focusOn($, view.kind === 'diff' ? 'scm' : 'files'))
  if (key === 'j' || key === 'Down') toPrompt()
}

function diffKey($: EngineInterface, view: DiffView, key: string): boolean {
  switch (key) {
    case 'Tab': switchSide(view, 1 - view.side); return true
    case 'n': case 'N':
      // During a search these keys go through its matches, until Esc ends it
      if (activeVim(view).query !== '') return false
      bracketKey($, view, 'c', key === 'n' ? 1 : -1)
      return true
    case 'Esc':
      for (const vim of view.vims) vim.query = ''
      return false
    case 's': start($, toggleStaged($, view)); return true
    case 'x':
      if (view.source.type === 'change' && view.source.change.section !== 'changes') say($, 'Unstage it first with s, then discard')
      else ask('Discard this change?  y / n', () => start($, discardAtCursor($, view)))
      return true
    case 't': view.isUnified = view.vims.length === 2; applyLayout(view); return true
    case 'f': view.isFolded = !view.isFolded; applyLayout(view); return true
    case 'Enter': editHere($, view); return true
    case 'q': closeAndLeave($); return true
  }
  return false
}

function editHere($: EngineInterface, view: DiffView): void {
  const row = view.vims[view.side]!.row
  const line = view.meta.slice(row).find((m) => m.new !== undefined)?.new ?? 0
  start($, openFile($, view.path, { row: line }))
}

function replayKey($: EngineInterface, view: DiffView, key: string): boolean {
  const vim = activeVim(view)
  if (key === 'S-Enter') return start($, attachSelection($, view)), true
  const prefix = takePrefix()
  if (prefix === ']' || prefix === '[') {
    const direction = prefix === ']' ? 1 : -1
    if (key === 'f') start($, stepFile($, view, direction).then((moved) => moved || say($, 'No other file in this turn')))
    if (key === 't') start($, stepTurn($, view, direction).then((moved) => moved || say($, direction === 1 ? 'Latest turn' : 'Oldest turn kept')))
    if (key === 'c') goToHunk(view, direction)
    return true
  }
  if (vim.isVisual) return false
  const step = (delta: number) => start($, stepReplay($, view, delta).then((moved) => moved || say($, delta > 0 ? 'Last edit' : 'First edit')))
  if (/^[1-9]$/.test(key) || (key === '0' && /^\d+$/.test(prefix))) return (app.prefix = prefix + key), true
  const turn = view.source.type === 'replay' ? view.source.turn : 0
  switch (key) {
    case ']': case '[': app.prefix = key; return true
    case 'n': case 'l': case 'Right': step(1); return true
    case 'N': case 'h': case 'Left': step(-1); return true
    case 'g':
      if (prefix === 'g') start($, openReplay($, turn, 0))
      else app.prefix = 'g'
      return true
    case 'G': start($, openReplay($, turn, /^\d+$/.test(prefix) ? Number(prefix) - 1 : Infinity)); return true
    case 'P':
      if (app.replay.isPlaying) app.replay.isPlaying = false
      else start($, play($))
      return true
    case 'Tab': case 't': case 'f': case 'Enter': return diffKey($, view, key)
    case 'q': case 'c': case 'Esc': closeAndLeave($); return true
    case 's': case 'x': return true
  }
  return false
}

/** Sends a key to the Vim engine and carries out what it asks for. */
function vimKey($: EngineInterface, view: View, key: string): void {
  const vim = activeVim(view)
  const held = vim.register
  const request = vim.feed(key)
  if (vim.register !== held && /y/i.test(key) && vim.mode === 'normal') start($, $.ui.copy({ text: vim.register.text }))
  afterVim(view)
  if (!request) return
  if (request.type === 'message') return say($, request.text)
  if (request.type === 'quit') {
    if (request.force && view.kind === 'file') view.vim.lines = view.saved
    return closeAndLeave($)
  }
  if (view.kind !== 'file') return say($, 'This view is read-only')
  if (request.type === 'reload') {
    if (view.vim.lines !== view.saved && !request.force) return say($, 'Unsaved changes. :e! drops them', true)
    return start($, reloadFile($, view))
  }
  start($, writeAndMaybeClose($, view, request))
}

async function writeAndMaybeClose($: EngineInterface, view: FileView, request: { thenQuit: boolean; force: boolean }): Promise<void> {
  const isSaved = await (request.force ? overwriteFile($, view) : saveFile($, view))
  if (isSaved && request.thenQuit) closeAndLeave($)
}

function afterVim(view: View): void {
  if (view.kind === 'diff') return alignSides(view)
  if (view.kind !== 'file' || view.vim.dirtyFrom === Infinity) return
  outdateColors(view.color, view.vim.dirtyFrom)
  view.vim.dirtyFrom = Infinity
}

export function hasReplay(): boolean {
  return latestTurn() >= 0
}
