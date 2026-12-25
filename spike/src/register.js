import { createHighlighterCoreSync } from 'shiki/core'
import { createJavaScriptRawEngine } from 'shiki/engine/javascript'
import ts from '@shikijs/langs-precompiled/typescript'
import theme from 'shiki/themes/github-dark-default.mjs'

const SENT = '-- INSERT -- (Esc to stop) '
const PANE = 'canopy-tree'
const s = { focus: 'prompt', open: false, top: 0, cur: 0, v: 1, sent: 0, W: 60, H: 20, buf: '', mode: 'n', draft: { text: '', cursor: 0 } }
let lines = [], colored = [], hl, logs = [], dirty = false
const log = (k, d) => { logs.push({ t: Date.now(), k, ...d }); dirty = true }
const code = Array.from({ length: 5000 }, (_, i) =>
  i % 3 === 0 ? `export async function f${i}(id: string) {` : i % 3 === 1 ? `  const s = await store.get("${i}") // note` : '}').join('\n')

function rows() {
  const out = [[[` spike.ts  L${s.cur + 1} mode=${s.mode} buf=[${s.buf.slice(-40)}]`.padEnd(s.W), '#1f6feb']]]
  for (let i = 0; i < s.H - 1; i++) {
    const n = s.top + i, bg = n === s.cur ? '#161b22' : '#000000'
    const runs = colored[n] ?? [[lines[n] ?? '', '#e6edf3']]
    const len = runs.reduce((a, r) => a + r[0].length, 0)
    out.push([[String(n + 1).padStart(5) + ' ', '#6e7681', bg], ...runs.map(([t, c]) => [t, c, bg]), [' '.repeat(Math.max(0, s.W - 6 - len)), '#000000', bg]])
  }
  return out
}
const frame = () => ({ v: s.v, width: s.W, height: s.H, rows: rows() })
function key(e, via) {
  const id = [e.ctrl && 'C', e.shift && 'S', e.meta && 'M', e.key].filter(Boolean).join('-')
  log('key', { id, via, action: e.action, focus: s.focus })
  if (s.focus !== 'viewer') return false
  if (s.mode === 'i') { if (e.key === 'escape') s.mode = 'n'; else if (e.key === 'backspace') s.buf = s.buf.slice(0, -1); else s.buf += e.key === 'space' ? ' ' : e.key === 'return' ? '\n' : e.key; s.v++; return true }
  if (e.key === 'j') s.cur = Math.min(4999, s.cur + 1)
  else if (e.key === 'k') s.cur = Math.max(0, s.cur - 1)
  else if (e.key === 'i') s.mode = 'i'
  else if (e.key === 'p') s.focus = 'prompt'
  else if (e.key === 'q') { s.focus = 'prompt'; s.open = false }
  if (s.cur < s.top) s.top = s.cur
  if (s.cur >= s.top + s.H - 1) s.top = s.cur - s.H + 2
  s.v++
  return true
}
export function register(on) {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'spike', description: 'Open the Canopy spike' })
    await $.command.register({ name: 'spike-row', description: 'Viewer as a transcript row' })
    await $.command.register({ name: 'spike-band', description: 'Viewer in the band' })
    await $.command.register({ name: 'spike-check', description: 'Run the Canopy spike checks' })
    // Logs only inside the test driver's own folders, never in a real project
    const isTest = (await $.session.cwd()).includes('/canopy/spike/out/run-')
    if (isTest) $.clock.every(300, async () => { if (dirty || s.buf !== s.last) { dirty = false; if (s.buf !== s.last) { s.last = s.buf; logs.push({ k: 'buf', buf: s.buf }) } await $.fs.write((await $.session.cwd()) + '/log.json', JSON.stringify(logs)) } })
    return next(e)
  })
  on('command.run', { command: 'spike' }, async ($) => {
    lines = code.split('\n'); s.open = true; s.focus = 'viewer'; s.v++
    const placed = await $.ui.open({ id: PANE, title: 'Files', columns: 36 })
    log('open', { placed })
    $.ui.invalidate('ui.render')
    return {}
  })
  on('command.run', { command: 'spike-check' }, async ($) => {
    let t = Date.now()
    try {
      // Compile every pattern ahead of time, a few milliseconds per slice
      const seen = new Set(), res = []
      const walk = (x) => { if (!x || typeof x !== 'object' || seen.has(x)) return; seen.add(x); if (x instanceof RegExp) return void res.push(x); for (const v of Object.values(x)) walk(v) }
      walk(ts); let a0 = Date.now(), wslow = 0
      for (const r of res) { const b = Date.now(); r.lastIndex = 0; r.exec('export async function f(id: string) { const s = await a.b("x") // n'); r.lastIndex = 0; const d = Date.now() - b; wslow = Math.max(wslow, d); if (Date.now() - a0 > 5) { await $.clock.sleep(0); a0 = Date.now() } }
      log('warm', { patterns: res.length, total: Date.now() - t, slowest: wslow }); t = Date.now()
      hl ??= createHighlighterCoreSync({ themes: [theme], langs: [ts], engine: createJavaScriptRawEngine() })
      const init = Date.now() - t; t = Date.now()
      // One line per slice, yielding between, so key hooks are never kept waiting
      const src = code.split('\n'); let st, slow = 0, first = 0, busy = 0
      for (let i = 0; i < 400; i++) {
        const a = Date.now()
        const r = hl.codeToTokens(src[i], { lang: 'typescript', theme: 'github-dark-default', grammarState: st })
        st = r.grammarState; colored[i] = r.tokens[0].map((k) => [k.content, k.color])
        const d = Date.now() - a; busy += d; slow = Math.max(slow, d); if (i === 99) first = Date.now() - t
        if (i % 5 === 4) { s.v++; await $.clock.sleep(0) }
      }
      log('shiki', { init, first100: first, slowestLine: slow, busy400: busy, sample: colored[0].slice(0, 4) }); s.v++
    } catch (x) { log('shiki', { error: String(x) }) }
    for (const f of ['.env', 'ok.txt']) {
      try { log('check', { f, r: await $.tool.check({ tool: 'Read', input: { file_path: (await $.session.cwd()) + '/' + f } }) }) }
      catch (x) { log('check', { f, error: String(x) }) }
    }
    return { text: 'checks done' }
  })
  // Fallback seats, tried once the float turned out to be capped
  on('command.run', { command: 'spike-row' }, async ($) => {
    lines = code.split('\n'); s.seat = 'row'; s.open = true; s.focus = 'viewer'; s.v++
    await $.ui.open({ id: PANE, title: 'Files', columns: 36 })
    s.draft = await $.prompt.read().then((b) => ({ text: b.text, cursor: b.cursor }))
    s.row = 'canopy-' + s.v
    log('place', { r: await $.ui.place({ id: s.row }) })
    $.ui.invalidate('ui.render'); return {}
  })
  // When a turn ends, put a fresh row at the end; the old one draws as nothing
  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (s.seat === 'row' && s.open) { s.row = 'canopy-' + (++s.v); log('replace', { r: await $.ui.place({ id: s.row }) }); $.ui.invalidate('ui.render') }
    return r
  })
  on('command.run', { command: 'spike-band' }, async ($) => {
    lines = code.split('\n'); s.seat = 'band'; s.open = true; s.focus = 'viewer'; s.v++
    await $.ui.open({ id: PANE, title: 'Files', columns: 36 })
    $.ui.invalidate('ui.render'); return {}
  })
  on('ui.render', { component: 'Placed' }, async ($, e, next) => {
    if (e.props.plugin !== $.plugin.name || !String(e.props.id).startsWith('canopy-')) return next(e)
    if (e.props.id !== s.row) return $.ui.resolve(e).Box({ height: 0, children: [] })
    const { Box, Client, Text } = $.ui.resolve(e)
    log('row', { vp: e.viewport, props: Object.keys(e.props) })
    if (!s.open) return Text({ dimColor: true, children: ['spike.ts closed'] })
    s.W = Math.max(20, (e.viewport?.columns ?? 80) - 2); s.H = Math.floor((e.viewport?.rows ?? 30) * 0.7)
    return Box({ width: s.W, height: s.H, children: [Client({ key: 'viewer', module: './viewer.js', width: s.W, height: s.H, props: frame() })] })
  })
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (s.seat !== 'band' || !s.open) return next(e)
    const { Box, Client } = $.ui.resolve(e)
    log('band', { maxRows: e.props.maxRows, cols: e.props.bodyColumns, vp: e.viewport })
    s.W = e.props.bodyColumns; s.H = e.props.maxRows
    return Box({ width: s.W, height: s.H, children: [Client({ key: 'viewer', module: './viewer.js', width: s.W, height: s.H, props: frame() })] })
  })
  on('ui.key', { component: 'Prompt' }, async ($, e, next) => {
    if (s.focus === 'prompt' && s.open && e.key === 'tab') { const b = await $.prompt.read(); s.draft = { text: b.text, cursor: b.cursor }; s.focus = 'viewer'; s.v++; log('draft', s.draft); return {} }
    if (s.focus === 'viewer') {
      const printable = !e.ctrl && !e.meta && (e.key === 'space' || [...e.key].length === 1)
      if (printable) return next(e)
      await $.prompt.read() // lets an edit already on its way be handled first
    }
    const was = s.mode, took = key(e, 'ui.key')
    if (was === 'i' && s.mode !== 'i') await $.prompt.fill(s.draft)
    return took ? {} : next(e)
  })
  on('ui.key', { component: 'Pane' }, ($, e, next) => key(e, 'pane') ? {} : next(e))
  on('prompt.edit', ($, e, next) => {
    if (s.focus !== 'viewer') return next(e)
    log('edit', { text: e.inputText.slice(0, 60), start: e.start, end: e.end, cur: e.cursor, draft: e.text, key: e.key?.key })
    if (s.mode === 'i') {
      // A group of keys arrives as one net change to the stand-in draft
      const wiped = e.start === 0 && e.end === SENT.length
      const del = wiped ? 0 : e.end - e.start
      s.buf = s.buf.slice(0, s.buf.length - del) + e.inputText
      s.v++
      return { text: SENT, cursor: SENT.length }
    }
    for (const c of e.inputText) key({ key: c }, 'burst')
    if (s.mode === 'i') return { text: SENT, cursor: SENT.length }
    s.v++
    return { ...s.draft }
  })
  // Enter grouped with other keys reaches the engine as a submission: never let it send
  on('prompt.submit', async ($, e, next) => {
    if (s.focus !== 'viewer') return next(e)
    log('submit', { text: e.text })
    if (s.mode === 'i') { s.buf += '\n'; s.v++ }
    $.clock.after(0, () => $.prompt.fill(s.mode === 'i' ? { text: SENT } : s.draft))
    return { drop: 'typed in the editor' }
  })
  on('ui.message', ($, e, next) => {
    if (e.element !== 'viewer') return next(e)
    if (s.sent === s.v) return {}
    s.sent = s.v
    if (!s.open) { $.ui.invalidate('ui.render'); return {} }
    return { props: frame() }
  })
  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
    if (e.requestId !== PANE) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    return Box({ flexDirection: 'column', children: ['TREE-TOP ' + e.props.placement, '▾ src', '  ▸ auth', '  ▸ db'].map((x) => Text({ children: [x] })) })
  })
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (!s.open || s.seat) return next(e)
    const { Box, Client } = $.ui.resolve(e)
    const { floatRows, floatColumns } = e.props, dock = e.viewport && e.viewport.columns >= 110 ? 38 : 0
    s.W = Math.max(20, floatColumns - dock); s.H = Math.max(5, Math.floor(floatRows * 0.7))
    log('float', { floatRows, floatColumns, W: s.W, H: s.H, vp: e.viewport })
    return Box({ width: 0, children: [Box({
      position: 'absolute', anchor: 'above', bottom: floatRows - s.H, right: dock, width: s.W, height: s.H, backgroundColor: '#000000',
      children: [Client({ key: 'viewer', module: './viewer.js', width: s.W, height: s.H, props: frame() })],
    })] })
  })
  on('tool.call', async ($, e, next) => {
    const r = await next(e)
    log('tool', { tool: e.tool, isError: r.isError, deny: r.deny, keys: Object.keys(r), text: String(r.text).slice(0, 120) })
    return r
  })
}
