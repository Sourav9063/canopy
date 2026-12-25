import { relativePath, mention } from '../io/paths.ts'
import { ordered } from '../editor/text.ts'
import { createTwoFilesPatch } from 'diff'
import { isSplit } from '../view/diff.ts'
import { addMention, addText, canShare } from './context.ts'
import { say } from './feedback.ts'
import { activeVim, app, isModified, type DiffView, type EngineInterface, type FileView, type View } from './state.ts'
import type { Change } from '../scm/status.ts'
import { changePath, readBlob } from '../scm/repo.ts'

/** Adds the selection, or the cursor's line, to the message. */
export async function attachSelection($: EngineInterface, view: View): Promise<void> {
  if (view.kind === 'file') await attachFromFile($, view)
  else if (view.kind === 'diff') await attachFromDiff($, view)
  else addText('', `¶ ${view.title}`, `The user selected this from "${view.title}":\n${fence(selectedText(view))}`)
  activeVim(view).leaveVisual()
  $.ui.invalidate('ui.render')
}

function selectedText(view: View): string {
  const vim = activeVim(view)
  return vim.selection()?.text ?? vim.lines[vim.row]!
}

async function attachFromFile($: EngineInterface, view: FileView): Promise<void> {
  const { vim, path } = view
  const name = relativePath(app.cwd, path)
  const selection = vim.selection()
  const range = { first: (selection?.start.row ?? vim.row) + 1, last: (selection?.end.row ?? vim.row) + 1 }
  const isWholeLines = !selection || selection.kind === 'line'
  if (isWholeLines && !isModified(view)) return mentionLines($, name, range)
  await assertShareable($, path)
  const state = isModified(view) ? ' (not saved yet, so this differs from the file on disk)' : ''
  addText(path, `¶ ${name}:${rangeText(range)}`, `The user selected this from ${name}, ${rangeText(range)}${state}:\n${fence(selectedText(view))}`)
  say($, 'Added the selected text')
}

async function attachFromDiff($: EngineInterface, view: DiffView): Promise<void> {
  const vim = activeVim(view)
  const name = relativePath(app.cwd, view.path)
  const selection = vim.selection()
  const [start, end] = ordered(selection?.start ?? { row: vim.row, col: 0 }, selection?.end ?? { row: vim.row, col: 0 })
  const rows = view.meta.slice(start.row, end.row + 1).filter((m) => m.hidden === undefined)
  const side = isSplit(view) && view.side === 0 ? 'old' : 'new'
  const isPartial = selection !== undefined && selection.kind !== 'line'
  const isOnDisk = view.source.type === 'change' && view.source.change.section === 'changes'
  const numbers = rows.flatMap((m) => m[side] ?? [])
  const coversRows = isSplit(view) || numbers.length === rows.length
  if (isOnDisk && side === 'new' && coversRows && !isPartial && numbers.length > 0) {
    return mentionLines($, name, { first: numbers[0]! + 1, last: numbers.at(-1)! + 1 })
  }
  await assertShareable($, view.path)
  const text = isPartial ? selection.text : rows.flatMap((m) => {
    if (isSplit(view)) return m[side] === undefined ? [] : [view[side].lines[m[side]]!]
    if (m.new === undefined) return [`-${view.old.lines[m.old!]}`]
    return [`${m.old === undefined ? '+' : ' '}${view.new.lines[m.new]}`]
  }).join('\n')
  const what = view.source.type === 'replay' ? `edit ${view.source.step + 1} by Claude` : view.source.change.section === 'staged' ? 'the staged change' : 'the uncommitted change'
  const version = isSplit(view) ? `, ${side} version` : ''
  addText(view.path, `± ${name} (${view.label.toLowerCase()}${version})`, `The user selected this from ${what} to ${name}${version}:\n${fence(text)}`)
  say($, 'Added the selected lines')
}

function mentionLines($: EngineInterface, name: string, range: { first: number; last: number }): void {
  const text = mention(name, range)
  addMention(text)
  say($, `Added ${text}`)
}

export function attachPaths($: EngineInterface, names: readonly string[]): void {
  attachMentions($, names.map((name) => mention(name)), 'files')
}

export function attachMentions($: EngineInterface, mentions: readonly string[], noun: string): void {
  const text = mentions.join(' ')
  addMention(text)
  say($, mentions.length === 1 ? `Added ${text}` : `Added ${mentions.length} ${noun}`)
}

/** Attaches a file's whole change, for example when the file itself is gone. */
export async function attachChange($: EngineInterface, change: Change): Promise<void> {
  const path = changePath(change)
  await assertShareable($, path)
  const name = relativePath(app.cwd, path)
  const from = change.origPath ?? change.path
  const isStaged = change.section === 'staged'
  const before = await readBlob($, isStaged ? `HEAD:${from}` : `:0:${from}`)
  const after = isStaged ? await readBlob($, `:0:${change.path}`) : (await $.fs.exists(path)) ? await $.fs.read(path) : undefined
  if (before?.includes('\0') || after?.includes('\0')) throw new Error(`${name} is a binary file`)
  const patch = createTwoFilesPatch(name, name, before ?? '', after ?? '', '', '', { context: 3 })
  addText(path, `± ${name} (diff)`, `The user attached the ${isStaged ? 'staged' : 'uncommitted'} change to ${name}:\n${patch}`)
  say($, `Added the diff of ${name}`)
  $.ui.invalidate('ui.render')
}

async function assertShareable($: EngineInterface, path: string): Promise<void> {
  if (!(await canShare($, path))) throw new Error('Not added: this file is kept from Claude by your Read rules')
}

function rangeText({ first, last }: { first: number; last: number }): string {
  return first === last ? `line ${first}` : `lines ${first}-${last}`
}

/** Wraps text in a fence longer than any run of backticks inside it. */
function fence(text: string): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length))
  const mark = '`'.repeat(longest + 1)
  return `${mark}\n${text}\n${mark}`
}
