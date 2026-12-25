import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LineInput } from '../src/editor/line-input.ts'
import { keyName } from '../src/app/keys.ts'
import { mention, relativePath } from '../src/io/paths.ts'
import { diffLines } from '../src/scm/diff.ts'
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
