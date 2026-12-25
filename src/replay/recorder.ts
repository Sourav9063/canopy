import { app, touch, type EngineInterface, type ReplayStep } from '../app/state.ts'

const MAX_TURNS = 20
const MAX_BYTES = 8 * 1024 * 1024
const MAX_FILE_BYTES = 1024 * 1024
export const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit'])

/** A new turn by the user; edits of subagents count toward the turn that started them. */
export function startTurn(id: string): void {
  app.replay.hasHint = false
  const last = app.replay.turns.at(-1)
  if (last && last.steps.length === 0) last.id = id
  else app.replay.turns.push({ id, steps: [] })
}

/** Text of a file before or after an edit; undefined when there is nothing useful to show. */
export async function readForReplay($: EngineInterface, path: string): Promise<string | undefined> {
  if (!(await $.fs.exists(path))) return undefined
  const stat = await $.fs.stat(path)
  if (stat.kind !== 'file' || stat.size > MAX_FILE_BYTES) return undefined
  const text = await $.fs.read(path)
  return text.includes('\0') ? undefined : text
}

export function recordStep(step: ReplayStep): void {
  if (step.before === step.after) return
  if (app.replay.turns.length === 0) startTurn('first')
  app.replay.turns.at(-1)!.steps.push(step)
  const { turns } = app.replay
  const size = () => turns.reduce((sum, turn) => sum + turn.steps.reduce((n, s) => n + s.before.length + s.after.length, 0), 0)
  while (turns.length > 1 && (turns.length > MAX_TURNS || size() > MAX_BYTES)) turns.shift()
  touch()
}
