import { app, touch, type DiffView, type EngineInterface } from '../app/state.ts'
import { applyLayout, createDiff, goToHunk } from '../view/diff.ts'
import { showView } from '../view/open.ts'

const STEP_MS = 2500

export function latestTurn(): number {
  return app.replay.turns.findLastIndex((turn) => turn.steps.length > 0)
}

export async function openReplay($: EngineInterface, turn = latestTurn(), step = 0): Promise<void> {
  const steps = app.replay.turns[turn]?.steps ?? []
  const at = Math.max(0, Math.min(step, steps.length - 1))
  const shown = steps[at]
  if (!shown) throw new Error('No edits by Claude in this session yet')
  const label = `${shown.tool}${shown.agentId ? ' by a subagent' : ''}${shown.isNew ? ', new file' : ''}`
  const view = createDiff(shown.path, { type: 'replay', turn, step: at }, label, shown.isNew ? undefined : shown.before, shown.after)
  const known = app.view?.kind === 'diff' && app.view.source.type === 'replay' ? app.view : undefined
  view.isFolded = known?.isFolded ?? true
  if (known?.isUnified !== undefined) view.isUnified = known.isUnified
  applyLayout(view)
  goToHunk(view, 1, -1)
  app.replay.hasHint = false
  if (!known) return showView($, view)
  app.view = view
  touch()
}

/** Answers false at the ends, where there is no further step. */
export async function stepReplay($: EngineInterface, view: DiffView, delta: number): Promise<boolean> {
  if (view.source.type !== 'replay') return false
  const { turn, step } = view.source
  const next = step + delta
  if (next < 0 || next >= (app.replay.turns[turn]?.steps.length ?? 0)) return false
  await openReplay($, turn, next)
  return true
}

export async function stepFile($: EngineInterface, view: DiffView, direction: 1 | -1): Promise<boolean> {
  if (view.source.type !== 'replay') return false
  const { turn, step } = view.source
  const steps = app.replay.turns[turn]?.steps ?? []
  let next = step + direction
  while (steps[next] && steps[next]!.path === view.path) next += direction
  if (!steps[next]) return false
  await openReplay($, turn, next)
  return true
}

export async function stepTurn($: EngineInterface, view: DiffView, direction: 1 | -1): Promise<boolean> {
  if (view.source.type !== 'replay') return false
  let turn = view.source.turn + direction
  while (app.replay.turns[turn]?.steps.length === 0) turn += direction
  if (!app.replay.turns[turn]) return false
  await openReplay($, turn, 0)
  return true
}

export async function play($: EngineInterface): Promise<void> {
  app.replay.isPlaying = true
  touch()
  while (app.replay.isPlaying) {
    await $.clock.sleep(STEP_MS)
    const { view } = app
    if (!app.replay.isPlaying) return
    if (view?.kind !== 'diff' || !(await stepReplay($, view, 1))) app.replay.isPlaying = false
  }
  touch()
}
