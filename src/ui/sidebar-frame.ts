import { markKey } from '../app/picker.ts'
import { app, isTyping, type Focus, type PickerItem, type TreeRow } from '../app/state.ts'
import { baseName, dirName, joinPath } from '../io/paths.ts'
import { SECTIONS, scmRows, type ScmRow } from '../scm/rows.ts'
import type { Section } from '../scm/status.ts'
import { BOTTOM, boxed, DIVIDER, edgeRow, fitRuns, TOP, twoEnds, widthOf } from './bars.ts'
import { clean, COLORS, type Run } from './paint.ts'

export type ZoneAction = { type: 'all'; section: Section } | { type: 'file' | 'picker' | 'change' | 'button'; index: number } | { type: 'focus'; focus: Focus }
export type Zone = { y: number; from: number; to: number; action: ZoneAction }

/** What a click on the last drawn sidebar means. */
export const sidebarZones: Zone[] = []

const MIN_ROWS_FOR_BOTH = 22
const MIN_SCM_ROWS = 9
const MAX_MESSAGE_ROWS = 5
const LETTER_COLORS: Record<string, string> = { M: COLORS.modified, A: COLORS.added, U: COLORS.added, D: COLORS.removed, R: COLORS.link, C: COLORS.link, '!': COLORS.removed }

let lastSection: 'files' | 'scm' = 'files'

/** Borders for the two rows of Claude Code's frame, the one with the close mark and the one under the pane. */
export const outerRows: { top: Run[]; bottom: Run[] } = { top: [], bottom: [] }

/** The close mark, and the blank it needs before it. */
const CLOSE_MARK_COLUMNS = 3

/** The sidebar for a dock whose outermost borders are drawn on Claude Code's own frame rows. */
export function dockedRows(width: number, height: number): Run[][] {
  // The dock's edge line needs a blank beside it, or the corners next to it are not drawn
  const indent: Run = [' ', COLORS.text]
  const rows = sidebarRows(width - 1, height + 2)
  const top = rows.shift() ?? []
  for (const zone of sidebarZones) {
    zone.y -= 1
    zone.from += 1
    zone.to += 1
  }
  outerRows.top = [indent, ...beforeCloseMark(top)]
  outerRows.bottom = [indent, ...(rows.pop() ?? [])]
  return rows.map((row) => [indent, ...row])
}

/** Shortens a top border so that it ends where the close mark begins. */
function beforeCloseMark(row: readonly Run[]): Run[] {
  const [corner, ...rest] = row.slice(0, -1)
  if (!corner) return []
  const spare = CLOSE_MARK_COLUMNS - 2
  return [corner, ...rest.map((run): Run => (/^─{2,}$/.test(run[0]) ? [run[0].slice(spare), run[1]] : run))]
}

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
    const wanted = 4 + messageRows(width - 2).length + scmRows().length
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

type Box = { title: string; detail?: readonly Run[]; hint: readonly Run[]; isFocused: boolean; focus?: Focus }

/** A rounded box with its title and hints set into the border, the same as the file view's. */
function addSection(rows: Run[][], width: number, height: number, section: Box, addBody: (body: Run[][], width: number, height: number) => void): void {
  const { title, detail = [], hint, isFocused, focus } = section
  const color = isFocused ? COLORS.focus : COLORS.border
  const heading: Run = [` ${clean(title)} `, isFocused ? COLORS.bright : COLORS.muted, undefined, isFocused]
  const start = rows.length
  const zonesBefore = sidebarZones.length
  const body: Run[][] = []
  addBody(body, width - 2, height - 2)
  for (const zone of sidebarZones.slice(zonesBefore)) {
    zone.y += start + 1
    if (zone.from > 0) zone.from += 1
    zone.to += zone.to === width - 2 ? 2 : 1
  }
  if (focus) sidebarZones.push({ y: start, from: 0, to: width, action: { type: 'focus', focus } })
  rows.push(edgeRow(TOP, [heading], detail, width, color))
  for (const row of body) rows.push(row === divider ? edgeRow(DIVIDER, [], [], width, color) : boxed(row, color))
  rows.push(edgeRow(BOTTOM, hint, [[app.prefix && isFocused ? ` ${app.prefix} ` : '', COLORS.modified]], width, color))
}

/** Stands for a line across the whole box, border included. */
const divider: Run[] = []

function muted(text: string): Run[] {
  return text === '' ? [] : [[` ${clean(text)} `, COLORS.muted]]
}

/** Scrolls a list just enough to keep its cursor in sight. */
function scrollTop(top: number, cursor: number, size: number, height: number): number {
  const margin = Math.min(2, Math.floor((height - 1) / 2))
  return Math.max(0, Math.min(Math.max(Math.min(top, cursor - margin), cursor + margin - height + 1), size - height))
}

function addList<T>(rows: Run[][], items: readonly T[], top: number, height: number, width: number, type: 'file' | 'picker' | 'change', draw: (item: T, index: number, y: number) => Run[]): void {
  for (let n = 0; n < height; n++) {
    const index = top + n
    const item = items[index]
    if (item === undefined) rows.push(fitRuns([], width, COLORS.background))
    else {
      // Drawn first: a button inside a row must be found before the row
      const row = draw(item, index, rows.length)
      sidebarZones.push({ y: rows.length, from: 0, to: width, action: { type, index } })
      rows.push(row)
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

function addSearch(rows: Run[][], sign: string, text: string, input: Input | undefined, width: number): void {
  rows.push(input ? inputRow(sign, input, width) : fitRuns([[sign, COLORS.muted], [clean(text), COLORS.text]], width, COLORS.background), divider)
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
  const isFocused = app.focus === 'files'
  const marked = tree.marks.size > 0 ? `${tree.marks.size} marked` : ''
  const position = results ? positionIn(results.cursor, results.paths.length) : ''
  const section = { title: baseName(app.cwd), detail: muted([marked, position].filter(Boolean).join('  ')), hint: hintFor('files'), isFocused, focus: 'files' } as const
  addSection(rows, width, height, section, (body, inner, bodyHeight) => {
    if (tree.search || results) addSearch(body, ' / ', results?.query ?? '', tree.search, inner)
    const listHeight = Math.max(1, bodyHeight - body.length)
    if (results) {
      results.top = scrollTop(results.top, results.cursor, results.paths.length, listHeight)
      addList(body, results.paths, results.top, listHeight, inner, 'file', (path, index) => resultRow(path, results.query, index === results.cursor, isFocused, inner))
      return
    }
    tree.top = scrollTop(tree.top, tree.cursor, tree.rows.length, listHeight)
    addList(body, tree.rows, tree.top, listHeight, inner, 'file', (row, index) => fileRow(row, index === tree.cursor, isFocused, inner))
  })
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
  const isFocused = app.focus === 'picker'
  const marked = picker.marks.size > 0 ? `${picker.marks.size} marked  ` : ''
  const section = { title: picker.title, detail: muted(marked + (picker.kind === 'text' ? picker.summary : positionIn(picker.cursor, picker.items.length))), hint: hintFor('picker'), isFocused }
  addSection(rows, width, height, section, (body, inner, bodyHeight) => {
    addSearch(body, ' > ', picker.input.text, picker.isListing || !isFocused ? undefined : picker.input, inner)
    const listHeight = Math.max(1, bodyHeight - body.length)
    picker.top = scrollTop(picker.top, picker.cursor, picker.items.length, listHeight)
    addList(body, picker.items, picker.top, listHeight, inner, 'picker', (item, index) => {
      const isCursor = index === picker.cursor
      const sign: Run = picker.marks.has(markKey(item)) ? ['✓', COLORS.added] : [isCursor ? '❯' : ' ', COLORS.link]
      if (picker.kind === 'text') return textRow(item, sign, inner, rowBackground(isCursor, isFocused))
      return fitRuns([sign, [' ', COLORS.text], [clean(item.label), item.action === 'create' ? COLORS.added : COLORS.text], [`  ${clean(item.detail)}`, COLORS.muted]], inner, rowBackground(isCursor, true))
    })
  })
}

/** A file with text matches, or one of its lines with the match kept in sight. */
function textRow(item: PickerItem, sign: Run, width: number, background: string): Run[] {
  const path = joinPath(app.cwd, item.value)
  if (item.line === undefined || !item.at) {
    return twoEnds([sign, [' ', COLORS.text], [clean(item.label), nameColor(path), undefined, true], [`  ${clean(item.detail)}`, COLORS.muted]], [letterRun(path)], width, background)
  }
  const number = `${item.label.padStart(4)} `
  const room = width - 2 - widthOf(number)
  const { col, size } = item.at
  const end = col + size
  const line = item.line.replaceAll('\t', ' ')
  const indent = line.length - line.trimStart().length
  const isInSight = end - indent <= room
  const from = isInSight ? Math.min(indent, col) : Math.max(0, Math.min(col, col - Math.floor((room - size) / 2)))
  return fitRuns([
    sign, [' ', COLORS.text], [number, COLORS.lineNumber], [isInSight ? '' : '…', COLORS.muted],
    [clean(line.slice(from, col)), COLORS.muted], [clean(line.slice(col, end)), COLORS.bright, COLORS.search], [clean(line.slice(end, end + room)), COLORS.muted],
  ], width, background)
}

// ---- Source Control ----

function addScm(rows: Run[][], width: number, height: number): void {
  const end = rows.length + height
  if (app.scm.status) addCommit(rows, width)
  addChanges(rows, width, end - rows.length)
}

/** The message with the branch in the top border and the buttons in the bottom one. */
function addCommit(rows: Run[][], width: number): void {
  const isFocused = app.focus === 'commit'
  const color = isFocused ? COLORS.focus : COLORS.border
  const title = ' Source Control '
  const branch = branchRun(width - 4 - widthOf(title))
  sidebarZones.push({ y: rows.length, from: width - 2 - widthOf(branch[0]), to: width, action: { type: 'button', index: 2 } })
  sidebarZones.push({ y: rows.length, from: 0, to: width, action: { type: 'focus', focus: 'commit' } })
  rows.push(edgeRow(TOP, [[title, isFocused ? COLORS.bright : COLORS.muted, undefined, isFocused]], [branch], width, color))
  for (const row of messageRows(width - 2)) {
    sidebarZones.push({ y: rows.length, from: 0, to: width, action: { type: 'focus', focus: 'commit' } })
    rows.push(boxed(row, color))
  }
  rows.push(edgeRow(BOTTOM, buttonRuns(width, rows.length, color), [], width, color))
}

function branchRun(room: number): Run {
  const { status, button } = app.scm
  const isFocused = app.focus === 'commit' && button === 2
  const name = clean(status?.branch ?? '')
  // A long name matters more than the arrow
  const [before, after] = [' ⎇ ', widthOf(name) + 6 > room ? ' ' : ' ▾ ']
  const free = Math.max(1, room - widthOf(before + after))
  const shown = widthOf(name) > free ? `${name.slice(0, free - 1)}…` : name
  return [before + shown + after, isFocused ? COLORS.bright : COLORS.link, isFocused ? COLORS.focus : undefined]
}

/** Commit, and Push or Publish Branch, set into the box's border as its titles are. */
function buttonRuns(width: number, y: number, lineColor: string): Run[] {
  const { status, button } = app.scm
  const isTight = width < 35
  const isNew = status?.upstream === undefined && !status?.isDetached
  const ahead = status?.ahead ?? 0
  const push = isNew ? (isTight ? ' Publish ' : ' Publish Branch ') : ahead > 0 ? ` Push ↑${ahead} ` : ' Push '
  const runs: Run[] = []
  let x = 2
  for (const [index, label] of [' ✓ Commit ', push].entries()) {
    const isFocused = app.focus === 'commit' && button === index
    const isIdle = index === 1 && !isNew && ahead === 0
    if (index > 0) runs.push(['─', lineColor])
    sidebarZones.push({ y, from: x, to: x + widthOf(label), action: { type: 'button', index } })
    runs.push([label, isFocused ? COLORS.bright : isIdle ? COLORS.muted : COLORS.added, isFocused ? COLORS.focus : undefined, true])
    x += widthOf(label) + 1
  }
  return runs
}

function syncText(): string {
  const { status, busy } = app.scm
  if (busy !== '') return `${busy}…`
  if (!status) return ''
  const parts = [status.ahead > 0 ? `↑${status.ahead}` : '', status.behind > 0 ? `↓${status.behind}` : '', status.upstream === undefined && !status.isDetached ? 'not pushed' : '']
  return parts.filter(Boolean).join(' ')
}

function addChanges(rows: Run[][], width: number, height: number): void {
  const { scm } = app
  const isFocused = app.focus === 'scm'
  const section = { title: scm.status ? 'Changed files' : 'Source Control', detail: muted(syncText()), hint: hintFor(app.focus === 'commit' ? 'commit' : 'scm'), isFocused, focus: 'scm' } as const
  addSection(rows, width, height, section, (body, inner, bodyHeight) => {
    const items = scmRows()
    if (scm.status && (scm.search || scm.query !== '')) addSearch(body, ' / ', scm.query, scm.search, inner)
    const listHeight = Math.max(1, bodyHeight - body.length)
    if (!scm.status || items.length === 0) {
      const text = scm.status ? (scm.query === '' ? 'No changes' : 'No matches') : scm.root === undefined ? 'Not a Git repository' : 'Reading…'
      body.push(fitRuns([[` ${text}`, COLORS.muted]], inner, COLORS.background))
      for (let n = 1; n < listHeight; n++) body.push(fitRuns([], inner, COLORS.background))
      return
    }
    scm.cursor = Math.max(0, Math.min(scm.cursor, items.length - 1))
    scm.top = scrollTop(scm.top, scm.cursor, items.length, listHeight)
    addList(body, items, scm.top, listHeight, inner, 'change', (item, index, y) => scmRow(item, index === scm.cursor, isFocused, inner, y))
  })
}

function messageRows(width: number): Run[][] {
  const { message, button } = app.scm
  const isTyping = app.focus === 'commit' && button === undefined
  if (message.text === '' && !isTyping) return [fitRuns([[' Message (c to write)', COLORS.muted]], width, COLORS.background)]
  const lines = message.text.split('\n')
  const cursorLine = message.text.slice(0, message.cursor).split('\n').length - 1
  const first = Math.max(0, Math.min(cursorLine - MAX_MESSAGE_ROWS + 1, lines.length - 1))
  const lineStart = message.cursor === 0 ? 0 : message.text.lastIndexOf('\n', message.cursor - 1) + 1
  return lines.slice(first, first + MAX_MESSAGE_ROWS).map((line, n) => {
    if (!isTyping || first + n !== cursorLine) return fitRuns([[` ${clean(line)}`, COLORS.text]], width, COLORS.background)
    return inputRow(' ', { text: line, cursor: message.cursor - lineStart }, width)
  })
}

/** Stages or unstages a whole section, with the key that does the same. */
function allButton(section: Section, width: number, count: number, y: number): Run[] {
  if (section === 'conflicts') return []
  const label = section === 'staged' ? ' U − ' : ' S + '
  const end = width - widthOf(` ${count} `) - 2
  sidebarZones.push({ y, from: end - widthOf(label), to: end, action: { type: 'all', section } })
  return [[label.slice(0, 3), COLORS.muted], [label.slice(3), COLORS.link, undefined, true], [' ', COLORS.text]]
}

function scmRow(row: ScmRow, isCursor: boolean, isFocused: boolean, width: number, y: number): Run[] {
  const background = rowBackground(isCursor, isFocused)
  if (row.type === 'section') {
    const title = SECTIONS.find((s) => s.id === row.section)?.title ?? row.section
    return twoEnds([[app.scm.collapsed.has(row.section) && app.scm.query === '' ? ' ▸ ' : ' ▾ ', COLORS.muted], [title, COLORS.text, undefined, true]], [...allButton(row.section, width, row.count, y), [` ${row.count} `, COLORS.bright, COLORS.focus], [' ', COLORS.text]], width, background)
  }
  const { change } = row
  const isMarked = app.scm.marks.has(`${change.section}:${change.path}`)
  const dir = change.path.includes('/') ? dirName(change.path) : ''
  const color = LETTER_COLORS[change.letter] ?? COLORS.text
  return twoEnds([[isMarked ? ' ✓ ' : '   ', COLORS.added], ...highlighted(clean(baseName(change.path)), app.scm.query, color), [`  ${clean(dir)}`, COLORS.muted]], [[` ${change.letter} `, color]], width, background)
}

// ---- hints, questions and messages ----

/** Questions and errors must be readable in full, so they take rows of their own. */
function bottomRows(width: number): Run[][] {
  const { focus } = app
  if (focus === 'view' || focus === 'prompt') return []
  if (app.confirm) return wrap(app.confirm.question, COLORS.modified, width)
  if (app.notice && !app.hasLeader) return wrap(app.notice.text, app.notice.isError ? COLORS.removed : COLORS.text, width)
  return []
}

function wrap(text: string, color: string, width: number): Run[][] {
  const lines = ['']
  for (const word of clean(text).split(' ')) {
    const last = lines.at(-1)!
    if (last !== '' && widthOf(last) + widthOf(word) + 1 > width - 2) lines.push(word)
    else lines[lines.length - 1] = last === '' ? word : `${last} ${word}`
  }
  return lines.slice(0, 6).map((line) => fitRuns([[` ${line}`, color]], width, COLORS.background))
}

type SidebarFocus = 'files' | 'scm' | 'commit' | 'picker'

/** The keys of the box in use, or the ones that lead to it. */
function hintFor(section: SidebarFocus): Run[] {
  if (app.focus !== section) {
    const key = section === 'files' ? 'e' : section === 'picker' ? 't' : 's'
    return muted(app.focus === 'prompt' ? `Spc Spc ${key}` : `Spc ${key}`)
  }
  if (app.hasLeader) return [[' Space ', COLORS.link, undefined, true], [isTyping() ? 'e s f t b r p g x ?  Esc ' : 'e s f t b r p  a add  Esc ', COLORS.text]]
  return muted(keysOf(section))
}

const RESULT_KEYS = 'j k move  a add  m mark  Esc'
const TYPING_KEYS = 'Enter to the matches  Esc'

function keysOf(section: SidebarFocus): string {
  const { tree, scm, picker } = app
  switch (section) {
    case 'files':
      if (tree.search) return TYPING_KEYS
      return tree.results ? RESULT_KEYS : 'a add  m mark  / search  ?'
    case 'scm': return scm.search ? TYPING_KEYS : 's stage  c commit  b branch  ?'
    case 'commit': return scm.button === undefined ? 'Enter to buttons  S-Enter line' : 'Enter press  Tab next  Esc'
    case 'picker':
      if (!picker?.isListing) return TYPING_KEYS
      return picker.kind !== 'branches' ? RESULT_KEYS : 'j k move  Enter switch  Esc'
  }
}
