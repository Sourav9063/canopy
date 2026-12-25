export type Pos = { row: number; col: number }

export type CharClass = 'space' | 'word' | 'punct'

export function charClass(ch: string | undefined, isBig = false): CharClass {
  if (ch === undefined || /\s/.test(ch)) return 'space'
  if (isBig) return 'word'
  return /[\p{L}\p{N}_]/u.test(ch) ? 'word' : 'punct'
}

export function isBefore(a: Pos, b: Pos): boolean {
  return a.row < b.row || (a.row === b.row && a.col < b.col)
}

export function ordered(a: Pos, b: Pos): [Pos, Pos] {
  return isBefore(b, a) ? [b, a] : [a, b]
}

/** How a file stores its lines, so that a save changes nothing the user did not type. */
export type FileFormat = { eol: '\n' | '\r\n'; hasFinalNewline: boolean }

export function parseText(text: string): { lines: string[]; format: FileFormat } {
  const parts = text.split('\n')
  const hasFinalNewline = parts.length > 1 && parts.at(-1) === ''
  if (hasFinalNewline) parts.pop()
  const terminated = hasFinalNewline ? parts : parts.slice(0, -1)
  // Mixed files keep their stray \r characters in the text rather than being rewritten
  const isCrlf = terminated.length > 0 && terminated.every((line) => line.endsWith('\r'))
  if (!isCrlf) return { lines: parts, format: { eol: '\n', hasFinalNewline } }
  return {
    lines: parts.map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line)),
    format: { eol: '\r\n', hasFinalNewline },
  }
}

export function formatText(lines: readonly string[], format: FileFormat): string {
  return lines.join(format.eol) + (format.hasFinalNewline ? format.eol : '')
}
