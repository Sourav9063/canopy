import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LineInput } from '../src/editor/line-input.ts'
import { keyName } from '../src/app/keys.ts'
import { mention, relativePath } from '../src/io/paths.ts'
import { diffLines } from '../src/scm/diff.ts'
import { parseMatches } from '../src/tree/text-search.ts'
import { Vim } from '../src/editor/vim.ts'
import { layoutDiff } from '../src/view/diff-layout.ts'

const before = ['a', 'b', 'c', 'd', 'e', 'f']
const after = ['a', 'B', 'b2', 'c', 'd', 'e', 'f']

test('side by side pairs old and new lines on one row', () => {
  const { meta, columns } = layoutDiff(diffLines(before, after), before, after, true)
  assert.deepEqual(meta.slice(1, 3), [{ old: 1, new: 1, hunk: 0 }, { new: 2, hunk: 0 }])
  assert.deepEqual(columns.map((c) => c.slice(0, 4)), [['a', 'b', '', 'c'], ['a', 'B', 'b2', 'c']])
})

test('unified shows removed lines before added ones', () => {
  const { columns } = layoutDiff(diffLines(before, after), before, after, false)
  assert.deepEqual(columns, [['a', 'b', 'B', 'b2', 'c', 'd', 'e', 'f']])
})

test('folding hides lines far from a change and says how many', () => {
  const { meta } = layoutDiff(diffLines(before, after), before, after, true, 1)
  assert.deepEqual(meta.at(-1), { hidden: 3 })
  assert.equal(meta.length, 5)
})

test('mentions name lines and quote paths with spaces', () => {
  assert.equal(mention('src/a.ts', { first: 3, last: 3 }), '@src/a.ts#L3')
  assert.equal(mention('my notes.md', { first: 1, last: 2 }), '@"my notes.md#L1-2"')
  assert.equal(relativePath('/a/b', '/a/bc/x'), '/a/bc/x')
  assert.equal(relativePath('/a/b', '/a/b/x'), 'x')
})

test('Shift+Enter and Alt+Enter are the same key', () => {
  assert.equal(keyName({ key: 'return', shift: true }), 'S-Enter')
  assert.equal(keyName({ key: 'return', meta: true }), 'S-Enter')
  assert.equal(keyName({ key: 'g', shift: true }), 'G')
  assert.equal(keyName({ key: 'f', ctrl: true }), 'C-f')
})

test('the message box edits across lines', () => {
  const input = new LineInput(true)
  input.insert('first line\nsecond')
  for (const key of ['Up', 'End', '!', 'Down', 'Home', 'BS']) input.feed(key)
  assert.equal(input.text, 'first line!second')
  input.feed('C-w')
  assert.equal(input.text, 'first second')
})

test('text matches keep their place and drop a line that was cut off', () => {
  const output = 'a b.ts\x00003\x00  Foo foo\nsrc/x.ts\x000012\x00foo\r\nsrc/y.ts\x00001'
  assert.deepEqual(parseMatches(output, 'foo', true), { matches: [{ path: 'a b.ts', row: 2, col: 2, text: '  Foo foo' }, { path: 'src/x.ts', row: 11, col: 0, text: 'foo' }], isCut: true })
  assert.equal(parseMatches('a\x00001\x00foo Foo\n', 'Foo', false).matches[0]?.col, 4)
})

test('n and N go around the matches of a search started from outside', () => {
  const vim = new Vim(['foo', 'x', 'a foo Foo'])
  vim.showMatch('foo', { row: 2, col: 2 })
  const places = ['n', 'n', 'N', 'N'].map((key) => (vim.feed(key), `${vim.row}:${vim.col}`))
  assert.deepEqual(places, ['2:6', '0:0', '2:6', '2:2'])
})
