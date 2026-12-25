import type { ClientKeyEvent } from 'claude-code'

const NAMES: Record<string, string> = {
  escape: 'Esc', space: ' ', tab: 'Tab', backspace: 'BS', delete: 'Del', left: 'Left', right: 'Right', up: 'Up', down: 'Down',
  home: 'Home', end: 'End', pageup: 'PgUp', pagedown: 'PgDn',
}

/** Two spaces this close together are the leader key. */
export const LEADER_MS = 400
/** A held-down space repeats faster than anyone presses it on purpose. */
export const KEY_REPEAT_MS = 60

/** Vim-style name of a key press; `S-Enter` covers what terminals send for Shift+Enter and Alt+Enter. */
export function keyName(e: ClientKeyEvent): string {
  if (e.key === 'return' || e.key === 'enter') return e.shift || e.meta ? 'S-Enter' : 'Enter'
  if (e.key === 'tab' && e.shift) return 'S-Tab'
  if (e.key === 'backspace' && (e.meta || e.ctrl)) return 'C-w'
  const name = NAMES[e.key] ?? e.key
  if (e.ctrl) return `C-${name}`
  if (e.meta) return `M-${name}`
  return e.shift && name.length === 1 ? name.toUpperCase() : name
}

export function isPrintable(key: string): boolean {
  return [...key].length === 1
}
