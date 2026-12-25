/** A small text field: the commit message, a filter, a search. */
export class LineInput {
  text = ''
  cursor = 0
  private readonly isMultiLine: boolean

  constructor(isMultiLine = false) {
    this.isMultiLine = isMultiLine
  }

  set(text: string): void {
    this.text = text
    this.cursor = text.length
  }

  insert(text: string): void {
    const safe = this.isMultiLine ? text.replace(/\r\n?/g, '\n') : text.replace(/\s*[\r\n]+\s*/g, ' ')
    this.text = this.text.slice(0, this.cursor) + safe + this.text.slice(this.cursor)
    this.cursor += safe.length
  }

  /** Returns false for a key that means nothing in a text field. */
  feed(key: string): boolean {
    const { text, cursor } = this
    const lineStart = cursor === 0 ? 0 : text.lastIndexOf('\n', cursor - 1) + 1
    const lineEnd = text.indexOf('\n', cursor) < 0 ? text.length : text.indexOf('\n', cursor)
    switch (key) {
      case 'BS': this.removeBack(cursor - 1); return true
      case 'Del': this.text = text.slice(0, cursor) + text.slice(cursor + 1); return true
      case 'C-w': this.removeBack(text.slice(0, cursor).search(/\S*\s*$/)); return true
      case 'C-u': this.removeBack(lineStart); return true
      case 'Left': this.cursor = Math.max(0, cursor - 1); return true
      case 'Right': this.cursor = Math.min(text.length, cursor + 1); return true
      case 'Home': case 'C-a': this.cursor = lineStart; return true
      case 'End': case 'C-e': this.cursor = lineEnd; return true
      case 'Up': case 'Down': return this.isMultiLine && this.moveLine(key === 'Up' ? -1 : 1, lineStart, lineEnd)
    }
    if (key.length > 2 || key.startsWith('C-')) return false
    this.insert(key)
    return true
  }

  private removeBack(to: number): void {
    const start = Math.max(0, to)
    this.text = this.text.slice(0, start) + this.text.slice(this.cursor)
    this.cursor = start
  }

  private moveLine(direction: 1 | -1, lineStart: number, lineEnd: number): boolean {
    const column = this.cursor - lineStart
    if (direction === -1 && lineStart > 0) {
      const start = this.text.lastIndexOf('\n', lineStart - 2) + 1
      this.cursor = Math.min(start + column, lineStart - 1)
    }
    if (direction === 1 && lineEnd < this.text.length) {
      const end = this.text.indexOf('\n', lineEnd + 1)
      this.cursor = Math.min(lineEnd + 1 + column, end < 0 ? this.text.length : end)
    }
    return true
  }
}
