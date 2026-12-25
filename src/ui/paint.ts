/** GitHub Dark Default on black. Highlighted rows are deep blue, never gray. */
export const COLORS = {
  background: '#000000', text: '#e6edf3', bright: '#ffffff', muted: '#8b949e', lineNumber: '#6e7681', border: '#30363d',
  focus: '#1f6feb', link: '#58a6ff', added: '#3fb950', removed: '#f85149', modified: '#d29922', purple: '#bc8cff', orange: '#ffa657',
  cursorRow: '#0e182b', selectedRow: '#1d3a63', selection: '#1d4272', search: '#5c4813', addedRow: '#0d2818', removedRow: '#2d1115', filler: '#21262d',
  button: '#238636', buttonAlt: '#0f5323', cursor: '#e6edf3', cursorText: '#000000',
} as const

/** A piece of a line: text, color, and optionally a background and bold type. */
export type Run = readonly [text: string, color: string, background?: string, isBold?: boolean]

const TAB_WIDTH = 4

type Cell = { ch: string; color: string; bg: string; width: number }

export type LinePaint = {
  text: string
  /** Colored pieces covering `text`; plain when absent. */
  colors?: readonly Run[] | undefined
  width: number
  background: string
  /** First visible column. */
  left: number
  cursor?: number | undefined
  /** Column ranges, end exclusive, painted under the text. */
  marks?: readonly { start: number; end: number; background: string }[]
}

/** Lays one line out in exactly `width` terminal cells. */
export function paintLine(paint: LinePaint): Run[] {
  const { text, width, background, left, cursor, marks = [] } = paint
  const cells: Cell[] = []
  const colorAt = colorLookup(paint.colors)
  const backgroundAt = (at: number) => marks.findLast((m) => at >= m.start && at < m.end)?.background ?? background
  let column = 0
  for (let at = 0; at < text.length && column < left + width; ) {
    const code = text.codePointAt(at)!
    const ch = String.fromCodePoint(code)
    const isCursor = cursor !== undefined && cursor >= at && cursor < at + ch.length
    const color = isCursor ? COLORS.cursorText : colorAt(at)
    const bg = isCursor ? COLORS.cursor : backgroundAt(at)
    if (ch === '\t') {
      const size = TAB_WIDTH - (column % TAB_WIDTH)
      for (let n = 0; n < size; n++) cells.push({ ch: ' ', color, bg: n === 0 ? bg : backgroundAt(at), width: 1 })
      column += size
    } else {
      const size = cellWidth(code)
      cells.push({ ch: size === 0 ? '·' : ch, color, bg, width: Math.max(1, size) })
      column += Math.max(1, size)
    }
    at += ch.length
  }
  if (cursor !== undefined && cursor >= text.length) cells.push({ ch: ' ', color: COLORS.cursorText, bg: COLORS.cursor, width: 1 })
  // A marked empty line, or a mark past the end, still shows one cell
  else if (marks.some((m) => m.end > text.length)) cells.push({ ch: ' ', color: COLORS.text, bg: backgroundAt(text.length), width: 1 })
  return fit(cells, left, width, background)
}

function fit(cells: Cell[], left: number, width: number, background: string): Run[] {
  const runs: [string, string, string][] = []
  let column = 0
  let used = 0
  const push = (ch: string, color: string, bg: string) => {
    const last = runs.at(-1)
    if (last && last[1] === color && last[2] === bg) last[0] += ch
    else runs.push([ch, color, bg])
  }
  for (const cell of cells) {
    const start = column
    column += cell.width
    if (start < left) continue
    if (used + cell.width > width) break
    push(cell.ch, cell.color, cell.bg)
    used += cell.width
  }
  if (used < width) push(' '.repeat(width - used), COLORS.text, background)
  return runs
}

function colorLookup(colors: readonly Run[] | undefined): (at: number) => string {
  if (!colors) return () => COLORS.text
  let index = 0
  let end = colors[0]?.[0].length ?? 0
  return (at) => {
    while (at >= end && index < colors.length - 1) end += colors[++index]![0].length
    return colors[index]?.[1] ?? COLORS.text
  }
}

/** Terminal cells a character takes: 0 for control characters, 2 for wide ones. */
export function cellWidth(code: number): number {
  if (code < 32 || (code >= 0x7f && code < 0xa0) || (code >= 0x200b && code <= 0x200f) || (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069) || code === 0xfeff) return 0
  const isWide =
    (code >= 0x1100 && code <= 0x115f) || (code >= 0x2e80 && code <= 0xa4cf) || (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) || (code >= 0xfe30 && code <= 0xfe6f) || (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0x1f300 && code <= 0x1faff) || (code >= 0x20000 && code <= 0x3fffd)
  return isWide ? 2 : 1
}

/** Names come from disk and Git: control characters must never reach the terminal. */
export function clean(text: string): string {
  return [...text].map((ch) => (cellWidth(ch.codePointAt(0)!) === 0 ? '·' : ch)).join('')
}

/** Cuts or pads plain text to an exact width. */
export function fitText(text: string, width: number): string {
  let used = 0
  let out = ''
  const safe = clean(text)
  for (const ch of safe) {
    const size = cellWidth(ch.codePointAt(0)!)
    if (used + size > width) return width > 0 ? `${out.slice(0, -1)}…`.padEnd(width) : ''
    out += ch
    used += size
  }
  return out + ' '.repeat(width - used)
}

/** Rows as the drawing thread takes them: text once, and per run its length, color, background and boldness. */
export type PackedFrame = { palette: string[]; rows: { t: string; r: number[] }[] }

export function packRows(rows: readonly (readonly Run[])[]): PackedFrame {
  const palette: string[] = []
  const indexOf = new Map<string, number>()
  const slot = (color: string) => {
    const known = indexOf.get(color)
    if (known !== undefined) return known
    indexOf.set(color, palette.length)
    return palette.push(color) - 1
  }
  return {
    palette,
    rows: rows.map((runs) => ({
      t: runs.map((run) => run[0]).join(''),
      r: runs.flatMap((run) => [run[0].length, slot(run[1]), slot(run[2] ?? COLORS.background), run[3] ? 1 : 0]),
    })),
  }
}
