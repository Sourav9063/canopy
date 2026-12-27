import { changeKey, changePath } from '../scm/repo.ts'
import type { Change } from '../scm/status.ts'
import { goToHunk, openChange } from '../view/diff.ts'
import { leaveFile, openFile, type Place } from '../view/file.ts'
import { showView } from '../view/open.ts'
import { stepReplay } from '../replay/player.ts'
import { start } from './feedback.ts'
import { activeVim, app, touch, type EngineInterface } from './state.ts'

/** A preview still loading; Enter pressed again meanwhile goes into it once it shows. */
let loading: { key: string; isEntered: boolean } | undefined
/** Previews load one after the other, so that the last one asked for is the one that stays. */
let queue: Promise<void> = Promise.resolve()
/** The text match last previewed: one file can hold several. */
let shownMatch = ''

export type Match = { key: string; place: Place }

/** The first press shows a file and leaves the keyboard in the list; the next one on the same row goes into it, as `isEntered` does at once. */
export function previewFile($: EngineInterface, path: string, match?: Match, isEntered = false): void {
  const isOpen = app.view?.kind === 'file' && app.view.path === path
  if (isOpen && (!match || match.key === shownMatch)) return enterView($)
  const open = () => load($, `file ${path} ${match?.key ?? ''}`, (takesKeys) => {
    shownMatch = match?.key ?? ''
    return openFile($, path, match?.place, takesKeys)
  }, isEntered)
  // Going to another match of the open file loses nothing
  if (isOpen) open()
  else leaveFile($, open)
}

/** The same for a change in Source Control, shown as a diff or, in a conflict, as the file. */
export function previewChange($: EngineInterface, change: Change): void {
  const { view } = app
  const isOpen = change.section === 'conflicts'
    ? view?.kind === 'file' && view.path === changePath(change)
    : view?.kind === 'diff' && view.source.type === 'change' && changeKey(view.source.change) === changeKey(change)
  if (isOpen) return enterView($)
  leaveFile($, () => load($, `change ${changeKey(change)}`, (takesKeys) => openChange($, change, undefined, takesKeys)))
}

function load($: EngineInterface, key: string, open: (takesKeys: () => boolean) => Promise<void>, isEntered = false): void {
  if (loading?.key === key) {
    loading.isEntered = true
    return
  }
  const mine = { key, isEntered }
  loading = mine
  const run = async () => {
    try {
      let hasKeys = false
      await open(() => {
        hasKeys = mine.isEntered
        if (hasKeys) leavePicker()
        return hasKeys
      })
      // A diff that replaces another one leaves the keyboard where it is
      if (mine.isEntered && !hasKeys) enterView($)
    } finally {
      if (loading === mine) loading = undefined
    }
  }
  queue = queue.then(run, run)
  start($, queue)
}

function enterView($: EngineInterface): void {
  const { view } = app
  if (!view) return
  leavePicker()
  start($, showView($, view))
}

/** Text matches stay listed, to go on to the next file from there. */
function leavePicker(): void {
  if (app.picker && app.picker.kind !== 'text') app.picker = undefined
}

/** Goes through a diff's changes, a replay's edits or a file's half pages, with the keyboard still in the list. */
export function movePreview($: EngineInterface, direction: 1 | -1): void {
  const { view } = app
  if (!view) return
  app.prefix = ''
  if (view.kind !== 'diff') {
    const vim = activeVim(view)
    // A click elsewhere can leave the file in insert mode, where keys are text
    if (!vim.isTyping) vim.feed(direction === 1 ? 'HalfDown' : 'HalfUp')
  } else if (view.source.type === 'replay') start($, stepReplay($, view, direction))
  else if (!goToHunk(view, direction)) goToHunk(view, direction, direction === 1 ? -1 : view.meta.length)
  touch()
}
