import assert from 'node:assert/strict'
import test from 'node:test'
import { formatText, parseText } from '../src/editor/text.ts'
import { applyPick, diffLines, pickHunk, revertPick } from '../src/scm/diff.ts'
import { parseStatus } from '../src/scm/status.ts'
import { rankPaths } from '../src/tree/fuzzy.ts'
import { cellWidth, clean, paintLine } from '../src/ui/paint.ts'

test('a file is written back byte for byte', () => {
  for (const text of ['', 'a', 'a\n', 'a\nb', 'a\r\nb\r\n', 'a\r\nb', 'a\r\nb\n', '\n', '\n\n', '\r\n']) {
    const { lines, format } = parseText(text)
    assert.equal(formatText(lines, format), text)
  }
})

test('status covers renames, spaces, untracked files and conflicts', () => {
  const sha = 'a'.repeat(40)
  const status = parseStatus(
    [`# branch.oid ${sha}`, '# branch.head main', '# branch.upstream origin/main', '# branch.ab +2 -1',
      `1 MM N... 100644 100644 100644 ${sha} ${sha} src/a b.ts`,
      `2 R. N... 100644 100644 100644 ${sha} ${sha} R100 new name.ts`, 'old name.ts',
      `u UU N... 100644 100644 100644 100644 ${sha} ${sha} ${sha} both.ts`, '? line\nbreak.txt', ''].join('\0'),
  )
  assert.deepEqual([status.branch, status.upstream, status.ahead, status.behind], ['main', 'origin/main', 2, 1])
  assert.deepEqual(status.changes, [
    { section: 'staged', path: 'src/a b.ts', letter: 'M' },
    { section: 'changes', path: 'src/a b.ts', letter: 'M' },
    { section: 'staged', path: 'new name.ts', letter: 'R', origPath: 'old name.ts' },
    { section: 'conflicts', path: 'both.ts', letter: '!' },
    { section: 'changes', path: 'line\nbreak.txt', letter: 'U' },
  ])
})

test('taking every hunk gives the new text and undoing every hunk gives the old', () => {
  const before = ['a', 'b', 'c', 'd', 'e', 'f']
  const after = ['a', 'B', 'B2', 'd', 'f', 'g']
  const { hunks } = diffLines(before, after)
  const all = { old: new Set(hunks.flatMap((h) => [...pickHunk(h).old])), new: new Set(hunks.flatMap((h) => [...pickHunk(h).new])) }
  assert.deepEqual(applyPick(before, after, hunks, all), after)
  assert.deepEqual(revertPick(before, after, hunks, all), before)
  assert.deepEqual(applyPick(before, after, hunks, pickHunk(hunks[0]!)), ['a', 'B', 'B2', 'd', 'e', 'f'])
  assert.deepEqual(revertPick(before, after, hunks, pickHunk(hunks[0]!)), ['a', 'b', 'c', 'd', 'f', 'g'])
})

test('one selected line can be taken from a larger change', () => {
  const { hunks } = diffLines(['x'], ['x', 'one', 'two'])
  assert.deepEqual(applyPick(['x'], ['x', 'one', 'two'], hunks, { old: new Set(), new: new Set([2]) }), ['x', 'two'])
})

test('the finder prefers file names over scattered matches', () => {
  const paths = ['src/session/errors/index.ts', 'src/auth/session.ts', 'docs/some-session-notes.md']
  assert.equal(rankPaths('session', paths, [], 3)[0], 'src/auth/session.ts')
  assert.deepEqual(rankPaths('zzz', paths, [], 3), [])
})

test('painted lines always fill the exact width and hide control characters', () => {
  for (const text of ['', 'plain', '\tif (x)', '日本語 text', 'bad\u001b[31m', 'x'.repeat(200)]) {
    for (const left of [0, 3]) {
      const runs = paintLine({ text, width: 20, background: '#000000', left, cursor: 0 })
      const cells = [...runs.map((r) => r[0]).join('')].reduce((n, ch) => n + cellWidth(ch.codePointAt(0)!), 0)
      assert.ok(cells === 20 || (cells === 19 && text.includes('日')), `${JSON.stringify(text)} took ${cells}`)
      assert.ok(!runs.some((r) => r[0].includes('\u001b')))
    }
  }
  assert.equal(clean('a\u001b[2Jb\u202ec'), 'a·[2Jb·c')
})
