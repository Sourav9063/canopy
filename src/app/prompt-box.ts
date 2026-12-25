import { activeVim, app, isTyping, type EngineInterface } from './state.ts'

/**
 * While the user types in the editor or the sidebar, the prompt box holds this
 * instead of the draft: grouped keys arrive as changes to its text.
 */
export function standIn(): string {
  if (!isTyping()) return ''
  if (app.focus === 'commit') return '-- COMMIT MESSAGE -- (Esc to stop) '
  if (app.focus !== 'view') return '-- SEARCH -- (Esc to stop) '
  return app.view && activeVim(app.view).mode === 'insert' ? '-- INSERT -- (Esc to stop) ' : '-- COMMAND -- (Esc to stop) '
}

/** Sets the user's draft aside before the keyboard goes to the mod. */
export async function holdDraft($: EngineInterface): Promise<void> {
  if (app.focus !== 'prompt' || app.isDraftHeld) return
  const { text, cursor } = await $.prompt.read()
  app.draft = { text, cursor }
  app.boxText = text
}

/** Shows the sidebar above the prompt while it is in use, where it could not dock at the side. */
function syncBand($: EngineInterface): void {
  const isShown = app.sidebarSeat === 'band' && app.isSidebarOpen && app.focus !== 'prompt' && app.focus !== 'view'
  if (isShown === app.isBandShown) return
  app.isBandShown = isShown
  $.ui.invalidate('ui.render')
}

/** Makes the prompt box show the stand-in or the user's draft, whichever is due. */
export function syncPrompt($: EngineInterface): void {
  if (app.focus === 'prompt') app.isDraftHeld = false
  syncBand($)
  const stand = standIn()
  const wanted = stand === '' ? app.draft : { text: stand, cursor: stand.length }
  if (wanted.text === app.boxText) return
  app.boxText = wanted.text
  void $.prompt.fill({ ...wanted, mode: 'replace' })
}
