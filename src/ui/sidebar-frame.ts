import { app, type Focus, type TreeRow } from '../app/state.ts'
import { baseName, dirName, joinPath } from '../io/paths.ts'
import { SECTIONS, scmRows, type ScmRow } from '../scm/rows.ts'
import { BOTTOM, boxed, edgeRow, fitRuns, TOP, twoEnds, widthOf } from './bars.ts'
import { clean, COLORS, type Run } from './paint.ts'

export type ZoneAction = { type: 'file' | 'picker' | 'change' | 'button'; index: number } | { type: 'focus'; focus: Focus }
export type Zone = { y: number; from: number; to: number; action: ZoneAction }

/** What a click on the last drawn sidebar means. */
export const sidebarZones: Zone[] = []

const MIN_ROWS_FOR_BOTH = 24
const MIN_SCM_ROWS = 11
const MAX_MESSAGE_ROWS = 5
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
    const wanted = 4 + messageRows(width).length + scmRows().length
    const scmHeight = Math.max(MIN_SCM_ROWS, Math.min(wanted, Math.floor(room * (lastSection === 'scm' ? 0.6 : 0.45))))
    addTop(rows, width, room - scmHeight)
    addScm(rows, width, scmHeight)
  }
  return [...rows, ...bottom]
}

function addTop(rows: Run[][], width: number, height: number): void {
  if (app.picker) addPicker(rows, width, height)
  else addFiles(rows, width, height)
}

/** A section's title under a thin line, both lit while the keys go to it. */
function addHeader(rows: Run[][], title: string, detail: string, isFocused: boolean, width: number, focus?: Focus): void {
  if (focus) for (const y of [rows.length, rows.length + 1]) sidebarZones.push({ y, from: 0, to: width, action: { type: 'focus', focus } })
  rows.push([['─'.repeat(width), isFocused ? COLORS.focus : COLORS.border]])
  rows.push(twoEnds([[' ▾ ', isFocused ? COLORS.link : COLORS.muted], [clean(title), isFocused ? COLORS.bright : COLORS.text, undefined, true]], [[`${clean(detail)} `, COLORS.muted]], width, COLORS.background))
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

type Input = { text: string; cursor: number }

function inputRow(sign: string, input: Input, width: number): Run[] {
  const before = clean(input.text.slice(0, input.cursor))
  const under = clean([...input.text.slice(input.cursor)][0] ?? ' ')
  const after = clean(input.text.slice(input.cursor + under.length))
  const room = width - widthOf(sign) - 2
  const cut = widthOf(before) > room ? before.slice(-room) : before
  return fitRuns([[sign, COLORS.link], [cut, COLORS.text], [under, COLORS.cursorText, COLORS.cursor], [after, COLORS.text]], width, COLORS.background)
}

/** An outlined text field, blue while it takes the keys. */
function outlined(lines: readonly Run[][], detail: string, isTyping: boolean, width: number): Run[][] {
  const color = isTyping ? COLORS.focus : COLORS.border
  const right: Run[] = detail === '' ? [] : [[` ${detail} `, COLORS.muted]]
  return [edgeRow(TOP, [], [], width, color), ...lines.map((line) => boxed(line, color)), edgeRow(BOTTOM, [], right, width, color)]
}

function searchBox(sign: string, text: string, input: Input | undefined, count: string, width: number): Run[][] {
  const line = input ? inputRow(sign, input, width - 2) : fitRuns([[sign, COLORS.muted], [clean(text), COLORS.text]], width - 2, COLORS.background)
  return outlined([line], count, input !== undefined, width)
}

/** The part of a name that matched the search, marked. */
function highlighted(name: string, query: string, color: string): Run[] {
  const at = query === '' ? -1 : name.toLowerCase().indexOf(query.toLowerCase())
  if (at < 0) return [[name, color]]
  const end = at + query.length
  return [[name.slice(0, at), color], [name.slice(at, end), color, COLORS.search], [name.slice(end), color]]
}

function positionIn(cursor: number, size: number): string {
  return size === 0 ? 'no matches' : `${cursor + 1} of ${size}`
}

// ---- files ----

function addFiles(rows: Run[][], width: number, height: number): void {
  const { tree } = app
  const { results } = tree
  const end = rows.length + height
  const isFocused = app.focus === 'files'
  addHeader(rows, baseName(app.cwd), tree.marks.size > 0 ? `${tree.marks.size} marked` : '', isFocused, width, 'files')
  if (tree.search || results) {
    rows.push(...searchBox(' / ', results?.query ?? '', tree.search, results ? positionIn(results.cursor, results.paths.length) : '', width))
  }
  const listHeight = Math.max(1, end - rows.length)
  if (results) {
    results.top = scrollTop(results.top, results.cursor, results.paths.length, listHeight)
    addList(rows, results.paths, results.top, listHeight, width, 'file', (path, index) => resultRow(path, results.query, index === results.cursor, isFocused, width))
    return
  }
  tree.top = scrollTop(tree.top, tree.cursor, tree.rows.length, listHeight)
  addList(rows, tree.rows, tree.top, listHeight, width, 'file', (row, index) => fileRow(row, index === tree.cursor, isFocused, width))
}

function markOf(path: string): Run {
  const { tree, view } = app
  if (tree.marks.has(path)) return ['✓', COLORS.added]
  return view !== undefined && view.kind !== 'text' && view.path === path ? ['▌', COLORS.focus] : [' ', COLORS.text]
}

function nameColor(path: string): string {
  const letter = app.scm.letters.get(path) ?? app.scm.changedDirs.get(path)
  if (app.tree.ignored.has(path)) return COLORS.lineNumber
  return letter === undefined ? COLORS.text : LETTER_COLORS[letter] ?? COLORS.text
}

function letterRun(path: string): Run {
  const letter = app.scm.letters.get(path)
  if (letter !== undefined) return [` ${letter} `, nameColor(path)]
  return [app.scm.changedDirs.has(path) ? ' ● ' : '', nameColor(path)]
}

function resultRow(name: string, query: string, isCursor: boolean, isFocused: boolean, width: number): Run[] {
  const path = joinPath(app.cwd, name)
  const dir = name.includes('/') ? dirName(name) : ''
  const base = baseName(name)
  const isInName = base.toLowerCase().includes(query.toLowerCase())
  const pieces: Run[] = [...highlighted(clean(base), query, nameColor(path)), ['  ', COLORS.text], ...highlighted(clean(dir), isInName ? '' : query, COLORS.muted)]
  return twoEnds([markOf(path), [' ', COLORS.text], ...pieces], [letterRun(path)], width, rowBackground(isCursor, isFocused))
}

function rowBackground(isCursor: boolean, isFocused: boolean): string {
  if (!isCursor) return COLORS.background
  return isFocused ? COLORS.selectedRow : COLORS.cursorRow
}

function fileRow(row: TreeRow, isCursor: boolean, isFocused: boolean, width: number): Run[] {
  const sign = row.isDir ? (row.isOpen ? '▾ ' : '▸ ') : '  '
  const name = clean(row.name) + (row.isDir ? '/' : '')
  return twoEnds([markOf(row.path), ['│ '.repeat(row.depth), COLORS.border], [sign, COLORS.muted], [name, nameColor(row.path)]], [letterRun(row.path)], width, rowBackground(isCursor, isFocused))
}

function addPicker(rows: Run[][], width: number, height: number): void {
  const { picker } = app
  if (!picker) return
  const end = rows.length + height
  addHeader(rows, picker.title, picker.marks.size > 0 ? `${picker.marks.size} marked` : '', true, width)
  rows.push(...searchBox(' > ', picker.input.text, picker.isListing ? undefined : picker.input, positionIn(picker.cursor, picker.items.length), width))
  const listHeight = Math.max(1, end - rows.length)
  picker.top = scrollTop(picker.top, picker.cursor, picker.items.length, listHeight)
  addList(rows, picker.items, picker.top, listHeight, width, 'picker', (item, index) => {
    const isCursor = index === picker.cursor
    const sign: Run = picker.marks.has(item.value) ? [' ✓ ', COLORS.added] : [isCursor ? ' ❯ ' : '   ', COLORS.link]
    return fitRuns([sign, [clean(item.label), item.action === 'create' ? COLORS.added : COLORS.text], [`  ${clean(item.detail)}`, COLORS.muted]], width, rowBackground(isCursor, true))
  })
}

// ---- Source Control ----

function addScm(rows: Run[][], width: number, height: number): void {
  const { scm } = app
  const start = rows.length
  const isListFocused = app.focus === 'scm'
  addHeader(rows, 'Source Control', scm.busy === '' ? '' : `${scm.busy}…`, isListFocused || app.focus === 'commit', width, 'scm')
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
  if (scm.search) rows.push(inputRow(' / ', scm.search, width))
  else if (scm.query !== '') rows.push(fitRuns([[' / ', COLORS.muted], [clean(scm.query), COLORS.text]], width, COLORS.background))
  const items = scmRows()
  scm.cursor = Math.max(0, Math.min(scm.cursor, items.length - 1))
  const listHeight = Math.max(1, start + height - rows.length)
  if (items.length === 0) {
    rows.push(fitRuns([[scm.query === '' ? '  No changes' : '  No matches', COLORS.muted]], width, COLORS.background))
    while (rows.length < start + height) rows.push(fitRuns([], width, COLORS.background))
    return
  }
  scm.top = scrollTop(scm.top, scm.cursor, items.length, listHeight)
  addList(rows, items, scm.top, listHeight, width, 'change', (item, index) => scmRow(item, index === scm.cursor, isListFocused, width))
}

function messageRows(width: number): Run[][] {
  const { message, button } = app.scm
  const isTyping = app.focus === 'commit' && button === undefined
  const inner = width - 2
  if (message.text === '' && !isTyping) return outlined([fitRuns([[' Message (c to write)', COLORS.muted]], inner, COLORS.background)], '', false, width)
  const lines = message.text.split('\n')
  const cursorLine = message.text.slice(0, message.cursor).split('\n').length - 1
  const first = Math.max(0, Math.min(cursorLine - MAX_MESSAGE_ROWS + 1, lines.length - 1))
  const lineStart = message.cursor === 0 ? 0 : message.text.lastIndexOf('\n', message.cursor - 1) + 1
  const shown = lines.slice(first, first + MAX_MESSAGE_ROWS).map((line, n) => {
    if (!isTyping || first + n !== cursorLine) return fitRuns([[` ${clean(line)}`, COLORS.text]], inner, COLORS.background)
    return inputRow(' ', { text: line, cursor: message.cursor - lineStart }, inner)
  })
  return outlined(shown, '', isTyping, width)
}

function buttonRow(width: number, y: number): Run[] {
  const push = ' Commit + Push '
  const room = Math.max(10, width - widthOf(push) - 1)
  const commit = '✓ Commit'.padStart(Math.floor((room + 8) / 2)).padEnd(room)
  const runs: Run[] = []
  let x = 0
  for (const [index, label] of [commit, push].entries()) {
    const isFocused = app.focus === 'commit' && app.scm.button === index
    sidebarZones.push({ y, from: x, to: x + widthOf(label), action: { type: 'button', index } })
    if (index > 0) runs.push([' ', COLORS.text])
    runs.push([label, COLORS.bright, isFocused ? COLORS.focus : index === 0 ? COLORS.button : COLORS.buttonAlt, true])
    x += widthOf(label) + 1
  }
  return fitRuns(runs, width, COLORS.background)
}

function branchRow(width: number, y: number): Run[] {
  const { status, button } = app.scm
  if (!status) return []
  const isFocused = app.focus === 'commit' && button === 2
  sidebarZones.push({ y, from: 0, to: width, action: { type: 'button', index: 2 } })
  const sync = `${status.ahead > 0 ? `↑${status.ahead} ` : ''}${status.behind > 0 ? `↓${status.behind} ` : ''}${status.upstream === undefined && !status.isDetached ? 'not pushed ' : ''}`
  return twoEnds([[` ⎇ ${clean(status.branch)} ▾ `, isFocused ? COLORS.bright : COLORS.link, isFocused ? COLORS.focus : COLORS.background]], [[sync, COLORS.muted]], width, COLORS.background)
}

function scmRow(row: ScmRow, isCursor: boolean, isFocused: boolean, width: number): Run[] {
  const background = rowBackground(isCursor, isFocused)
  if (row.type === 'section') {
    const title = SECTIONS.find((s) => s.id === row.section)?.title ?? row.section
    return twoEnds([[app.scm.collapsed.has(row.section) && app.scm.query === '' ? ' ▸ ' : ' ▾ ', COLORS.muted], [title, COLORS.text, undefined, true]], [[` ${row.count} `, COLORS.bright, COLORS.focus], [' ', COLORS.text]], width, background)
  }
  const { change } = row
  const isMarked = app.scm.marks.has(`${change.section}:${change.path}`)
  const dir = change.path.includes('/') ? dirName(change.path) : ''
  const color = LETTER_COLORS[change.letter] ?? COLORS.text
  return twoEnds([[isMarked ? ' ✓ ' : '   ', COLORS.added], ...highlighted(clean(baseName(change.path)), app.scm.query, color), [`  ${clean(dir)}`, COLORS.muted]], [[` ${change.letter} `, color]], width, background)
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
  return lines.slice(0, 6).map((line) => fitRuns([[` ${line}`, color]], width, COLORS.background))
}

function hintRow(focus: Focus, width: number): Run[] {
  if (focus === 'view' || focus === 'prompt') return fitRuns([[' Spc Spc e files  s source control', COLORS.muted]], width, COLORS.background)
  if (app.hasLeader) return fitRuns([[' Space ', COLORS.link, undefined, true], [' e s f b r p  a add  Esc', COLORS.text]], width, COLORS.background)
  return twoEnds([[` ${hintFor(focus)}`, COLORS.muted]], [[app.prefix ? ` ${app.prefix} ` : '', COLORS.modified]], width, COLORS.background)
}

const RESULT_KEYS = 'j k move  a add  m mark  Esc'

function hintFor(focus: 'files' | 'scm' | 'commit' | 'picker'): string {
  const { tree, scm, picker } = app
  switch (focus) {
    case 'files':
      if (tree.search) return 'Enter to the matches  Esc clear'
      return tree.results ? RESULT_KEYS : 'a add  m mark  / search  ? keys'
    case 'scm':
      if (scm.search) return 'Enter to the matches  Esc clear'
      return 's stage  c commit  / search  ? keys'
    case 'commit': return scm.button === undefined ? 'Enter to buttons  S-Enter new line' : 'Enter press  Tab next  Esc back'
    case 'picker':
      if (picker?.kind !== 'files') return 'Enter switch  Esc cancel'
      return picker.isListing ? RESULT_KEYS : 'Enter open  Tab to the matches'
  }
}
