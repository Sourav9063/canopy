import type { ClientKeyEvent, On, PluginOptions, PromptEditInput, PromptEditResult } from 'claude-code'
import { chipLabel, describeChips } from './app/context.ts'
import { filesKey, focusOn, handleKey, hasReplay, moveSection, openAtStart, pressButton, runLeader, scmKey, typeText } from './app/control.ts'
import { messageOf, say, start } from './app/feedback.ts'
import { isPrintable, KEY_REPEAT_MS, keyName, LEADER_MS } from './app/keys.ts'
import { acceptPicker } from './app/picker.ts'
import { standIn, syncPrompt } from './app/prompt-box.ts'
import { activeVim, app, isTyping, touch, type EngineInterface } from './app/state.ts'
import { colorUpTo } from './io/highlight.ts'
import { joinPath } from './io/paths.ts'
import { EDIT_TOOLS, readForReplay, recordStep, startTurn } from './replay/recorder.ts'
import { openReplay } from './replay/player.ts'
import { findRepo, refreshStatus } from './scm/repo.ts'
import { pollDirs } from './tree/model.ts'
import { COLORS, packRows, type Run } from './ui/paint.ts'
import { dockedRows, outerRows, sidebarRows, sidebarZones } from './ui/sidebar-frame.ts'
import { viewHit, viewRows } from './ui/view-frame.ts'
import { followDisk, switchSide } from './view/diff.ts'
import { checkDisk } from './view/file.ts'
import { placeRow } from './view/open.ts'

const PANE_ID = 'canopy'
const VIEW = 'canopy-view'
const SIDEBAR = 'canopy-sidebar'
const EDGE_TOP = 'canopy-edge-top'
const EDGE_BOTTOM = 'canopy-edge-bottom'
const POLL_MS = 2000
/** Longer text at a command prompt is a paste, not a burst of keys. */
const MAX_BURST = 40
const BAND_ROWS = 18
/** The prompt box with its borders and the lines around it. */
const PROMPT_ROWS = 8
const LEADER_KEYS = 'esftbrx? '

const sidebarSize = { width: 36, height: 20, isDocked: false }
/** Version each drawing last received. */
const sent = { [VIEW]: 0, [SIDEBAR]: 0, [EDGE_TOP]: 0, [EDGE_BOTTOM]: 0 }
/** Claude Code raises the layer under its interface; not with reduced motion or a screen reader. */
let hasUnderlay = false
/** Last pointer event taken from each drawing. */
const handled = { [VIEW]: 0, [SIDEBAR]: 0 }
let leader: { spaces: number; at: number; text: string; cursor: number } | undefined
let isPolling = false
let isStarted = false

export function register(on: On, options: PluginOptions): void {
  const { viewer_height, sidebar_width, attach_edits } = options
  if (typeof viewer_height === 'number') app.options.viewHeight = Math.max(30, Math.min(90, viewer_height))
  if (typeof sidebar_width === 'number') app.options.sidebarWidth = Math.max(26, Math.min(80, sidebar_width))
  if (typeof attach_edits === 'boolean') app.options.attachesEdits = attach_edits

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    if (!isStarted) await setUp($)
    // Clearing the conversation removes its rows, the open view's included
    else if (app.view) await placeRow($)
    return result
  })
  on('command.run', { command: 'canopy' }, async ($) => {
    // Opened within the command, the sidebar may dock in a narrower terminal, now and from then on
    await focusOn($, 'files')
    syncPrompt($)
    return {}
  })
  on('command.run', { command: 'replay' }, async ($) => {
    start($, openReplay($))
    return {}
  })

  on('ui.key', { component: 'Prompt' }, async ($, e, next) => {
    const key = keyName(e)
    if (app.focus === 'prompt') {
      if (await isLeaderKey($, e)) return {}
      if (isPrintable(key) || key === 'Esc') app.isBoxInserting = false
      return next(e)
    }
    if (app.hasLongPaste) {
      // Submitting is what reveals the pasted text; the submit hook below takes it from there
      if (key === 'Enter') return next(e)
      app.hasLongPaste = false
      app.notice = undefined
      app.boxText = ''
    }
    if (isTyping()) {
      // Text goes through prompt.edit alone; the two events can overtake each other
      if (isPrintable(key)) {
        if (app.isBoxInserting) return next(e)
        // In Vim's normal mode the box would run the key as a command, `p` pasting over the stand-in
        typeText($, key, 0)
        syncPrompt($)
        return {}
      }
      await $.prompt.read()
    }
    const isTaken = handleKey($, key)
    syncPrompt($)
    return isTaken ? {} : next(e)
  })
  on('ui.key', { component: 'Pane' }, async ($, e, next) => {
    if (e.requestId !== PANE_ID) return next(e)
    if (app.focus === 'prompt') await focusOn($, 'files')
    const key = keyName(e)
    if (isTyping() && isPrintable(key)) typeText($, key, 0)
    else if (!handleKey($, key)) return next(e)
    syncPrompt($)
    // Esc is also how Claude Code takes the keyboard back from a pane
    return key === 'Esc' && app.focus === 'prompt' ? next(e) : {}
  })
  on('prompt.edit', ($, e, next) => {
    app.isBoxInserting = true
    if (app.focus === 'prompt') return leadFromBurst($, e) ?? next(e)
    return editElsewhere($, e)
  })
  on('prompt.change', async ($, e, next) => {
    if (app.focus === 'prompt' || e.origin.kind !== 'engine') return next(e)
    if (!isTyping()) {
      app.draft = { text: e.text, cursor: e.cursor }
      app.boxText = e.text
    } else if (e.text.includes('[Pasted text #')) {
      app.hasLongPaste = true
      app.notice = { text: 'Long paste: press Enter to insert it here', isError: false }
      touch()
    } else if (e.text !== standIn()) {
      // Keys that arrived together in Vim's normal mode ran as commands on the stand-in
      app.boxText = e.text
      syncPrompt($)
    }
    return next(e)
  })
  on('prompt.submit', async ($, e, next) => {
    if (app.focus !== 'prompt' && e.origin.kind === 'composer') {
      // Enter grouped with other keys arrives as a submission. It must not send the draft.
      const stand = standIn()
      if (app.hasLongPaste && e.text.startsWith(stand)) typeText($, e.text.slice(stand.length), 0)
      else handleKey($, 'Enter')
      app.hasLongPaste = false
      app.boxText = ''
      $.clock.after(0, () => syncPrompt($))
      return { drop: 'Enter was typed in Canopy' }
    }
    if (e.command || (app.chips.length === 0 && app.notes.length === 0)) return next(e)
    const chips = [...app.chips]
    const notes = [...app.notes]
    const result = await next({ ...e, context: [...(e.context ?? []), ...describeChips(chips), ...notes] })
    if (result.drop !== undefined) return result
    app.chips = app.chips.filter((chip) => !chips.includes(chip))
    app.notes = app.notes.slice(notes.length)
    $.ui.invalidate('ui.render')
    return result
  })

  on('ui.render', { component: 'Placed', surface: 'terminal' }, async ($, e, next) => {
    if (e.props.plugin !== $.plugin.name || !e.props.id.startsWith('canopy-')) return next(e)
    const { Box, Client } = $.ui.resolve(e)
    if (e.props.id !== app.rowId || !app.view) return Box({ height: 0, children: [] })
    const width = Math.max(20, (e.viewport?.columns ?? 80) - 2)
    const rows = e.viewport?.rows ?? 30
    // Beside a sidebar above the prompt, a preview gets what is left
    const room = app.isBandShown ? rows - BAND_ROWS - PROMPT_ROWS : rows
    const height = Math.max(6, Math.min(room, Math.floor((rows * app.options.viewHeight) / 100)))
    app.viewSize = { width, height }
    return Box({ width, height, children: [Client({ key: VIEW, module: './viewer.js', width, height, props: viewFrame() })] })
  })
  on('ui.render', { component: 'Pane', surface: 'terminal' }, async ($, e, next) => {
    if (e.requestId !== PANE_ID) return next(e)
    const { Box, Client } = $.ui.resolve(e)
    if (e.props.placement === 'inline' && app.sidebarSeat === 'pane') {
      // The window became too narrow for the dock
      app.sidebarSeat = 'band'
      start($, $.ui.close({ id: PANE_ID }))
      return Box({ height: 0, children: [] })
    }
    const [width, height] = [e.props.bodyColumns, e.props.scroll.bodyRows]
    const isResized = width !== sidebarSize.width || height !== sidebarSize.height || !sidebarSize.isDocked
    Object.assign(sidebarSize, { width, height, isDocked: e.props.placement === 'dock' })
    if (isResized) $.ui.invalidate('ui.render')
    return Box({ width, height, children: [Client({ key: SIDEBAR, module: './viewer.js', width, height, props: sidebarFrame() })] })
  })
  on('ui.render', { component: 'Underlay', surface: 'terminal' }, async ($, e, next) => {
    hasUnderlay = true
    if (!sidebarSize.isDocked || !(await $.ui.panes()).some((pane) => pane.id === PANE_ID && pane.isShown)) return next(e)
    const { Box, Client } = $.ui.resolve(e)
    const { width, height } = sidebarSize
    // The dock starts at the window's top with the close mark's row and ends with a blank one
    const edge = (key: typeof EDGE_TOP | typeof EDGE_BOTTOM, top: number) =>
      Box({ position: 'absolute', top, right: 0, width, height: 1, children: [Client({ key, module: './viewer.js', width, height: 1, props: edgeFrame(key) })] })
    return Box({ width: e.props.columns, height: e.props.rows, children: [edge(EDGE_TOP, 0), edge(EDGE_BOTTOM, height + 1)] })
  })
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const below = await next(e)
    app.columns = e.viewport?.columns ?? 0
    const showsHint = app.replay.hasHint && hasReplay()
    if (app.chips.length === 0 && !showsHint && !app.isBandShown) return below
    const elements = $.ui.resolve(e)
    const { Box, Text } = elements
    const pieces = app.chips.map((chip) => Text({ color: chip.kind === 'edit' ? COLORS.modified : COLORS.link, children: [` ${chipLabel(chip)} `] }))
    if (app.chips.length > 0) pieces.push(Text({ dimColor: true, children: [' Spc Spc x removes the last '] }))
    if (showsHint) {
      const edits = app.replay.turns.at(-1)?.steps.length ?? 0
      pieces.push(Text({ color: COLORS.added, children: [` ▶ ${edits} ${edits === 1 ? 'edit' : 'edits'} by Claude `] }), Text({ dimColor: true, children: [' Spc Spc r '] }))
    }
    const children = [below]
    if (app.isBandShown && 'Client' in elements) {
      const [width, height] = [e.props.bodyColumns, Math.max(5, Math.min(BAND_ROWS, e.props.maxRows - 2))]
      Object.assign(sidebarSize, { width, height, isDocked: false })
      children.push(Box({ width, height, children: [elements.Client({ key: SIDEBAR, module: './viewer.js', width, height, props: sidebarFrame() })] }))
    }
    if (pieces.length > 0) children.push(Text({ wrap: 'truncate-end', children: pieces }))
    return Box({ flexDirection: 'column', children })
  })
  on('ui.message', ($, e, next) => {
    if (e.element === EDGE_TOP || e.element === EDGE_BOTTOM) return sent[e.element] === app.version ? {} : { props: edgeFrame(e.element) }
    if (e.element !== VIEW && e.element !== SIDEBAR) return next(e)
    const element = e.element
    const points = pointsIn(e.data).filter((point) => point.id > handled[element])
    if (points.length > 0) {
      handled[element] = points.at(-1)!.id
      touch()
      start($, pointAt($, element, points))
    }
    if (e.element === VIEW) colorVisible($)
    if (sent[e.element] === app.version) return {}
    return { props: e.element === VIEW ? viewFrame() : sidebarFrame() }
  })
  on('ui.close', async ($, e, next) => {
    const result = await next(e)
    if (e.id !== PANE_ID || app.sidebarSeat === 'band') return result
    app.isSidebarOpen = false
    app.picker = undefined
    sidebarSize.isDocked = false
    $.ui.invalidate('ui.render')
    if (app.focus !== 'view') app.focus = 'prompt'
    syncPrompt($)
    return result
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) startTurn(e.turnId)
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId !== undefined) return result
    app.replay.hasHint = (app.replay.turns.at(-1)?.steps.length ?? 0) > 0
    await placeRow($)
    $.ui.invalidate('ui.render')
    return result
  })
  on('tool.call', async ($, e, next) => {
    const path = EDIT_TOOLS.has(e.tool) ? editedPath(e) : undefined
    if (path === undefined) return next(e)
    const before = await readForReplay($, path).catch(() => undefined)
    const isNew = !(await $.fs.exists(path).catch(() => true))
    const result = await next(e)
    if (result.isError || result.deny !== undefined || (before === undefined && !isNew)) return result
    const after = await readForReplay($, path).catch(() => undefined)
    if (after !== undefined) recordStep({ path, tool: e.tool, before: before ?? '', after, isNew, ...(e.agentId === undefined ? {} : { agentId: e.agentId }) })
    start($, poll($))
    return result
  })
}

async function setUp($: EngineInterface): Promise<void> {
  isStarted = true
  const cwd = await $.session.cwd()
  app.cwd = (await $.fs.stat(cwd, { resolve: true })).realPath ?? cwd
  await $.command.register({ name: 'canopy', description: 'Browse, edit and commit files next to the conversation' })
  // Another mod may own this name; Space Space r still opens the replay
  await $.command.register({ name: 'replay', description: "Step through Claude's last edits" }).catch(() => undefined)
  // Without git installed, files, editor and replay still work
  await findRepo($).catch(() => undefined)
  $.clock.every(POLL_MS, () => poll($))
  start($, openAtStart($))
}

/** Notices changes by Claude, Git and other programs while something of Canopy is on screen. */
async function poll($: EngineInterface): Promise<void> {
  if (isPolling || (!app.isSidebarOpen && !app.view)) return
  isPolling = true
  try {
    const hasStatus = await refreshStatus($)
    const hasDirs = app.isSidebarOpen && (await pollDirs($))
    if (hasStatus || hasDirs) touch()
    const { view } = app
    if (view?.kind === 'file') await checkDisk($, view)
    if (view?.kind === 'diff') await followDisk($, view)
  } catch (error) {
    say($, messageOf(error), true)
  } finally {
    isPolling = false
  }
}

// ---- keys at the prompt ----

/** Watches for Space Space and a letter while the user writes a message. */
async function isLeaderKey($: EngineInterface, e: ClientKeyEvent): Promise<boolean> {
  const key = keyName(e)
  const now = Date.now()
  const known = leader
  const isInTime = known !== undefined && (now - known.at < LEADER_MS || known.text === '')
  if (key === ' ' && !(known?.spaces === 2 && isInTime)) {
    if (known?.spaces === 1 && isInTime) leader = { ...known, spaces: 2, at: now }
    else {
      const { text, cursor } = await $.prompt.read()
      leader = { spaces: 1, at: now, text, cursor }
    }
    return false
  }
  leader = undefined
  if (!known || known.spaces !== 2 || !isInTime || !LEADER_KEYS.includes(key) || key.length !== 1) return false
  // Three spaces are common in a message, and a held space is not a command
  if (key === ' ' && (known.text !== '' || now - known.at < KEY_REPEAT_MS)) return false
  return lead($, key, known.text, known.cursor)
}

/** The same keys typed fast enough to arrive as one edit. */
function leadFromBurst($: EngineInterface, e: PromptEditInput): PromptEditResult | undefined {
  const key = /^ {2}([esftbrx?])$/.exec(e.inputText)?.[1]
  if (key === undefined || e.start !== e.end || !lead($, key, e.text, e.cursor)) return undefined
  return { text: e.text, cursor: e.cursor }
}

function lead($: EngineInterface, key: string, text: string, cursor: number): boolean {
  // Two spaces after a sentence are how some people type
  if (/[.!?:]$/.test(text.slice(0, cursor))) return false
  app.draft = { text, cursor }
  app.isDraftHeld = true
  // The box still holds the leader keys, so whatever comes next must fill it anew
  app.boxText = `${text}  `
  runLeader($, key)
  syncPrompt($)
  return true
}

/** Turns an edit of the prompt box into keys or text for the part of Canopy in use. */
function editElsewhere($: EngineInterface, e: PromptEditInput): PromptEditResult {
  if (isTyping()) {
    // Clearing the whole stand-in is a side effect of grouped keys, not a wish to erase text
    const isWiped = e.start === 0 && e.end === e.text.length
    typeText($, e.inputText, isWiped ? 0 : e.end - e.start)
  } else if (e.inputText.length <= MAX_BURST && !e.inputText.includes('\n')) typeBurst($, e.inputText)
  const stand = standIn()
  const box = stand === '' ? { ...app.draft } : { text: stand, cursor: stand.length }
  app.boxText = box.text
  return box
}

function typeBurst($: EngineInterface, text: string): void {
  const chars = [...text]
  while (chars.length > 0) {
    // A key like `i` turns the rest of the burst into text
    if (isTyping()) return typeText($, chars.join(''), 0)
    handleKey($, chars.shift()!)
  }
}

// ---- drawing ----

function viewFrame() {
  const { width, height } = app.viewSize
  sent[VIEW] = app.version
  const rows: Run[][] = app.view ? viewRows(app.view, width, height) : []
  return { ...packRows(rows), width, height, isBusy: app.focus === 'view', handled: handled[VIEW] }
}

function drawSidebar(): Run[][] {
  const { width, height, isDocked } = sidebarSize
  return isDocked && hasUnderlay ? dockedRows(width, height) : sidebarRows(width, height)
}

function edgeFrame(key: typeof EDGE_TOP | typeof EDGE_BOTTOM) {
  sent[key] = app.version
  drawSidebar()
  const row = key === EDGE_TOP ? outerRows.top : outerRows.bottom
  return { ...packRows([row]), width: sidebarSize.width, height: 1, isBusy: app.focus !== 'view' && app.focus !== 'prompt', handled: 0 }
}

function sidebarFrame() {
  const { width, height } = sidebarSize
  sent[SIDEBAR] = app.version
  return { ...packRows(drawSidebar()), width, height, isBusy: app.focus !== 'view' && app.focus !== 'prompt', handled: handled[SIDEBAR] }
}

function colorVisible($: EngineInterface): void {
  const { view } = app
  const report = (error: unknown) => say($, `Highlighting stopped: ${messageOf(error)}`, true)
  if (view?.kind === 'file') {
    void colorUpTo($, view.color, () => view.vim.lines, view.vim.view.top + view.vim.view.height, touch).catch(report)
  } else if (view?.kind === 'diff') {
    const vim = activeVim(view)
    const shown = view.meta.slice(vim.view.top, vim.view.top + vim.view.height)
    for (const name of ['old', 'new'] as const) {
      const side = view[name]
      void colorUpTo($, side.color, () => side.lines, Math.max(0, ...shown.map((m) => m[name] ?? 0)), touch).catch(report)
    }
  }
}

// ---- mouse ----

const DOUBLE_CLICK_MS = 500
let lastClick: { at: number; x: number; y: number; action: (typeof sidebarZones)[number]['action'] } | undefined

type Point = { id: number; isDrag: boolean; x: number; y: number }

function pointsIn(data: unknown): Point[] {
  if (typeof data !== 'object' || data === null || !('points' in data) || !Array.isArray(data.points)) return []
  return data.points.filter(isPoint)
}

function isPoint(value: unknown): value is Point {
  if (typeof value !== 'object' || value === null) return false
  return ['id', 'x', 'y'].every((name) => Number.isFinite(Reflect.get(value, name))) && typeof Reflect.get(value, 'isDrag') === 'boolean'
}

async function pointAt($: EngineInterface, element: typeof VIEW | typeof SIDEBAR, points: readonly Point[]): Promise<void> {
  for (const point of points) await (element === VIEW ? pointAtView($, point) : pointAtSidebar($, point))
}

async function pointAtView($: EngineInterface, { isDrag, x, y }: Point): Promise<void> {
  await focusOn($, 'view')
  const { view } = app
  if (!view || y < viewHit.top) return
  const isRight = viewHit.split > 0 && x > viewHit.split
  if (view.kind === 'diff' && !isDrag) switchSide(view, isRight ? 1 : 0)
  const vim = activeVim(view)
  if (y - viewHit.top >= vim.view.height) return
  if (isDrag && !vim.isVisual && vim.mode === 'normal') vim.feed('v')
  else if (!isDrag) vim.leaveVisual()
  vim.moveTo({ row: vim.view.top + y - viewHit.top, col: view.left + x - 1 - (isRight ? viewHit.split : 0) - viewHit.gutter })
  touch()
}

async function pointAtSidebar($: EngineInterface, { isDrag, x, y }: Point): Promise<void> {
  if (isDrag) return
  const now = Date.now()
  // The first click can move the rows, as the part in use gets more room; the second still means the same row
  const isDouble = lastClick !== undefined && now - lastClick.at < DOUBLE_CLICK_MS && lastClick.y === y && Math.abs(lastClick.x - x) <= 1
  const action = isDouble ? lastClick!.action : sidebarZones.find((z) => z.y === y && x >= z.from && x < z.to)?.action
  lastClick = undefined
  if (!action) return
  if (action.type === 'file' || action.type === 'change' || action.type === 'picker') lastClick = { at: now, x, y, action }
  if (action.type === 'focus') {
    app.scm.button = undefined
    return focusOn($, action.focus)
  }
  if (action.type === 'picker') {
    if (app.picker) Object.assign(app.picker, { cursor: action.index, isListing: true })
    return acceptPicker($)
  }
  if (action.type === 'all') return moveSection($, action.section)
  await focusOn($, action.type === 'file' ? 'files' : 'scm')
  if (action.type === 'button') return pressButton($, action.index)
  // The keys move through the matches now, as after Enter in the search
  app.tree.search = undefined
  app.scm.search = undefined
  if (action.type === 'file') {
    ;(app.tree.results ?? app.tree).cursor = action.index
    filesKey($, 'Enter')
  } else {
    app.scm.cursor = action.index
    scmKey($, 'Enter')
  }
}

/** A tool's arguments sit beside its name on the event. */
function editedPath(call: object): string | undefined {
  if (!('file_path' in call) || typeof call.file_path !== 'string') return undefined
  return call.file_path.startsWith('/') ? call.file_path : joinPath(app.cwd, call.file_path)
}
