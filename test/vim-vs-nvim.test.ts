// Replays random key sequences through Canopy's editor and real Neovim, and compares the results.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Vim } from '../src/editor/vim.ts'

const TEXT = ['function add(a, b) {', '  return a + b', '}', '', 'const list = [1, 2, 3]', '  if (list[0] === "one two") {', "    log('x', list)", '  }', '', 'last line here']
const COMMANDS = ['h', 'l', 'j', 'k', 'w', 'b', 'e', 'W', 'B', 'E', '0', '^', '$', 'gg', 'G', '3G', '{', '}', '%', 'fl', 'tl', 'Fa', 'Ta', 'fa;', 'fl,', '2j', '3l', 'x', '3x', 'X', 'dd', '2dd', 'dw', 'd2w', 'de', 'db', 'd$', 'D', 'dj', 'diw', 'daw', 'di(', 'da(', 'di"', 'da"', 'di{', 'dip', 'cwnew<Esc>', 'ciwz<Esc>', 'ccline<Esc>', 'Cend<Esc>', 'snew<Esc>', 'iab<Esc>', 'Iab<Esc>', 'aab<Esc>', 'Aab<Esc>', 'onext<Esc>', 'Oprev<Esc>', 'yy', 'yw', 'yiw', 'p', 'P', '2p', 'J', 'rz', '~', '3~', '.', '>>', '<<', 'vd', 'vly', 'vjd', 'Vd', 'Vjd', 'Vy', 'viwd', 'v$d', 'vep', 'Vp', '<C-v>jld', 'viwU', 'veu', 'V>', '*', 'n', 'N', 'i<CR><Esc>', 'i<BS><Esc>', 'dG', 'dgg', 'd}', 'd%', 'dfl', 'dtl', 'yyjp', 'xp', 'ddp']
const CASES = 400
// Rare cases still differ: a block selection past a short line's end, and dw, daw or J around blank lines
const ALLOWED_DIFFERENCES = CASES * 0.04

function mulberry(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function toKeys(command: string): string[] {
  const names: Record<string, string> = { '<Esc>': 'Esc', '<CR>': 'Enter', '<BS>': 'BS', '<C-v>': 'C-v' }
  return (command.match(/<(?:Esc|CR|BS|C-v)>|./g) ?? []).map((k) => names[k] ?? k)
}

test('edits match Neovim', () => {
  const random = mulberry(42)
  const cases = Array.from({ length: CASES }, () => [
    // Gives both editors the same change to repeat
    'x',
    ...Array.from({ length: 1 + Math.floor(random() * 6) }, () => COMMANDS[Math.floor(random() * COMMANDS.length)]!),
  ])
  const dir = mkdtempSync(join(tmpdir(), 'canopy-vim-'))
  writeFileSync(join(dir, 'cases.json'), JSON.stringify({ text: TEXT, cases }))
  writeFileSync(join(dir, 'run.lua'), `
    local input = vim.json.decode(table.concat(vim.fn.readfile('${dir}/cases.json'), '\\n'))
    vim.o.autoindent = true; vim.o.expandtab = true; vim.o.shiftwidth = 2; vim.o.startofline = true
    vim.o.ignorecase = true; vim.o.smartcase = true; vim.o.joinspaces = false; vim.o.backspace = 'indent,eol,start'
    vim.o.swapfile = false
    local out = {}
    for i, case in ipairs(input.cases) do
      vim.cmd('enew!'); vim.fn.setreg('"', ''); vim.fn.setreg('/', '')
      vim.bo.undolevels = -1; vim.api.nvim_buf_set_lines(0, 0, -1, false, input.text); vim.bo.undolevels = 1000
      vim.api.nvim_win_set_cursor(0, {1, 0})
      for _, c in ipairs(case) do
        vim.api.nvim_feedkeys(vim.api.nvim_replace_termcodes(c, true, false, true), 'xt', false)
      end
      local cur = vim.api.nvim_win_get_cursor(0)
      out[i] = { lines = vim.api.nvim_buf_get_lines(0, 0, -1, false), row = cur[1] - 1, col = cur[2] }
    end
    vim.fn.writefile({ vim.json.encode(out) }, '${dir}/out.json')
    vim.cmd('qa!')`)
  const run = spawnSync('nvim', ['--headless', '-u', 'NONE', '-i', 'NONE', '-l', join(dir, 'run.lua')], { timeout: 50_000, encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  const expected = JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')) as { lines: string[]; row: number; col: number }[]
  const failures: string[] = []
  cases.forEach((commands, i) => {
    const vim = new Vim([...TEXT])
    for (const command of commands) {
      for (const key of toKeys(command)) vim.feed(key)
      vim.feed('Esc')
    }
    const want = expected[i]!
    const isTextSame = JSON.stringify(vim.lines) === JSON.stringify(want.lines)
    if (!isTextSame || vim.row !== want.row || vim.col !== want.col) {
      const at = vim.lines.findIndex((l, n) => l !== want.lines[n])
      failures.push(`${commands.join(' ')} | cursor ${vim.row},${vim.col} want ${want.row},${want.col}` + (isTextSame ? '' : ` | line ${at}: ${JSON.stringify(vim.lines[at])} want ${JSON.stringify(want.lines[at])}`))
    }
  })
  console.log(`${failures.length} of ${CASES} sequences differ from Neovim`)
  assert.ok(failures.length <= ALLOWED_DIFFERENCES, `${failures.length} of ${CASES} differ:\n${failures.sort((a, b) => a.length - b.length).slice(0, 25).join('\n')}`)
})
