import type { LineDiff } from '../scm/diff.ts'

/** What one drawn row stands for: line numbers count from 0. */
export type DiffMeta = { old?: number; new?: number; hunk?: number; hidden?: number }

export type DiffLayout = { meta: DiffMeta[]; /** One text column (unified) or two (old, new). */ columns: string[][] }

/** Arranges a diff in rows, hiding lines farther than `context` from a change when it is given. */
export function layoutDiff(diff: LineDiff, oldLines: readonly string[], newLines: readonly string[], isSplit: boolean, context?: number): DiffLayout {
  const rows = context === undefined ? diff.rows : foldRows(diff, context)
  const meta = isSplit ? rows.map(toMeta) : unifyRows(rows)
  const textOf = (lines: readonly string[], n: number | undefined) => (n === undefined ? '' : lines[n] ?? '')
  const columns = isSplit
    ? [meta.map((m) => textOf(oldLines, m.old)), meta.map((m) => textOf(newLines, m.new))]
    : [meta.map((m) => (m.new === undefined ? textOf(oldLines, m.old) : textOf(newLines, m.new)))]
  return { meta, columns }
}

type Row = LineDiff['rows'][number] | { kind: 'fold'; hidden: number }

function toMeta(row: Row): DiffMeta {
  if (row.kind === 'fold') return { hidden: row.hidden }
  const { kind: _, ...meta } = row
  return meta
}

function foldRows(diff: LineDiff, context: number): Row[] {
  const isNear = new Uint8Array(diff.rows.length)
  diff.rows.forEach((row, at) => {
    if (row.kind === 'changed') isNear.fill(1, Math.max(0, at - context), at + context + 1)
  })
  const out: Row[] = []
  diff.rows.forEach((row, at) => {
    if (isNear[at]) return void out.push(row)
    const last = out.at(-1)
    if (last?.kind === 'fold') last.hidden++
    else out.push({ kind: 'fold', hidden: 1 })
  })
  return out
}

/** Unified order: all removed lines of a change, then all added ones. */
function unifyRows(rows: readonly Row[]): DiffMeta[] {
  const out: DiffMeta[] = []
  let added: DiffMeta[] = []
  let hunk: number | undefined
  const flush = () => {
    out.push(...added)
    added = []
  }
  for (const row of rows) {
    const next = row.kind === 'changed' ? row.hunk : undefined
    if (next !== hunk) flush()
    hunk = next
    if (row.kind !== 'changed') out.push(toMeta(row))
    else {
      const at = row.hunk === undefined ? {} : { hunk: row.hunk }
      if (row.old !== undefined) out.push({ old: row.old, ...at })
      if (row.new !== undefined) added.push({ new: row.new, ...at })
    }
  }
  flush()
  return out
}
