import { activeVim, app, isModified, isPreviewing, type DiffSide, type DiffView, type FileView, type View } from '../app/state.ts'
import { ordered } from '../editor/text.ts'
import type { Vim } from '../editor/vim.ts'
import { colorsAt } from '../io/highlight.ts'
import { relativePath } from '../io/paths.ts'
import { allChanges } from '../scm/rows.ts'
import { countChanges } from '../scm/diff.ts'
import { applyLayout, isSplit, prefersUnified } from '../view/diff.ts'
import { BOTTOM, boxed, edgeRow, fitRuns, TOP, twoEnds } from './bars.ts'
import { cellWidth, clean, COLORS, paintLine, type LinePaint, type Run } from './paint.ts'

type Mark = NonNullable<LinePaint['marks']>[number]

const SCROLL_MARGIN = 3
const SIDE_MARGIN = 6
const TAB_WIDTH = 4
const CHANGED_TEXT = { old: '#7d2429', new: '#1a5c2e' }
/** Row that a click at a given height lands on, set by the last frame. */
export const viewHit = { top: 1, gutter: 0, split: 0 }

export function viewRows(view: View, width: number, height: number): Run[][] {
  const isFocused = app.focus === 'view'
  const frameWidth = width
  const color = isFocused ? COLORS.focus : COLORS.border
  width -= 2
  if (view.kind === 'diff') matchLayout(view, width)
  const isReplay = view.kind === 'diff' && view.source.type === 'replay'
  const head = [titleRow(view, frameWidth, isFocused, color), ...(isReplay ? [boxed(timelineRow(view, width), color)] : [])]
  const bodyHeight = Math.max(1, height - head.length - 1)
  const vim = activeVim(view)
  vim.view.height = bodyHeight
  keepCursorVisible(vim, bodyHeight)
  viewHit.top = head.length
  const body = view.kind === 'file' ? fileRows(view, width, bodyHeight, isFocused) : view.kind === 'diff' ? diffRows(view, width, bodyHeight, isFocused) : textRows(view, width, bodyHeight, isFocused)
  return [...head, ...body.map((row) => boxed(row, color)), statusRow(view, frameWidth, isFocused, color)]
}

/** Side by side needs room, so a narrower window lays the diff out again. */
function matchLayout(view: DiffView, width: number): void {
  if (view.isUnified === undefined && isSplit(view) === prefersUnified(view, width)) applyLayout(view)
}

function keepCursorVisible(vim: Vim, height: number): void {
  const margin = Math.min(SCROLL_MARGIN, Math.floor((height - 1) / 2))
  const last = Math.max(0, vim.lines.length - height)
  const top = Math.max(Math.min(vim.view.top, vim.row - margin), vim.row + margin - height + 1)
  vim.view.top = Math.max(0, Math.min(top, last))
}

function displayColumn(line: string, col: number): number {
  let column = 0
  for (const ch of line.slice(0, col)) column += ch === '\t' ? TAB_WIDTH - (column % TAB_WIDTH) : Math.max(1, cellWidth(ch.codePointAt(0)!))
  return column
}

function scrollSideways(view: View, vim: Vim, width: number): number {
  const column = displayColumn(vim.lines[vim.row]!, vim.col)
  if (column < view.left + SIDE_MARGIN) view.left = Math.max(0, column - SIDE_MARGIN)
  if (column >= view.left + width - SIDE_MARGIN) view.left = column - width + SIDE_MARGIN + 1
  return view.left
}

function titleRow(view: View, width: number, isFocused: boolean, color: string): Run[] {
  const vim = activeVim(view)
  const nameColor = isFocused ? COLORS.bright : COLORS.muted
  const title = (text: string): Run => [` ${clean(text)} `, nameColor, undefined, isFocused]
  const position: Run = [` ${vim.row + 1}:${vim.col + 1} `, COLORS.muted]
  if (view.kind === 'text') return edgeRow(TOP, [title(view.title)], [position], width, color)
  const name = relativePath(app.cwd, view.path)
  if (view.kind === 'file') {
    const left: Run[] = [title(name), [isModified(view) ? '● ' : '', COLORS.bright], [view.isConflicted ? 'changed on disk ' : '', COLORS.orange]]
    return edgeRow(TOP, left, [[` ${view.color.language ?? 'text'}`, COLORS.muted], position], width, color)
  }
  const { added, removed } = countChanges(view.diff.hunks)
  const { source } = view
  let place = ''
  if (source.type === 'replay') place = `step ${source.step + 1} of ${app.replay.turns[source.turn]?.steps.length ?? 0}`
  else {
    const changes = allChanges()
    place = `${changes.findIndex((c) => c.path === source.change.path && c.section === source.change.section) + 1} of ${changes.length}`
  }
  const left: Run[] = [[source.type === 'replay' ? ' Replay ' : '', COLORS.link], title(name), [` ${view.label} `, COLORS.muted]]
  return edgeRow(TOP, left, [[` +${added}`, COLORS.added], [` -${removed}`, COLORS.removed], [`  ${place} `, COLORS.muted]], width, color)
}

/** The steps of a replayed turn, with the current one marked. */
function timelineRow(view: DiffView, width: number): Run[] {
  if (view.source.type !== 'replay') return []
  const { turn, step } = view.source
  const steps = app.replay.turns[turn]?.steps ?? []
  const shown = Math.max(3, Math.floor((width - 24) / 5))
  const first = Math.max(0, Math.min(step - Math.floor(shown / 2), steps.length - shown))
  const runs = steps.slice(first, first + shown).map((_, n): Run => {
    const at = first + n
    return at === step ? [`[${at + 1}]`.padStart(5), COLORS.link] : [` ${at + 1} `.padStart(5), at < step ? COLORS.text : COLORS.lineNumber]
  })
  const kept = app.replay.turns.filter((t) => t.steps.length > 0).length
  return twoEnds(runs, [[app.replay.isPlaying ? ' ▶ playing ' : '', COLORS.added], [kept > 1 ? ` turn ${turn + 1} ` : '', COLORS.muted]], width, COLORS.background)
}

// ---- bodies ----

function fileRows(view: FileView, width: number, height: number, isFocused: boolean): Run[][] {
  const { vim } = view
  const digits = Math.max(3, String(vim.lines.length).length)
  const textWidth = width - digits - 3
  viewHit.gutter = digits + 3
  viewHit.split = 0
  const left = scrollSideways(view, vim, textWidth)
  const signs = changeSigns(view)
  return rowRange(vim, height, (row) => {
    const isCursorRow = row === vim.row
    const background = isCursorRow ? COLORS.cursorRow : COLORS.background
    const sign = signs(row)
    return [
      [sign ? '▎' : ' ', sign ?? COLORS.text, background],
      [`${String(row + 1).padStart(digits)}  `, isCursorRow ? COLORS.text : COLORS.lineNumber, background],
      ...paintLine({ text: vim.lines[row]!, colors: colorsAt(view.color, vim.lines, row), width: textWidth, background, left, cursor: cursorAt(vim, row, isFocused), marks: marksAt(vim, row) }),
    ]
  }, width)
}

function changeSigns(view: FileView): (row: number) => string | undefined {
  const hunks = view.gitDiff?.hunks ?? []
  return (row) => {
    const hunk = hunks.find((h) => (h.newEnd > h.newStart ? row >= h.newStart && row < h.newEnd : row === Math.max(0, h.newStart - 1)))
    if (!hunk) return undefined
    if (hunk.newEnd === hunk.newStart) return COLORS.removed
    return hunk.oldEnd === hunk.oldStart ? COLORS.added : COLORS.modified
  }
}

function textRows(view: Extract<View, { kind: 'text' }>, width: number, height: number, isFocused: boolean): Run[][] {
  const { vim } = view
  viewHit.gutter = 1
  viewHit.split = 0
  const left = scrollSideways(view, vim, width - 1)
  return rowRange(vim, height, (row) => {
    const background = row === vim.row ? COLORS.cursorRow : COLORS.background
    return [[' ', COLORS.text, background], ...paintLine({ text: vim.lines[row]!, width: width - 1, background, left, cursor: cursorAt(vim, row, isFocused), marks: marksAt(vim, row) })]
  }, width)
}

function rowRange(vim: Vim, height: number, paint: (row: number) => Run[], width: number): Run[][] {
  return Array.from({ length: height }, (_, n) => {
    const row = vim.view.top + n
    return row < vim.lines.length ? paint(row) : [[' '.repeat(width), COLORS.text, COLORS.background]]
  })
}

function diffRows(view: DiffView, width: number, height: number, isFocused: boolean): Run[][] {
  if (view.meta.length === 0) {
    const note = view.old.isMissing || view.new.isMissing ? 'The file is empty' : 'No line differs. The change is in the file mode or its last line break.'
    return Array.from({ length: height }, (_, n) => fitRuns([[n === 1 ? `  ${note}` : '', COLORS.muted]], width, COLORS.background))
  }
  const digits = Math.max(3, String(Math.max(view.old.lines.length, view.new.lines.length)).length)
  const vim = activeVim(view)
  if (!isSplit(view)) {
    const textWidth = width - digits * 2 - 5
    viewHit.gutter = digits * 2 + 5
    viewHit.split = 0
    const left = scrollSideways(view, vim, textWidth)
    return rowRange(vim, height, (row) => {
      const meta = view.meta[row]!
      if (meta.hidden !== undefined) return hiddenRow(meta.hidden, width, row === vim.row)
      const side = meta.hunk === undefined ? undefined : meta.new === undefined ? 'old' : 'new'
      const numbers = `${numberText(meta.old, digits)} ${numberText(meta.new, digits)} `
      return [...gutter(numbers, side, row === vim.row), ...cell(view, side ?? 'new', row, textWidth, left, vim, isFocused)]
    }, width)
  }
  const leftWidth = Math.floor((width - 1) / 2)
  viewHit.gutter = digits + 3
  viewHit.split = leftWidth + 1
  const left = scrollSideways(view, vim, leftWidth - digits - 3)
  const paintSide = (at: 0 | 1, row: number, size: number): Run[] => {
    const side = at === 0 ? 'old' : 'new'
    const meta = view.meta[row]!
    const number = meta[side]
    if (number === undefined) return fitRuns([['╱'.repeat(size), COLORS.filler]], size, COLORS.background)
    const isChanged = meta.hunk !== undefined
    return [...gutter(`${numberText(number, digits)} `, isChanged ? side : undefined, row === vim.row), ...cell(view, side, row, size - digits - 3, left, view.vims[at]!, isFocused && view.side === at)]
  }
  return rowRange(vim, height, (row) => {
    const { hidden } = view.meta[row]!
    if (hidden !== undefined) return hiddenRow(hidden, width, row === vim.row)
    return [...paintSide(0, row, leftWidth), ['│', COLORS.border, COLORS.background], ...paintSide(1, row, width - leftWidth - 1)]
  }, width)
}

function numberText(line: number | undefined, digits: number): string {
  return (line === undefined ? '' : String(line + 1)).padStart(digits)
}

function gutter(numbers: string, side: 'old' | 'new' | undefined, isCursorRow: boolean): Run[] {
  const background = rowBackground(side, isCursorRow)
  const color = side === undefined ? COLORS.muted : side === 'old' ? COLORS.removed : COLORS.added
  return [[numbers, isCursorRow ? COLORS.text : COLORS.lineNumber, background], [side === undefined ? '  ' : side === 'old' ? '- ' : '+ ', color, background]]
}

function rowBackground(side: 'old' | 'new' | undefined, isCursorRow: boolean): string {
  if (side === undefined) return isCursorRow ? COLORS.cursorRow : COLORS.background
  return side === 'old' ? COLORS.removedRow : COLORS.addedRow
}

function cell(view: DiffView, side: 'old' | 'new', row: number, width: number, left: number, vim: Vim, isActive: boolean): Run[] {
  const meta = view.meta[row]!
  const source: DiffSide = view[side]
  const line = meta[side] ?? 0
  const text = source.lines[line] ?? ''
  const background = rowBackground(meta.hunk === undefined ? undefined : side, row === vim.row)
  const isOwnSide = !isSplit(view) || view.vims[view.side] === vim
  return paintLine({
    text, colors: colorsAt(source.color, source.lines, line), width, background, left,
    cursor: cursorAt(vim, row, isActive), marks: [...changedPart(view, side, row), ...(isOwnSide ? marksAt(vim, row) : [])],
  })
}

/** The part of a replaced line that differs from its partner, when the two are alike enough. */
function changedPart(view: DiffView, side: 'old' | 'new', row: number): Mark[] {
  const meta = view.meta[row]!
  const hunk = view.diff.hunks[meta.hunk ?? -1]
  const line = meta[side]
  if (!hunk || line === undefined) return []
  const offset = line - (side === 'old' ? hunk.oldStart : hunk.newStart)
  const [oldAt, newAt] = [hunk.oldStart + offset, hunk.newStart + offset]
  if (oldAt >= hunk.oldEnd || newAt >= hunk.newEnd) return []
  const before = view.old.lines[oldAt]!
  const after = view.new.lines[newAt]!
  const shortest = Math.min(before.length, after.length)
  let start = 0
  while (start < shortest && before[start] === after[start]) start++
  let tail = 0
  while (tail < shortest - start && before.at(-1 - tail) === after.at(-1 - tail)) tail++
  if (start + tail < shortest * 0.4) return []
  return [{ start, end: (side === 'old' ? before : after).length - tail, background: CHANGED_TEXT[side] }].filter((m) => m.end > m.start)
}

function hiddenRow(count: number, width: number, isCursorRow: boolean): Run[] {
  return fitRuns([[`   ⋯ ${count} unchanged ${count === 1 ? 'line' : 'lines'}`, COLORS.lineNumber]], width, isCursorRow ? COLORS.cursorRow : COLORS.background)
}

// ---- cursor, selection, search ----

function cursorAt(vim: Vim, row: number, isFocused: boolean): number | undefined {
  const isElsewhere = vim.mode === 'command' || vim.mode === 'search'
  return isFocused && !isElsewhere && row === vim.row ? vim.col : undefined
}

function marksAt(vim: Vim, row: number): Mark[] {
  const marks = searchMarks(vim, row)
  if (!vim.isVisual) return marks
  const [start, end] = ordered(vim.anchor, { row: vim.row, col: vim.col })
  if (row < start.row || row > end.row) return marks
  const { length } = vim.lines[row]!
  const background = COLORS.selection
  if (vim.mode === 'vline') marks.push({ start: 0, end: length + 1, background })
  else if (vim.mode === 'vblock') marks.push({ start: Math.min(vim.anchor.col, vim.col), end: Math.min(length, Math.max(vim.anchor.col, vim.col) + 1), background })
  else marks.push({ start: row === start.row ? start.col : 0, end: row === end.row ? end.col + 1 : length + 1, background })
  return marks
}

function searchMarks(vim: Vim, row: number): Mark[] {
  const query = vim.mode === 'search' ? vim.cmdline : vim.query
  if (query === '') return []
  const isExact = query !== query.toLowerCase()
  const line = isExact ? vim.lines[row]! : vim.lines[row]!.toLowerCase()
  const marks: Mark[] = []
  for (let at = line.indexOf(query); at >= 0; at = line.indexOf(query, at + query.length)) {
    const isCurrent = row === vim.row && at === vim.col
    marks.push({ start: at, end: at + query.length, background: isCurrent ? COLORS.match : COLORS.search })
  }
  return marks
}

// ---- status row ----

const MODES: Record<Vim['mode'], { name: string; color: string }> = {
  normal: { name: 'NORMAL', color: COLORS.link }, insert: { name: 'INSERT', color: COLORS.added },
  visual: { name: 'VISUAL', color: COLORS.purple }, vline: { name: 'V-LINE', color: COLORS.purple }, vblock: { name: 'V-BLOCK', color: COLORS.purple },
  command: { name: '', color: COLORS.text }, search: { name: '', color: COLORS.text },
}

function statusRow(view: View, width: number, isFocused: boolean, color: string): Run[] {
  const vim = activeVim(view)
  const line = (left: readonly Run[], right: readonly Run[] = []) => edgeRow(BOTTOM, left, right, width, color)
  if (!isFocused) return line([[` ${unfocusedHint(view)} `, COLORS.muted]])
  if (app.confirm) return line([[` ${app.confirm.question} `, COLORS.modified]])
  if (vim.mode === 'command' || vim.mode === 'search') {
    return line([[` ${vim.mode === 'command' ? ':' : '/'}${clean(vim.cmdline)}`, COLORS.text], [' ', COLORS.cursorText, COLORS.cursor], [' ', COLORS.text]])
  }
  if (app.hasLeader) return line([[' Space ', COLORS.link, undefined, true], [` ${leaderHints(view)} `, COLORS.text]])
  const pending = app.prefix || vim.pendingKeys
  const mode = MODES[vim.mode]
  const left: Run[] = [[` ${mode.name} `, mode.color, undefined, true]]
  if (app.notice) left.push([` ${clean(app.notice.text)} `, app.notice.isError ? COLORS.removed : COLORS.text])
  return line(left, [[pending ? ` ${pending} ` : '', COLORS.modified], [app.notice ? '' : ` ${selectionSize(vim)}${hints(view, vim)} `, COLORS.muted]])
}

function unfocusedHint(view: View): string {
  if (app.focus === 'prompt') return 'Spc Spc Spc  back to this view'
  if (!isPreviewing()) return 'Spc o  back to this view'
  const move = view.kind !== 'diff' ? 'half page' : view.source.type === 'replay' ? 'edit' : 'change'
  return `PREVIEW  n N ${move}  Enter again goes in  Spc Esc close`
}

function selectionSize(vim: Vim): string {
  if (!vim.isVisual) return ''
  const lines = Math.abs(vim.row - vim.anchor.row) + 1
  return `${lines} ${lines === 1 ? 'line' : 'lines'}  `
}

function leaderHints(view: View): string {
  const own = view.kind === 'file' ? 'w save  a add file  d/u half page  ' : ''
  return `${own}Esc close  e files  s source control  f find  t text  r replay  p prompt  ? keys`
}

function hints(view: View, vim: Vim): string {
  if (vim.mode === 'insert') return 'Esc stop typing'
  if (vim.isVisual) return view.kind === 'diff' && view.source.type === 'change' ? 'S-Enter add  s stage lines' : 'S-Enter add to message'
  if (view.kind === 'text') return 'q close'
  if (view.kind === 'file') return 'S-Enter add  Spc w save  Spc Esc close'
  if (view.source.type === 'replay') return 'n next  N prev  P play  Enter open  S-Enter add  q close'
  return `${view.source.change.section === 'staged' ? 's unstage' : 's stage  x discard'}  n change  ]f file  Enter edit  q close`
}
