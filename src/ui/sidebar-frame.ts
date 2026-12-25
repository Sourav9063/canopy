import { app, type Focus, type TreeRow } from '../app/state.ts'
import { baseName, dirName } from '../io/paths.ts'
import { SECTIONS, scmRows, type ScmRow } from '../scm/rows.ts'
import type { LineInput } from '../editor/line-input.ts'
import { fitRuns, twoEnds, widthOf } from './bars.ts'
import { clean, COLORS, type Run } from './paint.ts'

export type ZoneAction = { type: 'file' | 'picker' | 'change' | 'button'; index: number } | { type: 'focus'; focus: Focus }
export type Zone = { y: number; from: number; to: number; action: ZoneAction }

/** What a click on the last drawn sidebar means. */
export const sidebarZones: Zone[] = []

const MIN_ROWS_FOR_BOTH = 22
const MAX_MESSAGE_ROWS = 5
const CURSOR_FOCUSED = '#1d3a63'
const LETTER_COLORS: Record<string, string> = { M: COLORS.modified, A: COLORS.added, U: COLORS.added, D: COLORS.removed, R: COLORS.link, C: COLORS.link, '!': COLORS.removed }

let lastSection: 'files' | 'scm' = 'files'

export function sidebarRows(width: number, height: number): Run[][] {
  sidebarZones.length = 0
  const { focus } = app
  if (focus === 'files' || focus === 'picker') lastSection = 'files'
  if (focus === 'scm' || focus === 'commit') lastSection = 'scm'
  const bottom = bottomRows(width)
  const room = height - bottom.length
  const rows: Run[][] = []
  if (room < MIN_ROWS_FOR_BOTH) {
    // Too short for two lists: show the one in use
    if (lastSection === 'scm') addScm(rows, width, room)
    else addTop(rows, width, room)
  } else {
    const wanted = 5 + messageRows(width).length + scmRows().length
    const scmHeight = Math.max(9, Math.min(wanted, Math.floor(room * (lastSection === 'scm' ? 0.6 : 0.45))))
    addTop(rows, width, room - scmHeight)
    addScm(rows, width, scmHeight)
  }
  return [...rows, ...bottom]
}

function addTop(rows: Run[][], width: number, height: number): void {
  if (app.picker) addPicker(rows, width, height)
  else addFiles(rows, width, height)
}

function header(title: string, detail: string, isFocused: boolean, width: number): Run[] {
  const background = isFocused ? COLORS.focus : COLORS.cursorRow
  return twoEnds([[` ${title}`, isFocused ? '#ffffff' : COLORS.text], [`  ${clean(detail)}`, isFocused ? '#cae8ff' : COLORS.muted]], [], width, background)
}

/** Scrolls a list just enough to keep its cursor in sight. */
function scrollTop(top: number, cursor: number, size: number, height: number): number {
  const margin = Math.min(2, Math.floor((height - 1) / 2))
  return Math.max(0, Math.min(Math.max(Math.min(top, cursor - margin), cursor + margin - height + 1), size - height))
}

function addList<T>(rows: Run[][], items: readonly T[], top: number, height: number, width: number, type: 'file' | 'picker' | 'change', draw: (item: T, index: number) => Run[]): void {
  for (let n = 0; n < height; n++) {
    const index = top + n
    const item = items[index]
    if (item === undefined) rows.push(fitRuns([], width, COLORS.background))
    else {
      sidebarZones.push({ y: rows.length, from: 0, to: width, action: { type, index } })
      rows.push(draw(item, index))
    }
  }
}

function inputRow(sign: string, input: LineInput, width: number, background: string = COLORS.bar): Run[] {
  const before = clean(input.text.slice(0, input.cursor))
  const under = clean([...input.text.slice(input.cursor)][0] ?? ' ')
  const after = clean(input.text.slice(input.cursor + under.length))
  const room = width - widthOf(sign) - 2
  const cut = widthOf(before) > room ? before.slice(-room) : before
  return fitRuns([[sign, COLORS.link], [cut, COLORS.text], [under, COLORS.cursorText, COLORS.cursor], [after, COLORS.text]], width, background)
}

// ---- files ----

function addFiles(rows: Run[][], width: number, height: number): void {
  const { tree } = app
  const isFocused = app.focus === 'files'
  sidebarZones.push({ y: rows.length, from: 0, to: width, action: { type: 'focus', focus: 'files' } })
  rows.push(header('FILES', baseName(app.cwd), isFocused, width))
  if (tree.search) rows.push(inputRow(' /', tree.search, width))
  const listHeight = Math.max(1, height - 1 - (tree.search ? 1 : 0))
  tree.top = scrollTop(tree.top, tree.cursor, tree.rows.length, listHeight)
  addList(rows, tree.rows, tree.top, listHeight, width, 'file', (row, index) => fileRow(row, index === tree.cursor, isFocused, width))
}

function rowBackground(isCursor: boolean, isFocused: boolean): string {
  if (!isCursor) return COLORS.background
  return isFocused ? CURSOR_FOCUSED : COLORS.cursorRow
}

function fileRow(row: TreeRow, isCursor: boolean, isFocused: boolean, width: number): Run[] {
  const { tree, scm, view } = app
  const letter = scm.letters.get(row.path)
  const hasChanges = row.isDir && scm.changedDirs.has(row.path)
  const isOpenFile = view !== undefined && view.kind !== 'text' && view.path === row.path
  const background = rowBackground(isCursor, isFocused)
  const color = tree.ignored.has(row.path) ? COLORS.lineNumber : letter ? LETTER_COLORS[letter] ?? COLORS.text : hasChanges ? COLORS.modified : row.isDir ? COLORS.link : COLORS.text
  const mark: Run = tree.marks.has(row.path) ? ['✓', COLORS.added] : isOpenFile ? ['▌', COLORS.focus] : [' ', COLORS.text]
  const sign = row.isDir ? (row.isOpen ? '▾ ' : '▸ ') : '  '
  const name = clean(row.name) + (row.isDir ? '/' : '')
  const found = tree.query === '' ? -1 : name.toLowerCase().indexOf(tree.query.toLowerCase())
  const pieces: Run[] = found < 0 ? [[name, color]] : [
    [name.slice(0, found), color], [name.slice(found, found + tree.query.length), color, COLORS.search], [name.slice(found + tree.query.length), color],
  ]
  return twoEnds([mark, ['│ '.repeat(row.depth), COLORS.border], [sign, COLORS.muted], ...pieces], [letter ? [` ${letter} `, LETTER_COLORS[letter] ?? COLORS.text] : [hasChanges ? ' ● ' : '', COLORS.modified]], width, background)
}

function addPicker(rows: Run[][], width: number, height: number): void {
  const { picker } = app
  if (!picker) return
  rows.push(header(picker.title.toUpperCase(), String(picker.items.length), true, width))
  rows.push(inputRow(' > ', picker.input, width))
  const listHeight = Math.max(1, height - 2)
  picker.top = scrollTop(picker.top, picker.cursor, picker.items.length, listHeight)
  addList(rows, picker.items, picker.top, listHeight, width, 'picker', (item, index) => {
    const background = rowBackground(index === picker.cursor, true)
    return fitRuns([[index === picker.cursor ? ' ❯ ' : '   ', COLORS.link], [clean(item.label), item.action === 'create' ? COLORS.added : COLORS.text], [`  ${clean(item.detail)}`, COLORS.lineNumber]], width, background)
  })
}

// ---- Source Control ----

function addScm(rows: Run[][], width: number, height: number): void {
  const { scm } = app
  const start = rows.length
  const isListFocused = app.focus === 'scm'
  sidebarZones.push({ y: rows.length, from: 0, to: width, action: { type: 'focus', focus: 'scm' } })
  rows.push(header('SOURCE CONTROL', scm.busy === '' ? '' : `${scm.busy}…`, isListFocused || app.focus === 'commit', width))
  if (!scm.status) {
    rows.push(fitRuns([[scm.root === undefined ? '  Not a Git repository' : '  Reading…', COLORS.muted]], width, COLORS.background))
    while (rows.length < start + height) rows.push(fitRuns([], width, COLORS.background))
    return
  }
  for (const row of messageRows(width)) {
    sidebarZones.push({ y: rows.length, from: 0, to: width, action: { type: 'focus', focus: 'commit' } })
    rows.push(row)
  }
  rows.push(buttonRow(width, rows.length), branchRow(width, rows.length + 1))
  if (scm.search) rows.push(inputRow(' /', scm.search, width))
  const items = scmRows()
  scm.cursor = Math.max(0, Math.min(scm.cursor, items.length - 1))
  const listHeight = Math.max(1, start + height - rows.length)
  if (items.length === 0) {
    rows.push(fitRuns([['  No changes', COLORS.muted]], width, COLORS.background))
    while (rows.length < start + height) rows.push(fitRuns([], width, COLORS.background))
    return
  }
  scm.top = scrollTop(scm.top, scm.cursor, items.length, listHeight)
  addList(rows, items, scm.top, listHeight, width, 'change', (item, index) => scmRow(item, index === scm.cursor, isListFocused, width))
}

function messageRows(width: number): Run[][] {
  const { message, button } = app.scm
  const isTyping = app.focus === 'commit' && button === undefined
  if (message.text === '' && !isTyping) return [fitRuns([['  Message  (c to write)', COLORS.lineNumber]], width, COLORS.bar)]
  const lines = message.text.split('\n')
  const cursorLine = message.text.slice(0, message.cursor).split('\n').length - 1
  const first = Math.max(0, Math.min(cursorLine - MAX_MESSAGE_ROWS + 1, lines.length - 1))
  const lineStart = message.text.lastIndexOf('\n', message.cursor - 1) + 1
  return lines.slice(first, first + MAX_MESSAGE_ROWS).map((line, n) => {
    if (!isTyping || first + n !== cursorLine) return fitRuns([[`  ${clean(line)}`, COLORS.text]], width, COLORS.bar)
    const input = { text: line, cursor: message.cursor === 0 ? 0 : message.cursor - lineStart } as LineInput
    return inputRow('  ', input, width)
  })
}

function buttonRow(width: number, y: number): Run[] {
  const labels = [' ✓ Commit ', ' Commit + Push ']
  const runs: Run[] = [[' ', COLORS.text]]
  let x = 1
  labels.forEach((label, index) => {
    const isFocused = app.focus === 'commit' && app.scm.button === index
    sidebarZones.push({ y, from: x, to: x + widthOf(label), action: { type: 'button', index } })
    runs.push([label, isFocused ? '#000000' : '#ffffff', isFocused ? '#ffffff' : index === 0 ? '#238636' : COLORS.border], [' ', COLORS.text])
    x += widthOf(label) + 1
  })
  return fitRuns(runs, width, COLORS.background)
}

function branchRow(width: number, y: number): Run[] {
  const { status, button } = app.scm
  if (!status) return []
  const isFocused = app.focus === 'commit' && button === 2
  sidebarZones.push({ y, from: 0, to: width, action: { type: 'button', index: 2 } })
  const sync = `${status.ahead > 0 ? `↑${status.ahead} ` : ''}${status.behind > 0 ? `↓${status.behind} ` : ''}${status.upstream === undefined && !status.isDetached ? 'not pushed ' : ''}`
  return twoEnds([[' ', COLORS.text], [` ⎇ ${clean(status.branch)} ▾ `, isFocused ? '#000000' : COLORS.purple, isFocused ? '#ffffff' : COLORS.cursorRow]], [[sync, COLORS.muted]], width, COLORS.background)
}

function scmRow(row: ScmRow, isCursor: boolean, isFocused: boolean, width: number): Run[] {
  const background = rowBackground(isCursor, isFocused)
  if (row.type === 'section') {
    const title = SECTIONS.find((s) => s.id === row.section)?.title ?? row.section
    return fitRuns([[app.scm.collapsed.has(row.section) ? ' ▸ ' : ' ▾ ', COLORS.muted], [title, COLORS.text], [`  ${row.count}`, COLORS.muted]], width, background)
  }
  const { change } = row
  const isMarked = app.scm.marks.has(`${change.section}:${change.path}`)
  const dir = change.path.includes('/') ? dirName(change.path) : ''
  const color = LETTER_COLORS[change.letter] ?? COLORS.text
  return twoEnds([[isMarked ? ' ✓ ' : '   ', COLORS.added], [clean(baseName(change.path)), color], [`  ${clean(dir)}`, COLORS.lineNumber]], [[` ${change.letter} `, color]], width, background)
}

// ---- bottom row ----

function bottomRows(width: number): Run[][] {
  const { focus } = app
  if (focus !== 'view' && focus !== 'prompt') {
    if (app.confirm) return wrap(app.confirm.question, COLORS.modified, width)
    if (app.notice && !app.hasLeader) return wrap(app.notice.text, app.notice.isError ? COLORS.removed : COLORS.text, width)
  }
  return [hintRow(focus, width)]
}

/** Questions and errors must be readable in full, so they take the rows they need. */
function wrap(text: string, color: string, width: number): Run[][] {
  const lines = ['']
  for (const word of clean(text).split(' ')) {
    const last = lines.at(-1)!
    if (last !== '' && widthOf(last) + widthOf(word) + 1 > width - 2) lines.push(word)
    else lines[lines.length - 1] = last === '' ? word : `${last} ${word}`
  }
  return lines.slice(0, 6).map((line) => fitRuns([[` ${line}`, color]], width, COLORS.bar))
}

function hintRow(focus: Focus, width: number): Run[] {
  if (focus === 'view' || focus === 'prompt') return fitRuns([[' Spc Spc e files  s source control', COLORS.lineNumber]], width, COLORS.bar)
  if (app.hasLeader) return fitRuns([[' Space ', '#ffffff', COLORS.focus], [' e s f b r p  a add  Esc', COLORS.text]], width, COLORS.bar)
  const hint = {
    files: app.tree.search ? 'Enter keep  Esc clear' : 'S-Enter add  / search  ? keys',
    scm: 's stage  c commit  b branch  ? keys',
    commit: app.scm.button === undefined ? 'Enter to buttons  S-Enter new line' : 'Enter press  Tab next  Esc back',
    picker: app.picker?.kind === 'files' ? 'Enter open  S-Enter add  Esc' : 'Enter switch  Esc cancel',
  }[focus]
  return twoEnds([[` ${hint}`, COLORS.lineNumber]], [[app.prefix ? ` ${app.prefix} ` : '', COLORS.modified]], width, COLORS.bar)
}
