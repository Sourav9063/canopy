import { cellWidth, COLORS, fitText, type Run } from './paint.ts'

export function widthOf(text: string): number {
  return [...text].reduce((sum, ch) => sum + cellWidth(ch.codePointAt(0)!), 0)
}

/** Cuts a run list to a width, or pads it, so every row covers what was drawn before. */
export function fitRuns(runs: readonly Run[], width: number, background: string): Run[] {
  const out: Run[] = []
  let left = width
  for (const [text, color, bg] of runs) {
    if (left <= 0) break
    const size = widthOf(text)
    out.push([size <= left ? text : fitText(text, left), color, bg ?? background])
    left -= Math.min(size, left)
  }
  if (left > 0) out.push([' '.repeat(left), COLORS.text, background])
  return out
}

/** One row with text at both ends; the left end gives way when they do not fit. */
export function twoEnds(left: readonly Run[], right: readonly Run[], width: number, background: string): Run[] {
  const rightWidth = Math.min(width, right.reduce((sum, run) => sum + widthOf(run[0]), 0))
  return [...fitRuns(left, width - rightWidth, background), ...fitRuns(right, rightWidth, background)]
}
