import { charClass, isBefore, ordered, type Pos } from './text.ts'

export type VimMode = 'normal' | 'insert' | 'visual' | 'vline' | 'vblock' | 'command' | 'search'

/** What the editor asks its host to do. The editor itself never touches files. */
export type VimRequest =
  | { type: 'write'; thenQuit: boolean; force: boolean }
  | { type: 'quit'; force: boolean }
  | { type: 'reload'; force: boolean }
  | { type: 'message'; text: string }

export type Selection = { kind: 'char' | 'line' | 'block'; start: Pos; end: Pos; text: string }

type Snapshot = { lines: string[]; row: number; col: number }
type Motion = { to: Pos; isLinewise?: boolean; isInclusive?: boolean; from?: Pos }
type Step<T> = T | 'incomplete' | 'invalid'
type Register = { text: string; kind: 'char' | 'line' | 'block' }
type Find = { op: 'f' | 'F' | 't' | 'T'; ch: string }

const MAX_UNDO = 500
const OPERATORS = 'dcy<>'
const PAIRS: Record<string, [string, string]> = {
  '(': ['(', ')'], ')': ['(', ')'], b: ['(', ')'],
  '[': ['[', ']'], ']': ['[', ']'],
  '{': ['{', '}'], '}': ['{', '}'], B: ['{', '}'],
  '<': ['<', '>'], '>': ['<', '>'],
}
const ARROWS: Record<string, string> = { Left: 'h', Right: 'l', Up: 'k', Down: 'j', Home: '0', End: '$' }

export class Vim {
  lines: string[]
  row = 0
  col = 0
  mode: VimMode = 'normal'
  anchor: Pos = { row: 0, col: 0 }
  cmdline = ''
  isReadOnly: boolean
  /** Rows on screen: the host sets it, and screen motions read it. */
  view = { top: 0, height: 20 }
  /** First line whose text changed since the host last cleared it. */
  dirtyFrom = Infinity
  query = ''
  private isWholeWord = false
  indentUnit = '  '
  register: Register = { text: '', kind: 'char' }

  private pending: string[] = []
  private wantCol = 0
  private undoStack: Snapshot[] = []
  private redoStack: Snapshot[] = []
  private lastFind: Find | undefined
  private isSearchBackward = false
  private changeKeys: string[] = []
  private recording: string[] | undefined
  private isReplaying = false

  constructor(lines: string[], isReadOnly = false) {
    this.lines = lines.length > 0 ? lines : ['']
    this.isReadOnly = isReadOnly
    if (this.lines.some((line) => line.startsWith('\t'))) this.indentUnit = '\t'
  }

  get isTyping(): boolean {
    return this.mode === 'insert' || this.mode === 'command' || this.mode === 'search'
  }

  get isVisual(): boolean {
    return this.mode === 'visual' || this.mode === 'vline' || this.mode === 'vblock'
  }

  get pendingKeys(): string {
    return this.pending.join('')
  }

  replaceAll(lines: string[]): void {
    this.lines = lines.length > 0 ? lines : ['']
    this.undoStack = []
    this.redoStack = []
    this.dirtyFrom = 0
    this.moveTo({ row: this.row, col: this.col })
  }

  /** Starts a search from outside at one of its matches; `n` and `N` go on from there. */
  showMatch(query: string, at: Pos): void {
    this.leaveVisual()
    this.query = query
    this.isWholeWord = false
    this.isSearchBackward = false
    this.moveTo(at)
  }

  moveTo(pos: Pos): void {
    this.row = Math.max(0, Math.min(pos.row, this.lines.length - 1))
    this.col = Math.max(0, Math.min(pos.col, this.maxCol()))
    this.wantCol = this.col
  }

  selection(): Selection | undefined {
    if (!this.isVisual) return undefined
    const [start, end] = ordered(this.anchor, { row: this.row, col: this.col })
    if (this.mode === 'vline') {
      return { kind: 'line', start, end, text: this.lines.slice(start.row, end.row + 1).join('\n') }
    }
    if (this.mode === 'vblock') {
      const left = Math.min(this.anchor.col, this.col)
      const right = Math.max(this.anchor.col, this.col)
      const text = this.lines.slice(start.row, end.row + 1).map((l) => l.slice(left, right + 1)).join('\n')
      return { kind: 'block', start: { row: start.row, col: left }, end: { row: end.row, col: right }, text }
    }
    return { kind: 'char', start, end, text: this.textBetween(start, { row: end.row, col: end.col + 1 }) }
  }

  leaveVisual(): void {
    if (this.isVisual) this.mode = 'normal'
  }

  /** Inserts pasted text as it is, without auto-indent. */
  paste(text: string): void {
    if (this.mode === 'command' || this.mode === 'search') {
      this.cmdline += text.replace(/\n/g, ' ')
      return
    }
    if (this.mode !== 'insert') return
    this.recording?.push(...[...text].map((ch) => (ch === '\n' ? 'Enter' : ch)))
    this.replaceRange(this.pos(), this.pos(), text)
  }

  feed(key: string): VimRequest | undefined {
    if (this.mode === 'insert') return this.feedInsert(key)
    if (this.mode === 'command' || this.mode === 'search') return this.feedCmdline(key)
    if (key === 'Esc') {
      this.pending = []
      this.leaveVisual()
      return undefined
    }
    this.pending.push(ARROWS[key] ?? key)
    const outcome = this.runPending([...this.pending])
    if (outcome === 'incomplete') return undefined
    this.pending = []
    return typeof outcome === 'object' ? outcome : undefined
  }

  // ---- parsing ----

  private runPending(keys: string[]): Step<VimRequest | 'done'> {
    let i = 0
    let digits = ''
    while (i < keys.length && /^[0-9]$/.test(keys[i]!) && !(digits === '' && keys[i] === '0')) digits += keys[i++]
    if (i >= keys.length) return 'incomplete'
    const hasCount = digits !== ''
    const count = hasCount ? Math.min(Number(digits), 99999) : 1
    const rest = keys.slice(i)

    if (this.isVisual) {
      const visual = this.runVisual(rest, count)
      if (visual !== 'invalid') return visual
    } else {
      const command = this.runCommand(rest, count, keys)
      if (command !== 'invalid') return command
    }
    const motion = this.motion(rest, count, hasCount)
    if (motion === 'incomplete' || motion === 'invalid') return motion
    this.applyMotion(motion, rest[0]!)
    return 'done'
  }

  private runCommand(keys: string[], count: number, all: string[]): Step<VimRequest | 'done'> {
    const [key, second] = keys
    if (key === undefined) return 'incomplete'
    if (OPERATORS.includes(key)) return this.runOperator(keys, count, all)
    switch (key) {
      case 'v': return this.startVisual('visual')
      case 'V': return this.startVisual('vline')
      case 'C-v': return this.startVisual('vblock')
      case ':': return this.openCmdline('command')
      case '/': case '?':
        this.isSearchBackward = key === '?'
        return this.openCmdline('search')
      case 'z':
        if (second === undefined) return 'incomplete'
        if (second === 'z') this.view.top = Math.max(0, this.row - Math.floor(this.view.height / 2))
        if (second === 't') this.view.top = this.row
        if (second === 'b') this.view.top = Math.max(0, this.row - this.view.height + 1)
        return 'done'
      case 'Y':
        this.yankLines(this.row, this.row + count - 1)
        return 'done'
      case 'u': return this.travel(this.undoStack, this.redoStack, count)
      case 'C-r': return this.travel(this.redoStack, this.undoStack, count)
      case '.': return this.repeat(count)
    }
    return this.runChange(keys, count, all)
  }

  private runChange(keys: string[], count: number, all: string[]): Step<VimRequest | 'done'> {
    const [key, second] = keys
    if (!'iIaAoOxXrsSCDpPJ~'.includes(key!) || key!.length !== 1) return 'invalid'
    if (key === 'r' && second === undefined) return 'incomplete'
    if (this.isReadOnly) return READ_ONLY
    const line = this.lines[this.row]!
    this.checkpoint()
    this.changeKeys = all
    switch (key) {
      case 'i': return this.enterInsert(this.col)
      case 'I': return this.enterInsert(firstNonBlank(line))
      case 'a': return this.enterInsert(Math.min(line.length, this.col + 1))
      case 'A': return this.enterInsert(line.length)
      case 'o': case 'O': {
        const at = key === 'o' ? this.row + 1 : this.row
        const indent = line.slice(0, firstNonBlank(line))
        this.spliceLines(at, 0, [indent])
        this.row = at
        return this.enterInsert(indent.length)
      }
      case 'x': this.cut(this.pos(), { row: this.row, col: Math.min(line.length, this.col + count) }); break
      case 'X': this.cut({ row: this.row, col: Math.max(0, this.col - count) }, this.pos()); break
      case 's':
        this.cut(this.pos(), { row: this.row, col: Math.min(line.length, this.col + count) })
        return this.enterInsert(this.col)
      case 'S': return this.changeLines(this.row, this.row + count - 1)
      case 'C':
        this.cut(this.pos(), { row: this.row, col: line.length })
        return this.enterInsert(this.lines[this.row]!.length)
      case 'D': this.cut(this.pos(), { row: this.row, col: line.length }); break
      case 'r': {
        if (second!.length !== 1 || this.col + count > line.length) break
        this.replaceRange(this.pos(), { row: this.row, col: this.col + count }, second!.repeat(count))
        this.col -= 1
        break
      }
      case 'p': case 'P': this.put(key === 'p', count); break
      case 'J': this.joinLines(this.row, this.row + Math.max(1, count - 1)); break
      case '~': {
        const end = Math.min(line.length, this.col + count)
        this.replaceRange(this.pos(), { row: this.row, col: end }, swapCase(line.slice(this.col, end)))
        break
      }
    }
    this.clampCol()
    return 'done'
  }

  private runOperator(keys: string[], count: number, all: string[]): Step<VimRequest | 'done'> {
    const op = keys[0]!
    let i = 1
    let digits = ''
    while (i < keys.length && /^[0-9]$/.test(keys[i]!) && !(digits === '' && keys[i] === '0')) digits += keys[i++]
    const rest = keys.slice(i)
    if (rest.length === 0) return 'incomplete'
    const total = count * (digits === '' ? 1 : Number(digits))
    const hasCount = total !== 1 || digits !== ''

    let target: Step<Motion>
    if (rest[0] === op) {
      const last = Math.min(this.lines.length - 1, this.row + total - 1)
      target = { from: { row: this.row, col: 0 }, to: { row: last, col: 0 }, isLinewise: true }
    } else if (rest[0] === 'i' || rest[0] === 'a') {
      target = rest[1] === undefined ? 'incomplete' : this.textObject(rest[0], rest[1])
    } else if (op === 'c' && (rest[0] === 'w' || rest[0] === 'W') && charClass(this.lines[this.row]![this.col]) !== 'space') {
      // Vim treats cw as ce, so the space after the word survives
      const isBig = rest[0] === 'W'
      const line = this.lines[this.row]!
      const cls = charClass(line[this.col], isBig)
      let col = this.col
      while (col + 1 < line.length && charClass(line[col + 1], isBig) === cls) col++
      target = { to: repeat({ row: this.row, col }, total - 1, (p) => this.wordEnd(p, isBig)), isInclusive: true }
    } else {
      target = this.motion(rest, total, hasCount)
      if (typeof target === 'object' && (rest[0] === 'w' || rest[0] === 'W')) target = this.stopAtLineEnd(target)
    }
    if (target === 'incomplete' || target === 'invalid') return target
    if (op !== 'y' && this.isReadOnly) return READ_ONLY
    if (op !== 'y') {
      this.checkpoint()
      this.changeKeys = all
    }
    let [start, end] = ordered(target.from ?? this.pos(), target.to)
    if (!target.isLinewise && !target.isInclusive && !target.from && end.col === 0 && end.row > start.row) {
      // Vim's exclusive-motion rule: stop at the previous line's end, or take whole lines
      end = { row: end.row - 1, col: this.lines[end.row - 1]!.length }
      if (start.col <= firstNonBlank(this.lines[start.row]!) && rest[0] !== 'w' && rest[0] !== 'W') {
        return this.applyOperator(op, start, end, true)
      }
    }
    return this.applyOperator(op, start, target.isInclusive ? { row: end.row, col: end.col + 1 } : end, !!target.isLinewise)
  }

  private runVisual(keys: string[], count: number): Step<VimRequest | 'done'> {
    const [key, second] = keys
    if (key === undefined) return 'incomplete'
    const switchTo = ({ v: 'visual', V: 'vline', 'C-v': 'vblock' } as const)[key as 'v']
    if (switchTo) {
      this.mode = this.mode === switchTo ? 'normal' : switchTo
      return 'done'
    }
    if (key === ':') return this.openCmdline('command')
    if (key === 'o') {
      const cursor = this.pos()
      this.moveTo(this.anchor)
      this.anchor = cursor
      return 'done'
    }
    if (key === 'i' || key === 'a') {
      if (second === undefined) return 'incomplete'
      const object = this.textObject(key, second)
      if (typeof object !== 'object') return object
      if (object.isLinewise) this.mode = 'vline'
      this.anchor = object.from ?? this.pos()
      const isEmptyObject = !object.isInclusive && !object.isLinewise && object.to.col === 0
      this.moveTo(object.isInclusive || object.isLinewise || isEmptyObject ? object.to : { row: object.to.row, col: object.to.col - 1 })
      return 'done'
    }
    if (!'dxycs<>J~uUpDXYSC'.includes(key) || key.length !== 1) return 'invalid'
    const selected = this.selection()!
    if (key !== 'y' && key !== 'Y' && this.isReadOnly) return READ_ONLY
    if (key !== 'y' && key !== 'Y') {
      this.checkpoint()
      this.changeKeys = []
    }
    return this.applyVisual(key, selected, count)
  }

  private applyVisual(key: string, selected: Selection, count: number): 'done' {
    const { start, end } = selected
    const isLinewise = selected.kind === 'line' || 'DXYSC'.includes(key)
    this.mode = 'normal'
    if (selected.kind === 'block' && 'dxycs'.includes(key)) {
      this.register = { text: selected.text, kind: 'block' }
      if (key !== 'y') {
        for (let row = start.row; row <= end.row; row++) {
          const line = this.lines[row]!
          this.setLine(row, line.slice(0, start.col) + line.slice(end.col + 1))
        }
      }
      this.moveTo(start)
      return key === 'c' || key === 's' ? this.enterInsert(start.col) : 'done'
    }
    // Past the last character, or on an empty line, the selection takes the line break too
    const takesBreak = end.col >= this.lines[end.row]!.length || (this.wantCol === Infinity && end.row === this.row)
    const canTakeBreak = takesBreak && end.row < this.lines.length - 1 && 'dxcs'.includes(key)
    const past = canTakeBreak ? { row: end.row + 1, col: 0 } : { row: end.row, col: end.col + 1 }
    switch (key) {
      case 'd': case 'x': case 'D': case 'X': return this.applyOperator('d', start, isLinewise ? end : past, isLinewise)
      case 'y': case 'Y': return this.applyOperator('y', start, past, isLinewise)
      case 'c': case 's': case 'S': case 'C': return this.applyOperator('c', start, isLinewise ? end : past, isLinewise)
      case '<': case '>':
        for (let n = 0; n < count; n++) this.applyOperator(key, start, past, true)
        return 'done'
      case 'J': this.joinLines(start.row, Math.max(start.row + 1, end.row)); return 'done'
      case 'p': {
        const held = this.register
        if (isLinewise) {
          const block = held.text.split('\n')
          this.yankLines(start.row, end.row)
          this.spliceLines(start.row, end.row - start.row + 1, block)
          const last = start.row + block.length - 1
          const isOneLine = held.kind !== 'line' && block.length === 1
          this.moveTo({ row: start.row, col: isOneLine ? this.lines[last]!.length - 1 : held.kind === 'line' ? firstNonBlank(block[0]!) : 0 })
          return 'done'
        }
        this.applyOperator('d', start, past, false)
        const removed = this.register
        this.register = held
        const isAtEnd = this.col < start.col
        this.put(isAtEnd, 1)
        this.register = removed
        return 'done'
      }
      default: {
        const change = key === 'u' ? (s: string) => s.toLowerCase() : key === 'U' ? (s: string) => s.toUpperCase() : swapCase
        const from = isLinewise ? { row: start.row, col: 0 } : start
        const to = isLinewise ? { row: end.row, col: this.lines[end.row]!.length } : past
        this.replaceRange(from, to, change(this.textBetween(from, to)))
        this.moveTo(start)
        return 'done'
      }
    }
  }

  private applyOperator(op: string, start: Pos, end: Pos, isLinewise: boolean): 'done' {
    if (op === '>' || op === '<') {
      for (let row = start.row; row <= end.row; row++) {
        const line = this.lines[row]!
        if (op === '>') this.setLine(row, line === '' ? line : this.indentUnit + line)
        else this.setLine(row, line.replace(this.indentUnit === '\t' ? /^(\t| {1,4})/ : /^(\t| {1,2})/, ''))
      }
      this.moveTo({ row: start.row, col: firstNonBlank(this.lines[start.row]!) })
      return 'done'
    }
    if (isLinewise) {
      if (op === 'c') return this.changeLines(start.row, end.row)
      this.yankLines(start.row, end.row)
      if (op === 'd') {
        this.spliceLines(start.row, end.row - start.row + 1, [])
        const row = Math.min(start.row, this.lines.length - 1)
        this.moveTo({ row, col: firstNonBlank(this.lines[row]!) })
      } else if (start.row !== this.row) this.moveTo({ row: start.row, col: this.col })
      return 'done'
    }
    if (op === 'y') {
      this.register = { text: this.textBetween(start, end), kind: 'char' }
      this.moveTo(start)
      return 'done'
    }
    this.cut(start, end)
    if (op === 'c') return this.enterInsert(this.col)
    this.clampCol()
    return 'done'
  }

  // ---- motions ----

  private applyMotion(motion: Motion, key: string): void {
    const isVertical = key === 'j' || key === 'k' || key.startsWith('C-') || key.startsWith('Pg')
    this.row = Math.max(0, Math.min(motion.to.row, this.lines.length - 1))
    if (isVertical) {
      this.col = Math.max(0, Math.min(this.wantCol, this.maxCol()))
      return
    }
    this.col = Math.max(0, Math.min(motion.to.col, this.maxCol()))
    this.wantCol = key === '$' ? Infinity : this.col
  }

  private motion(keys: string[], count: number, hasCount: boolean): Step<Motion> {
    const [key, second] = keys
    const { row, col } = this
    const line = this.lines[row]!
    const last = this.lines.length - 1
    const page = Math.max(1, this.view.height - 2)
    const toRow = (target: number): Motion => {
      const r = Math.max(0, Math.min(last, target))
      return { to: { row: r, col: firstNonBlank(this.lines[r]!) }, isLinewise: true }
    }
    const vertical = (delta: number): Motion => ({ to: { row: Math.max(0, Math.min(last, row + delta)), col }, isLinewise: true })
    switch (key) {
      case undefined: return 'incomplete'
      case 'h': case 'BS': return { to: { row, col: Math.max(0, col - count) } }
      case 'l': return { to: { row, col: Math.min(line.length, col + count) } }
      case 'j': return vertical(count)
      case 'k': return vertical(-count)
      case 'Enter': return toRow(row + count)
      case '0': return { to: { row, col: 0 } }
      case '^': return { to: { row, col: firstNonBlank(line) } }
      case '$': {
        const r = Math.min(last, row + count - 1)
        return { to: { row: r, col: Math.max(0, this.lines[r]!.length - 1) }, isInclusive: true }
      }
      case 'G': return toRow(hasCount ? count - 1 : last)
      case 'g': return second === undefined ? 'incomplete' : second === 'g' ? toRow(hasCount ? count - 1 : 0) : 'invalid'
      case 'w': case 'W': return { to: repeat(this.pos(), count, (p) => this.nextWord(p, key === 'W')) }
      case 'b': case 'B': return { to: repeat(this.pos(), count, (p) => this.previousWord(p, key === 'B')) }
      case 'e': case 'E': return { to: repeat(this.pos(), count, (p) => this.wordEnd(p, key === 'E')), isInclusive: true }
      case '}': return { to: { row: this.paragraph(1, count), col: 0 } }
      case '{': return { to: { row: this.paragraph(-1, count), col: 0 } }
      case '%': return this.matchingBracket()
      case 'f': case 'F': case 't': case 'T':
        if (second === undefined) return 'incomplete'
        this.lastFind = { op: key, ch: second }
        return this.find(this.lastFind, count, false)
      case ';': return this.lastFind ? this.find(this.lastFind, count, true) : 'invalid'
      case ',': return this.lastFind ? this.find({ ...this.lastFind, op: flipCase(this.lastFind.op) }, count, true) : 'invalid'
      case 'H': return toRow(this.view.top + count - 1)
      case 'M': return toRow(this.view.top + Math.floor(Math.min(this.view.height, last - this.view.top + 1) / 2))
      case 'L': return toRow(Math.min(last, this.view.top + this.view.height - 1) - count + 1)
      case 'C-f': case 'PgDn': return this.scrollBy(page * count, vertical)
      case 'C-b': case 'PgUp': return this.scrollBy(-page * count, vertical)
      case 'C-e': return this.scrollBy(count, vertical)
      case 'C-y': return this.scrollBy(-count, vertical)
      case 'HalfDown': return this.scrollBy(Math.floor(page / 2), vertical)
      case 'HalfUp': case 'C-u': return this.scrollBy(-Math.floor(page / 2), vertical)
      case 'n': case 'N': return this.searchFrom(count, (key === 'N') !== this.isSearchBackward)
      case '*': {
        const word = wordAt(line, col)
        if (word === '') return 'invalid'
        this.query = word
        this.isWholeWord = charClass(word[0]) === 'word'
        this.isSearchBackward = false
        return this.searchFrom(count, false)
      }
      default: return 'invalid'
    }
  }

  private scrollBy(delta: number, vertical: (delta: number) => Motion): Motion {
    this.view.top = Math.max(0, Math.min(this.view.top + delta, Math.max(0, this.lines.length - this.view.height)))
    return vertical(delta)
  }

  private nextWord(p: Pos, isBig: boolean): Pos {
    let { row, col } = p
    const start = charClass(this.lines[row]![col], isBig)
    if (start !== 'space') while (col < this.lines[row]!.length && charClass(this.lines[row]![col], isBig) === start) col++
    for (;;) {
      const line = this.lines[row]!
      while (col < line.length && charClass(line[col]) === 'space') col++
      if (col < line.length) return { row, col }
      if (row === this.lines.length - 1) return { row, col: line.length }
      row++
      col = 0
      if (this.lines[row] === '') return { row, col }
    }
  }

  private previousWord(p: Pos, isBig: boolean): Pos {
    let { row, col } = p
    col--
    for (;;) {
      const line = this.lines[row]!
      while (col >= 0 && charClass(line[col]) === 'space') col--
      if (col >= 0) break
      if (row === 0) return { row: 0, col: 0 }
      row--
      if (this.lines[row] === '') return { row, col: 0 }
      col = this.lines[row]!.length - 1
    }
    const line = this.lines[row]!
    const cls = charClass(line[col], isBig)
    while (col > 0 && charClass(line[col - 1], isBig) === cls) col--
    return { row, col }
  }

  private wordEnd(p: Pos, isBig: boolean): Pos {
    let { row, col } = p
    col++
    for (;;) {
      const line = this.lines[row]!
      while (col < line.length && charClass(line[col]) === 'space') col++
      if (col < line.length) break
      if (row === this.lines.length - 1) return { row, col: Math.max(0, line.length - 1) }
      row++
      col = 0
    }
    const line = this.lines[row]!
    const cls = charClass(line[col], isBig)
    while (col + 1 < line.length && charClass(line[col + 1], isBig) === cls) col++
    return { row, col }
  }

  private paragraph(direction: 1 | -1, count: number): number {
    let row = this.row
    for (let n = 0; n < count; n++) {
      while (this.lines[row + direction] !== undefined && this.lines[row] === '') row += direction
      while (this.lines[row + direction] !== undefined && this.lines[row] !== '') row += direction
    }
    return row
  }

  private find(find: Find, count: number, isRepeat: boolean): Step<Motion> {
    const line = this.lines[this.row]!
    const isForward = find.op === 'f' || find.op === 't'
    const isTill = find.op === 't' || find.op === 'T'
    // Repeating a till-search must first step over the character it stopped beside
    let at = this.col + (isRepeat && isTill ? (isForward ? 1 : -1) : 0)
    for (let n = 0; n < count; n++) {
      at = isForward ? line.indexOf(find.ch, at + 1) : at <= 0 ? -1 : line.lastIndexOf(find.ch, at - 1)
      if (at < 0) return 'invalid'
    }
    return { to: { row: this.row, col: isTill ? at + (isForward ? -1 : 1) : at }, isInclusive: isForward }
  }

  private matchingBracket(): Step<Motion> {
    const line = this.lines[this.row]!
    let col = this.col
    while (col < line.length && !'()[]{}'.includes(line[col]!)) col++
    const ch = line[col]
    if (ch === undefined) return 'invalid'
    const isOpen = '([{'.includes(ch)
    const other = { '(': ')', '[': ']', '{': '}', ')': '(', ']': '[', '}': '{' }[ch as '(']
    const to = this.scanPair({ row: this.row, col }, ch, other, isOpen ? 1 : -1)
    return to ? { to, isInclusive: true } : 'invalid'
  }

  /** Walks from a bracket to its partner, counting nested pairs. */
  private scanPair(from: Pos, same: string, other: string, direction: 1 | -1): Pos | undefined {
    let depth = 0
    let { row, col } = from
    for (;;) {
      const ch = this.lines[row]![col]
      if (ch === same) depth++
      else if (ch === other && --depth === 0) return { row, col }
      col += direction
      while (col < 0 || col >= this.lines[row]!.length) {
        row += direction
        if (row < 0 || row >= this.lines.length) return undefined
        col = direction === 1 ? 0 : this.lines[row]!.length - 1
        if (this.lines[row] !== '') break
      }
    }
  }

  private textObject(kind: 'i' | 'a', what: string): Step<Motion> {
    const line = this.lines[this.row]!
    if (what === 'w' || what === 'W') {
      const isBig = what === 'W'
      const cls = charClass(line[this.col], isBig)
      let start = this.col
      let end = this.col
      while (start > 0 && charClass(line[start - 1], isBig) === cls) start--
      while (end + 1 < line.length && charClass(line[end + 1], isBig) === cls) end++
      if (kind === 'a' && cls === 'space') {
        const next = charClass(line[end + 1], isBig)
        while (end + 1 < line.length && charClass(line[end + 1], isBig) === next) end++
      } else if (kind === 'a') {
        const before = end
        while (end + 1 < line.length && charClass(line[end + 1]) === 'space') end++
        if (end === before) while (start > 0 && charClass(line[start - 1]) === 'space') start--
      }
      return { from: { row: this.row, col: start }, to: { row: this.row, col: end }, isInclusive: true }
    }
    if (what === 'p') {
      let start = this.row
      let end = this.row
      const isBlank = line === ''
      while (start > 0 && (this.lines[start - 1] === '') === isBlank) start--
      while (end + 1 < this.lines.length && (this.lines[end + 1] === '') === isBlank) end++
      if (kind === 'a') while (end + 1 < this.lines.length && (this.lines[end + 1] === '') !== isBlank) end++
      return { from: { row: start, col: 0 }, to: { row: end, col: 0 }, isLinewise: true }
    }
    if (what === '"' || what === "'" || what === '`') return this.quoteObject(kind, what, line)
    const pair = PAIRS[what]
    if (!pair) return 'invalid'
    const isOnClose = line[this.col] === pair[1]
    const open = isOnClose
      ? this.scanPair(this.pos(), pair[1], pair[0], -1)
      : line[this.col] === pair[0] ? this.pos() : this.enclosingOpen(pair) ?? this.nextOpen(pair[0])
    const close = open && this.scanPair(open, pair[0], pair[1], 1)
    if (!open || !close) return 'invalid'
    if (kind === 'a') return { from: open, to: close, isInclusive: true }
    const isOpenLast = open.col === this.lines[open.row]!.length - 1
    const isCloseFirst = this.lines[close.row]!.slice(0, close.col).trim() === ''
    if (isOpenLast && isCloseFirst && close.row > open.row + 1) {
      return { from: { row: open.row + 1, col: 0 }, to: { row: close.row - 1, col: 0 }, isLinewise: true }
    }
    return { from: { row: open.row, col: open.col + 1 }, to: close }
  }

  private enclosingOpen([open, close]: [string, string]): Pos | undefined {
    let depth = 0
    for (let row = this.row; row >= 0; row--) {
      const line = this.lines[row]!
      for (let col = row === this.row ? this.col - 1 : line.length - 1; col >= 0; col--) {
        if (line[col] === close) depth++
        else if (line[col] === open && depth-- === 0) return { row, col }
      }
    }
    return undefined
  }

  private nextOpen(open: string): Pos | undefined {
    for (let row = this.row; row < this.lines.length; row++) {
      const col = this.lines[row]!.indexOf(open, row === this.row ? this.col : 0)
      if (col >= 0) return { row, col }
    }
    return undefined
  }

  private quoteObject(kind: 'i' | 'a', quote: string, line: string): Step<Motion> {
    const marks: number[] = []
    for (let c = 0; c < line.length; c++) {
      if (line[c] === '\\') c++
      else if (line[c] === quote) marks.push(c)
    }
    for (let i = 0; i + 1 < marks.length; i += 2) {
      const [open, close] = [marks[i]!, marks[i + 1]!]
      if (this.col > close) continue
      if (kind === 'a') return { from: { row: this.row, col: open }, to: { row: this.row, col: close }, isInclusive: true }
      return { from: { row: this.row, col: open + 1 }, to: { row: this.row, col: close } }
    }
    return 'invalid'
  }

  private stopAtLineEnd(motion: Motion): Motion {
    // dw on a line's last word stops at the line's end instead of joining lines
    if (motion.to.row === this.row) return motion
    const row = motion.to.row - 1
    return motion.to.col <= firstNonBlank(this.lines[motion.to.row]!) ? { ...motion, to: { row, col: this.lines[row]!.length } } : motion
  }

  // ---- search and command line ----

  private openCmdline(mode: 'command' | 'search'): 'done' {
    this.mode = mode
    this.cmdline = ''
    return 'done'
  }

  private feedCmdline(key: string): VimRequest | undefined {
    if (key === 'Esc' || (key === 'BS' && this.cmdline === '')) {
      this.mode = 'normal'
      return undefined
    }
    if (key === 'BS') this.cmdline = this.cmdline.slice(0, -1)
    else if (key === 'C-u') this.cmdline = ''
    else if (key.length === 1) this.cmdline += key
    if (key !== 'Enter') return undefined
    const isSearch = this.mode === 'search'
    this.mode = 'normal'
    return isSearch ? this.submitSearch() : this.runEx(this.cmdline.trim())
  }

  private submitSearch(): VimRequest | undefined {
    if (this.cmdline !== '') {
      this.query = this.cmdline
      this.isWholeWord = false
    }
    const found = this.searchFrom(1, this.isSearchBackward)
    if (typeof found !== 'object') return { type: 'message', text: `Not found: ${this.query}` }
    this.moveTo(found.to)
    return undefined
  }

  private searchFrom(count: number, isBackward: boolean): Step<Motion> {
    if (this.query === '') return 'invalid'
    // Smart case: an all-lowercase query ignores case
    const isExact = this.query !== this.query.toLowerCase()
    const needle = isExact ? this.query : this.query.toLowerCase()
    const matches = (row: number): number[] => {
      const line = isExact ? this.lines[row]! : this.lines[row]!.toLowerCase()
      const found: number[] = []
      for (let at = line.indexOf(needle); at >= 0; at = line.indexOf(needle, at + 1)) {
        const isBounded = charClass(line[at - 1]) !== 'word' && charClass(line[at + needle.length]) !== 'word'
        if (!this.isWholeWord || isBounded) found.push(at)
      }
      return found
    }
    let { row, col } = this
    for (let n = 0; n < count; n++) {
      let found = -1
      for (let step = 0; step <= this.lines.length; step++) {
        const r = mod(row + (isBackward ? -step : step), this.lines.length)
        const from = col
        const usable = matches(r).filter((at) => step > 0 || (isBackward ? at < from : at > from))
        found = (isBackward ? usable.at(-1) : usable[0]) ?? -1
        if (found >= 0) {
          row = r
          col = found
          break
        }
      }
      if (found < 0) return 'invalid'
    }
    return { to: { row, col } }
  }

  private runEx(command: string): VimRequest | undefined {
    if (/^\d+$/.test(command)) {
      const row = Number(command) - 1
      this.moveTo({ row, col: 0 })
      return undefined
    }
    switch (command) {
      case '': return undefined
      case 'w': case 'w!': return { type: 'write', thenQuit: false, force: command.endsWith('!') }
      case 'wq': case 'wq!': case 'x': return { type: 'write', thenQuit: true, force: command.endsWith('!') }
      case 'q': return { type: 'quit', force: false }
      case 'q!': return { type: 'quit', force: true }
      case 'e': case 'e!': return { type: 'reload', force: command.endsWith('!') }
      case 'noh': this.query = ''; return undefined
      case '$': this.moveTo({ row: this.lines.length - 1, col: 0 }); return undefined
    }
    return { type: 'message', text: `Unknown command: ${command}` }
  }

  // ---- insert mode ----

  private enterInsert(col: number): 'done' {
    this.mode = 'insert'
    this.col = col
    if (!this.isReplaying) this.recording = []
    return 'done'
  }

  private feedInsert(key: string): VimRequest | undefined {
    if (key !== 'Esc') this.recording?.push(key)
    const line = this.lines[this.row]!
    switch (key) {
      case 'Esc':
        this.mode = 'normal'
        this.col = Math.max(0, this.col - 1)
        this.wantCol = this.col
        if (this.recording) this.changeKeys = [...this.changeKeys, ...this.recording, 'Esc']
        this.recording = undefined
        return undefined
      case 'Enter': {
        const indent = line.slice(0, Math.min(this.col, firstNonBlank(line)))
        this.replaceRange(this.pos(), this.pos(), '\n' + indent)
        return undefined
      }
      case 'BS':
        if (this.col > 0) this.replaceRange({ row: this.row, col: this.col - 1 }, this.pos(), '')
        else if (this.row > 0) this.replaceRange({ row: this.row - 1, col: this.lines[this.row - 1]!.length }, this.pos(), '')
        return undefined
      case 'Del':
        if (this.col < line.length) this.replaceRange(this.pos(), { row: this.row, col: this.col + 1 }, '')
        else if (this.row < this.lines.length - 1) this.replaceRange(this.pos(), { row: this.row + 1, col: 0 }, '')
        return undefined
      case 'C-w': {
        const back = this.previousWord(this.pos(), false)
        this.replaceRange(back.row === this.row ? back : { row: this.row, col: 0 }, this.pos(), '')
        return undefined
      }
      case 'C-u': this.replaceRange({ row: this.row, col: 0 }, this.pos(), ''); return undefined
      case 'Tab': this.replaceRange(this.pos(), this.pos(), this.indentUnit); return undefined
      case 'Left': this.col = Math.max(0, this.col - 1); break
      case 'Right': this.col = Math.min(line.length, this.col + 1); break
      case 'Home': this.col = 0; break
      case 'End': this.col = line.length; break
      case 'Up': case 'Down':
        this.row = Math.max(0, Math.min(this.lines.length - 1, this.row + (key === 'Up' ? -1 : 1)))
        this.col = Math.min(this.wantCol, this.lines[this.row]!.length)
        return undefined
      default:
        if (key.length <= 2 && !key.startsWith('C-')) this.replaceRange(this.pos(), this.pos(), key)
    }
    this.wantCol = this.col
    return undefined
  }

  // ---- changes ----

  private pos(): Pos {
    return { row: this.row, col: this.col }
  }

  private maxCol(): number {
    const length = this.lines[this.row]!.length
    return this.mode === 'insert' ? length : Math.max(0, length - 1)
  }

  private clampCol(): void {
    this.col = Math.max(0, Math.min(this.col, this.maxCol()))
    this.wantCol = this.col
  }

  private startVisual(mode: 'visual' | 'vline' | 'vblock'): 'done' {
    this.mode = mode
    this.anchor = this.pos()
    this.wantCol = this.col
    return 'done'
  }

  private checkpoint(): void {
    this.undoStack.push({ lines: [...this.lines], row: this.row, col: this.col })
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift()
    this.redoStack = []
  }

  private travel(from: Snapshot[], to: Snapshot[], count: number): 'done' | VimRequest {
    for (let n = 0; n < count; n++) {
      const snapshot = from.pop()
      if (!snapshot) return n === 0 ? { type: 'message', text: 'Nothing more to undo or redo' } : 'done'
      to.push({ lines: [...this.lines], row: this.row, col: this.col })
      this.lines = snapshot.lines
      this.dirtyFrom = 0
      this.moveTo(snapshot)
    }
    return 'done'
  }

  private repeat(count: number): 'done' {
    const keys = this.changeKeys
    this.isReplaying = true
    try {
      for (let n = 0; n < count; n++) {
        this.pending = []
        for (const key of keys) this.feed(key)
      }
    } finally {
      this.isReplaying = false
      this.changeKeys = keys
    }
    return 'done'
  }

  private textBetween(start: Pos, end: Pos): string {
    if (start.row === end.row) return this.lines[start.row]!.slice(start.col, end.col)
    const middle = this.lines.slice(start.row + 1, end.row)
    return [this.lines[start.row]!.slice(start.col), ...middle, this.lines[end.row]!.slice(0, end.col)].join('\n')
  }

  private replaceRange(start: Pos, end: Pos, text: string): void {
    const inserted = (this.lines[start.row]!.slice(0, start.col) + text).split('\n')
    const tail = this.lines[end.row]!.slice(end.col)
    const row = start.row + inserted.length - 1
    const col = inserted.at(-1)!.length
    inserted[inserted.length - 1] += tail
    this.spliceLines(start.row, end.row - start.row + 1, inserted)
    this.row = row
    this.col = col
    this.wantCol = col
  }

  private spliceLines(at: number, removed: number, added: string[]): void {
    this.lines = [...this.lines.slice(0, at), ...added, ...this.lines.slice(at + removed)]
    if (this.lines.length === 0) this.lines = ['']
    this.dirtyFrom = Math.min(this.dirtyFrom, at)
  }

  private setLine(row: number, text: string): void {
    if (this.lines[row] !== text) this.spliceLines(row, 1, [text])
  }

  private cut(start: Pos, end: Pos): void {
    if (!isBefore(start, end)) return
    this.register = { text: this.textBetween(start, end), kind: 'char' }
    this.replaceRange(start, end, '')
  }

  private yankLines(first: number, last: number): void {
    this.register = { text: this.lines.slice(first, last + 1).join('\n'), kind: 'line' }
  }

  private changeLines(first: number, last: number): 'done' {
    const end = Math.min(last, this.lines.length - 1)
    this.yankLines(first, end)
    const indent = this.lines[first]!.slice(0, firstNonBlank(this.lines[first]!))
    this.spliceLines(first, end - first + 1, [indent])
    this.row = first
    return this.enterInsert(indent.length)
  }

  private joinLines(first: number, last: number): void {
    for (let n = first; n < last && first < this.lines.length - 1; n++) {
      const left = this.lines[first]!
      const right = this.lines[first + 1]!.trimStart()
      const glue = left === '' || /\s$/.test(left) || right === '' || right.startsWith(')') ? '' : ' '
      this.spliceLines(first, 2, [left + glue + right])
      this.row = first
      this.col = Math.max(0, left.length + glue.length - 1)
    }
    this.clampCol()
  }

  private put(isAfter: boolean, count: number): void {
    const { text, kind } = this.register
    if (text === '' && kind !== 'line') return
    if (kind === 'block') {
      const at = isAfter ? Math.min(this.lines[this.row]!.length, this.col + 1) : this.col
      const block = text.split('\n')
      const width = Math.max(...block.map((l) => l.length))
      block.forEach((piece, n) => {
        const row = this.row + n
        if (row === this.lines.length) this.spliceLines(row, 0, [''])
        const line = this.lines[row]!.padEnd(at)
        const isAtEnd = line.length === at
        const cell = Array.from({ length: count }, () => piece.padEnd(width)).join('')
        this.setLine(row, line.slice(0, at) + (isAtEnd ? cell.trimEnd() : cell) + line.slice(at))
      })
      this.moveTo({ row: this.row, col: at })
      return
    }
    if (kind === 'line') {
      const block = Array.from({ length: count }, () => text.split('\n')).flat()
      const at = isAfter ? this.row + 1 : this.row
      this.spliceLines(at, 0, block)
      this.moveTo({ row: at, col: firstNonBlank(block[0]!) })
      return
    }
    const col = isAfter ? Math.min(this.lines[this.row]!.length, this.col + 1) : this.col
    const start = { row: this.row, col }
    this.replaceRange(start, start, text.repeat(count))
    if (text.includes('\n')) this.moveTo(start)
    else this.col -= 1
  }
}

const READ_ONLY: VimRequest = { type: 'message', text: 'This view is read-only' }

function firstNonBlank(line: string): number {
  const at = line.search(/\S/)
  return at < 0 ? line.length : at
}

function repeat(start: Pos, count: number, step: (p: Pos) => Pos): Pos {
  let p = start
  for (let n = 0; n < count; n++) p = step(p)
  return p
}

function mod(n: number, size: number): number {
  return ((n % size) + size) % size
}

function flipCase(op: Find['op']): Find['op'] {
  return ({ f: 'F', F: 'f', t: 'T', T: 't' } as const)[op]
}

function swapCase(text: string): string {
  return [...text].map((ch) => (ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase())).join('')
}

function wordAt(line: string, col: number): string {
  let start = col
  while (start < line.length && charClass(line[start]) !== 'word') start++
  if (start === line.length) return /[^\p{L}\p{N}_\s]+/u.exec(line.slice(col))?.[0] ?? ''
  let end = start
  while (start > 0 && charClass(line[start - 1]) === 'word') start--
  while (end < line.length && charClass(line[end]) === 'word') end++
  return line.slice(start, end)
}
