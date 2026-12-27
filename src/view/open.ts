import { holdDraft } from '../app/prompt-box.ts'
import { app, touch, type EngineInterface, type View } from '../app/state.ts'

/** Shows a view in a row of its own at the end of the transcript, and gives it the keyboard unless it is a preview; asked at that moment, as the user may decide while it loads. */
export async function showView($: EngineInterface, view: View, takesKeys = (): boolean => true): Promise<void> {
  const isEntered = takesKeys()
  if (isEntered) await holdDraft($)
  app.view = view
  if (isEntered) app.focus = 'view'
  await placeRow($)
}

/** A row cannot move, so bringing the view back into sight means a new row; the old one draws as nothing. */
export async function placeRow($: EngineInterface): Promise<void> {
  if (!app.view) return
  const id = `canopy-${++app.rowCount}`
  app.rowId = id
  await $.ui.place({ id })
  touch()
  $.ui.invalidate('ui.render')
  // The transcript may be scrolled back, where a new row at its end would stay out of sight
  await $.ui.scroll({ to: 'end' }).catch(() => undefined)
}

export function closeView($: EngineInterface): void {
  app.view = undefined
  app.rowId = ''
  app.replay.isPlaying = false
  touch()
  $.ui.invalidate('ui.render')
}
