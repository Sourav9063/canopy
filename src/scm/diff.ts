import { diffArrays } from 'diff'

/** One changed region: lines [oldStart, oldEnd) became lines [newStart, newEnd). */
export type Hunk = { oldStart: number; oldEnd: number; newStart: number; newEnd: number }

export type DiffRow = { kind: 'same' | 'changed'; old?: number; new?: number; hunk?: number }

export type LineDiff = { hunks: Hunk[]; rows: DiffRow[] }

/** Past this, two versions are shown as one replaced block instead of keeping keys waiting. */
const DIFF_TIMEOUT_MS = 400

export function diffLines(oldLines: readonly string[], newLines: readonly string[]): LineDiff {
  const parts = diffArrays([...oldLines], [...newLines], { timeout: DIFF_TIMEOUT_MS })
  const hunks: Hunk[] = []
  const rows: DiffRow[] = []
  if (!parts) {
    addHunk(hunks, rows, { oldStart: 0, oldEnd: oldLines.length, newStart: 0, newEnd: newLines.length })
    return { hunks, rows }
  }
  let oldAt = 0
  let newAt = 0
  for (let i = 0; i < parts.length; ) {
    if (!parts[i]!.added && !parts[i]!.removed) {
      for (let n = 0; n < parts[i]!.value.length; n++) rows.push({ kind: 'same', old: oldAt++, new: newAt++ })
      i++
      continue
    }
    const hunk = { oldStart: oldAt, oldEnd: oldAt, newStart: newAt, newEnd: newAt }
    for (; i < parts.length && (parts[i]!.added || parts[i]!.removed); i++) {
      if (parts[i]!.removed) hunk.oldEnd += parts[i]!.value.length
      else hunk.newEnd += parts[i]!.value.length
    }
    oldAt = hunk.oldEnd
    newAt = hunk.newEnd
    addHunk(hunks, rows, hunk)
  }
  return { hunks, rows }
}

function addHunk(hunks: Hunk[], rows: DiffRow[], hunk: Hunk): void {
  const size = Math.max(hunk.oldEnd - hunk.oldStart, hunk.newEnd - hunk.newStart)
  if (size === 0) return
  for (let n = 0; n < size; n++) {
    const row: DiffRow = { kind: 'changed', hunk: hunks.length }
    if (hunk.oldStart + n < hunk.oldEnd) row.old = hunk.oldStart + n
    if (hunk.newStart + n < hunk.newEnd) row.new = hunk.newStart + n
    rows.push(row)
  }
  hunks.push(hunk)
}

/** Which old lines to remove and which new lines to bring in. */
export type Pick = { old: ReadonlySet<number>; new: ReadonlySet<number> }

export function pickHunk(hunk: Hunk): Pick {
  return { old: rangeSet(hunk.oldStart, hunk.oldEnd), new: rangeSet(hunk.newStart, hunk.newEnd) }
}

/** The old text with only the picked changes made. */
export function applyPick(oldLines: readonly string[], newLines: readonly string[], hunks: readonly Hunk[], pick: Pick): string[] {
  return merge(oldLines, newLines, hunks, (n) => !pick.old.has(n), (n) => pick.new.has(n))
}

/** The new text with only the picked changes undone. */
export function revertPick(oldLines: readonly string[], newLines: readonly string[], hunks: readonly Hunk[], pick: Pick): string[] {
  return merge(oldLines, newLines, hunks, (n) => pick.old.has(n), (n) => !pick.new.has(n))
}

function merge(oldLines: readonly string[], newLines: readonly string[], hunks: readonly Hunk[], keepsOld: (n: number) => boolean, takesNew: (n: number) => boolean): string[] {
  const out: string[] = []
  let at = 0
  for (const hunk of hunks) {
    out.push(...oldLines.slice(at, hunk.oldStart))
    for (let n = hunk.oldStart; n < hunk.oldEnd; n++) if (keepsOld(n)) out.push(oldLines[n]!)
    for (let n = hunk.newStart; n < hunk.newEnd; n++) if (takesNew(n)) out.push(newLines[n]!)
    at = hunk.oldEnd
  }
  out.push(...oldLines.slice(at))
  return out
}

function rangeSet(start: number, end: number): Set<number> {
  return new Set(Array.from({ length: end - start }, (_, n) => start + n))
}

export function countChanges(hunks: readonly Hunk[]): { added: number; removed: number } {
  return hunks.reduce(
    (sum, h) => ({ added: sum.added + h.newEnd - h.newStart, removed: sum.removed + h.oldEnd - h.oldStart }),
    { added: 0, removed: 0 },
  )
}
