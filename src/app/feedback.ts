import { syncPrompt } from './prompt-box.ts'
import { app, touch, type EngineInterface } from './state.ts'

/** Shows a short message where the user is looking. */
export function say($: EngineInterface, text: string, isError = false): void {
  app.notice = { text, isError }
  if (app.focus === 'prompt') $.ui.toast(text)
  touch()
}

export function ask(question: string, onYes: () => void, onNo?: () => void): void {
  app.confirm = onNo ? { question, onYes, onNo } : { question, onYes }
  touch()
}

/** Runs work a key started, after the key itself has been answered. */
export function start($: EngineInterface, work: Promise<unknown>): void {
  work.catch((error: unknown) => say($, messageOf(error), true)).then(() => {
    touch()
    syncPrompt($)
  })
}

export function messageOf(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).trim()
}
