import { app, touch, type DiffSide, type DiffSource, type DiffView, type EngineInterface } from '../app/state.ts'
import { say } from '../app/feedback.ts'
import { formatText, ordered, parseText } from '../editor/text.ts'
import { Vim } from '../editor/vim.ts'
import { coloredText } from '../io/highlight.ts'
import { baseName } from '../io/paths.ts'
import { applyPick, diffLines, pickHunk, revertPick, type Pick } from '../scm/diff.ts'
import { changePath, discardFile, discardLines, readBlob, refreshStatus, stage, unstage, writeIndex } from '../scm/repo.ts'
import { allChanges } from '../scm/rows.ts'
import type { Change } from '../scm/status.ts'
import { layoutDiff, type DiffMeta } from './diff-layout.ts'
import { openFile } from './file.ts'
import { closeView, showView } from './open.ts'

const MIN_SPLIT_WIDTH = 100
const FOLD_CONTEXT = 3
const MAX_SIDE_BYTES = 4 * 1024 * 1024

export async function openChange($: EngineInterface, change: Change, near?: DiffMeta, takesKeys = (): boolean => true): Promise<void> {
  const path = changePath(change)
  if (change.section === 'conflicts') return openConflict($, path, takesKeys)
  const texts = await readSides($, change, path)
  const label = change.section === 'staged' ? 'Staged' : change.letter === 'U' ? 'New file' : 'Changes'
  const view = createDiff(path, { type: 'change', change }, label, texts.old, texts.new)
  const known = app.view?.kind === 'diff' ? app.view : undefined
  if (known) Object.assign(view, { isFolded: known.isFolded, ...(known.isUnified === undefined ? {} : { isUnified: known.isUnified }) })
  applyLayout(view)
  if (near) {
    moveNear(view, near)
    // After staging a change, the next one is what the user wants to look at
    if (near.hunk !== undefined && view.meta[currentRow(view)]?.hunk === undefined) goToHunk(view, 1) || goToHunk(view, -1)
  } else goToHunk(view, 1, -1)
  await (known ? replaceView(view) : showView($, view, takesKeys))
}

async function openConflict($: EngineInterface, path: string, takesKeys: () => boolean): Promise<void> {
  if (!(await $.fs.exists(path))) throw new Error('One side deleted this file. Resolve it with git add or git rm.')
  const { lines } = parseText(await $.fs.read(path))
  await openFile($, path, { row: Math.max(0, lines.findIndex((line) => line.startsWith('<<<<<<<'))) }, takesKeys)
}

async function replaceView(view: DiffView): Promise<void> {
  app.view = view
  touch()
}

async function readSides($: EngineInterface, change: Change, path: string): Promise<{ old: string | undefined; new: string | undefined }> {
  const from = change.origPath ?? change.path
  if (change.section === 'staged') {
    const [old, staged] = await Promise.all([readBlob($, `HEAD:${from}`), readBlob($, `:0:${change.path}`)])
    return { old, new: staged }
  }
  const old = change.letter === 'U' ? undefined : await readBlob($, `:0:${from}`)
  if (!(await $.fs.exists(path))) return { old, new: undefined }
  const stat = await $.fs.stat(path)
  if (stat.kind !== 'file') throw new Error(`${change.path} is a folder or submodule, so there is no diff to show`)
  if (stat.size > MAX_SIDE_BYTES) throw new Error(`${change.path} is larger than 4 MB`)
  return { old, new: await $.fs.read(path) }
}

export function createDiff(path: string, source: DiffSource, label: string, oldText: string | undefined, newText: string | undefined): DiffView {
  if (oldText?.includes('\0') || newText?.includes('\0')) throw new Error(`${baseName(path)} is a binary file`)
  const [older, newer] = [toSide(path, oldText), toSide(path, newText)]
  return {
    kind: 'diff', path, source, label, old: older, new: newer, diff: diffLines(older.lines, newer.lines),
    meta: [], vims: [], side: 1, left: 0, isFolded: false,
  }
}

function toSide(path: string, text: string | undefined): DiffSide {
  const { lines, format } = parseText(text ?? '')
  // An empty text has no lines, where the parser answers one empty line
  return { lines: text ? lines : [], format, color: coloredText(path), isMissing: text === undefined, isLossy: text?.includes('\uFFFD') ?? false }
}

/** Lays the rows out for the current width, keeping the cursor on its line. */
export function applyLayout(view: DiffView): void {
  const isUnified = view.isUnified ?? prefersUnified(view, app.viewSize.width)
  const at = view.meta[currentRow(view)]
  const { meta, columns } = layoutDiff(view.diff, view.old.lines, view.new.lines, !isUnified, view.isFolded ? FOLD_CONTEXT : undefined)
  const height = view.vims[0]?.view.height ?? 20
  view.meta = meta
  view.vims = columns.map((lines) => new Vim(lines, true))
  for (const vim of view.vims) vim.view.height = height
  view.side = isUnified ? 0 : 1
  if (at) moveNear(view, at)
}

/** A new or deleted file has one side only, and a narrow window has no room for two. */
export function prefersUnified(view: DiffView, width: number): boolean {
  return width < MIN_SPLIT_WIDTH || view.old.isMissing || view.new.isMissing
}

export function isSplit(view: DiffView): boolean {
  return view.vims.length === 2
}

function currentRow(view: DiffView): number {
  return view.vims[view.side]?.row ?? 0
}

function moveNear(view: DiffView, at: DiffMeta): void {
  const found = view.meta.findIndex((m) => (at.new !== undefined && m.new !== undefined && m.new >= at.new) || (at.new === undefined && at.old !== undefined && m.old !== undefined && m.old >= at.old))
  moveBoth(view, found < 0 ? view.meta.length - 1 : found)
}

function moveBoth(view: DiffView, row: number): void {
  for (const vim of view.vims) vim.moveTo({ row, col: vim.col })
}

/** Keeps the two sides on the same row and scroll position. */
export function alignSides(view: DiffView): void {
  const active = view.vims[view.side]
  const other = view.vims[1 - view.side]
  if (!active || !other) return
  if (other.row !== active.row) other.moveTo({ row: active.row, col: other.col })
  other.view.top = active.view.top
}

export function switchSide(view: DiffView, side: number): void {
  if (!isSplit(view)) return
  alignSides(view)
  view.vims[view.side]!.leaveVisual()
  view.side = side
}

/** Moves to the next or previous change; answers false at the last one. */
export function goToHunk(view: DiffView, direction: 1 | -1, from = currentRow(view)): boolean {
  const here = view.meta[from]?.hunk
  for (let row = from + direction; row >= 0 && row < view.meta.length; row += direction) {
    const { hunk } = view.meta[row]!
    if (hunk === undefined || hunk === here) continue
    // Going up, stop at the change's first row rather than its last
    moveBoth(view, view.meta.findIndex((m) => m.hunk === hunk))
    return true
  }
  return false
}

export async function openNextChange($: EngineInterface, view: DiffView, direction: 1 | -1): Promise<void> {
  if (view.source.type !== 'change') return
  const { change } = view.source
  const changes = allChanges()
  const at = changes.findIndex((c) => c.path === change.path && c.section === change.section)
  const next = changes[at + direction]
  if (!next) return say($, direction === 1 ? 'Last file' : 'First file')
  await openChange($, next)
}

function selectedRows(view: DiffView): DiffMeta[] {
  const vim = view.vims[view.side]!
  if (!vim.isVisual) return []
  const [start, end] = ordered(vim.anchor, { row: vim.row, col: vim.col })
  return view.meta.slice(start.row, end.row + 1)
}

/** The selected changed lines, or the whole change under the cursor. */
function pickAtCursor(view: DiffView): Pick {
  const rows = selectedRows(view).filter((m) => m.hunk !== undefined)
  if (rows.length > 0) {
    const numbers = (side: 'old' | 'new') => new Set(rows.flatMap((m) => (m[side] === undefined ? [] : [m[side]])))
    return { old: numbers('old'), new: numbers('new') }
  }
  const hunk = view.diff.hunks[view.meta[currentRow(view)]?.hunk ?? -1]
  if (!hunk) throw new Error('Move to a change first: ]c and [c')
  return pickHunk(hunk)
}

/** Joins picked lines, taking the final line break from the side the last line came from. */
function textOf(view: DiffView, lines: string[], base: DiffSide): string {
  if (lines.length === 0) return ''
  const matches = (side: DiffSide) => side.lines.length === lines.length && side.lines.every((line, at) => line === lines[at])
  const ending = [view.old, view.new].find(matches) ?? base
  return formatText(lines, { eol: base.format.eol, hasFinalNewline: ending === base ? base.format.hasFinalNewline : ending.format.hasFinalNewline })
}

function assertPartial(view: DiffView): void {
  if (view.old.isLossy || view.new.isLossy) throw new Error('This file is not UTF-8, so only the whole file can be staged or discarded')
}

/** Stages, or in the staged view unstages, the change or lines under the cursor. */
export async function toggleStaged($: EngineInterface, view: DiffView): Promise<void> {
  if (view.source.type !== 'change') return
  const { change } = view.source
  const at = view.meta[currentRow(view)]
  const isStaged = change.section === 'staged'
  const isWhole = view.diff.hunks.length === 0 || view.old.isMissing || view.new.isMissing || change.origPath !== undefined
  if (isWhole) await (isStaged ? unstage($, [change]) : stage($, [change]))
  else {
    assertPartial(view)
    const pick = pickAtCursor(view)
    const { old: older, new: newer, diff } = view
    const lines = (isStaged ? revertPick : applyPick)(older.lines, newer.lines, diff.hunks, pick)
    const base = isStaged ? newer : older
    await writeIndex($, change.path, textOf(view, lines, base), formatSide(base))
  }
  await afterChange($, change, at)
  say($, isStaged ? 'Unstaged' : 'Staged')
}

export async function discardAtCursor($: EngineInterface, view: DiffView): Promise<void> {
  if (view.source.type !== 'change') return
  const { change } = view.source
  const at = view.meta[currentRow(view)]
  if (view.diff.hunks.length === 0 || view.old.isMissing || view.new.isMissing) await discardFile($, change)
  else {
    assertPartial(view)
    const lines = revertPick(view.old.lines, view.new.lines, view.diff.hunks, pickAtCursor(view))
    await discardLines($, view.path, textOf(view, lines, view.new), formatSide(view.new))
  }
  await afterChange($, change, at)
  say($, 'Discarded.  u in Source Control undoes it')
}

function formatSide(side: DiffSide): string {
  return side.lines.length === 0 ? '' : formatText(side.lines, side.format)
}

/** Shows what is left of the file's changes, or the next file when none are. */
async function afterChange($: EngineInterface, change: Change, at: DiffMeta | undefined): Promise<void> {
  const before = allChanges()
  const index = before.findIndex((c) => c.path === change.path && c.section === change.section)
  await refreshStatus($)
  const same = allChanges().find((c) => c.path === change.path && c.section === change.section)
  if (same) return openChange($, same, at)
  const rest = allChanges().filter((c) => c.section === change.section)
  const next = rest.find((c) => before.findIndex((b) => b.path === c.path && b.section === c.section) > index) ?? rest.at(-1)
  if (next) return openChange($, next)
  closeView($)
  app.focus = 'scm'
}

/** Reads the shown change again after someone changed the file or the index. */
export async function followDisk($: EngineInterface, view: DiffView): Promise<void> {
  if (view.source.type !== 'change' || view.vims[view.side]!.isVisual) return
  const { change } = view.source
  const now = allChanges().find((c) => c.path === change.path && c.section === change.section)
  if (!now) return
  const texts = await readSides($, now, view.path)
  const isSame = (texts.old ?? '') === formatSide(view.old) && (texts.new ?? '') === formatSide(view.new)
  if (isSame || app.view !== view) return
  await openChange($, now, view.meta[currentRow(view)] ?? {})
}
