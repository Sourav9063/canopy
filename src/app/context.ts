import { createTwoFilesPatch } from 'diff'
import { relativePath } from '../io/paths.ts'
import { diffLines, countChanges } from '../scm/diff.ts'
import { parseText } from '../editor/text.ts'
import { app, touch, type Chip, type EngineInterface } from './state.ts'

/** Larger changes are named by line range; Claude reads the file itself. */
const MAX_DIFF_LINES = 400
const DIFF_TIMEOUT_MS = 400

/** Whether a file's content may leave the machine as part of a message. */
export async function canShare($: EngineInterface, path: string): Promise<boolean> {
  if (/(^|\/)\.env(\.[^/]*)?$/.test(path)) return false
  const { decision } = await $.tool.check({ tool: 'Read', input: { file_path: path } })
  return decision !== 'deny'
}

/** Remembers a save, folding it into an earlier one of the same file. */
export function recordEdit(path: string, from: string, to: string): void {
  const known = app.chips.findIndex((chip) => chip.kind === 'edit' && chip.path === path)
  const earlier = app.chips[known]
  // Someone else changed the file between two saves: keep both changes apart
  const joins = earlier?.kind === 'edit' && earlier.to === from
  const chip: Chip = { kind: 'edit', path, from: joins ? earlier.from : from, to }
  if (joins) app.chips.splice(known, 1)
  if (chip.from !== chip.to) app.chips.push(chip)
}

export function chipLabel(chip: Chip): string {
  const name = relativePath(app.cwd, chip.path)
  if (chip.kind === 'text') return chip.label
  const { added, removed } = countChanges(diffLines(parseText(chip.from).lines, parseText(chip.to).lines).hunks)
  return `± ${name} +${added} -${removed}`
}

/** What Claude reads with the next message; the user sees the same things as chips. */
export function describeChips(chips: readonly Chip[]): string[] {
  return chips.map((chip) => (chip.kind === 'text' ? chip.text : describeEdit(chip)))
}

function describeEdit(chip: Extract<Chip, { kind: 'edit' }>): string {
  const path = relativePath(app.cwd, chip.path)
  const intro = `The user edited ${path} in the Canopy editor and saved it. The file on disk already has this change. Do not reapply it.`
  const { hunks } = diffLines(parseText(chip.from).lines, parseText(chip.to).lines)
  const { added, removed } = countChanges(hunks)
  const patch = added + removed > MAX_DIFF_LINES ? undefined : createTwoFilesPatch(path, path, chip.from, chip.to, '', '', { context: 3, timeout: DIFF_TIMEOUT_MS })
  if (patch !== undefined) return `${intro}\n${patch}`
  const ranges = hunks.map((h) => (h.newEnd > h.newStart + 1 ? `${h.newStart + 1}-${h.newEnd}` : `${h.newStart + 1}`)).slice(0, 40)
  return `${intro}\nThe change is large (+${added} -${removed}). Read the file; changed lines: ${ranges.join(', ')}`
}

export function addText(path: string, label: string, text: string): void {
  app.chips.push({ kind: 'text', path, label, text })
  touch()
}

/** Puts a reference into the user's draft, at its cursor. */
export function addMention(text: string): void {
  const { draft } = app
  const before = draft.text.slice(0, draft.cursor)
  const after = draft.text.slice(draft.cursor)
  const piece = `${before === '' || /\s$/.test(before) ? '' : ' '}${text}${/^\s/.test(after) ? '' : ' '}`
  app.draft = { text: before + piece + after, cursor: before.length + piece.length }
  touch()
}
