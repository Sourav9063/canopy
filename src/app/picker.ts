import { LineInput } from '../editor/line-input.ts'
import { git } from '../io/git.ts'
import { baseName, dirName, joinPath, mention } from '../io/paths.ts'
import { switchBranch } from '../scm/commands.ts'
import { repoRoot } from '../scm/repo.ts'
import { loadIndex } from '../tree/model.ts'
import { rankPaths } from '../tree/fuzzy.ts'
import { searchText, type TextMatch } from '../tree/text-search.ts'
import { leaveFile, openFile } from '../view/file.ts'
import { start } from './feedback.ts'
import { holdDraft, syncPrompt } from './prompt-box.ts'
import { app, touch, type EngineInterface, type Picker, type PickerItem } from './state.ts'

const MAX_RESULTS = 200
/** One letter matches nearly every line. */
const MIN_TEXT_QUERY = 2
const TYPING_PAUSE_MS = 150

let branches: PickerItem[] = []
/** Counts text searches, so that a slow one cannot replace the results of a later one. */
let textSearches = 0
/** The query the listed text matches belong to. */
let textQuery = ''

export async function openFinder($: EngineInterface): Promise<void> {
  await holdDraft($)
  showPicker($, 'files', 'File search')
  await loadIndex($)
  filterPicker($)
}

/** Opens the text search, or goes back to its results while they are still listed. */
export async function openTextSearch($: EngineInterface): Promise<void> {
  await holdDraft($)
  const { picker } = app
  if (picker?.kind !== 'text') return showPicker($, 'text', 'Text search')
  picker.isListing = app.focus !== 'picker' && picker.items.length > 0
  if (app.focus !== 'picker') app.pickerReturn = app.focus
  app.focus = 'picker'
  touch()
}

export async function openBranches($: EngineInterface): Promise<void> {
  const format = '%(refname)%00%(HEAD)%00%(committerdate:relative)%00%(subject)'
  const listed = await git($, ['for-each-ref', `--format=${format}`, '--sort=-committerdate', 'refs/heads', 'refs/remotes'], { cwd: repoRoot(), isBackground: true })
  const refs = listed.split('\n').filter((line) => line !== '').map((line) => line.split('\0'))
  const locals = new Set(refs.flatMap(([ref]) => (ref!.startsWith('refs/heads/') ? [ref!.slice('refs/heads/'.length)] : [])))
  branches = refs.flatMap(([ref, head, date, subject]): PickerItem[] => {
    const detail = `${date}  ${subject}`
    if (ref!.startsWith('refs/heads/')) {
      const name = ref!.slice('refs/heads/'.length)
      return [{ label: head === '*' ? `${name} (current)` : name, detail, value: name, action: 'switch' }]
    }
    const name = ref!.slice('refs/remotes/'.length)
    const short = name.slice(name.indexOf('/') + 1)
    return short === 'HEAD' || locals.has(short) ? [] : [{ label: name, detail, value: name, action: 'track' }]
  })
  await holdDraft($)
  showPicker($, 'branches', 'Switch branch')
}

function showPicker($: EngineInterface, kind: Picker['kind'], title: string): void {
  app.picker = { kind, title, summary: '', input: new LineInput(), items: [], cursor: 0, top: 0, isListing: false, marks: new Set() }
  if (app.focus !== 'picker') app.pickerReturn = app.focus
  app.focus = 'picker'
  filterPicker($)
}

function searchSoon($: EngineInterface): void {
  const search = ++textSearches
  $.clock.after(TYPING_PAUSE_MS, () => {
    if (search === textSearches) start($, findText($))
  })
}

async function findText($: EngineInterface): Promise<void> {
  const { picker } = app
  if (picker?.kind !== 'text') return
  const search = ++textSearches
  const query = picker.input.text
  if (query.trim().length < MIN_TEXT_QUERY) return listMatches(picker, query, [], '')
  picker.summary = 'searching…'
  touch()
  const { matches, isCut } = await searchText($, app.cwd, query, app.scm.root !== undefined)
  if (search !== textSearches || app.picker !== picker) return
  const files = new Set(matches.map((match) => match.path)).size
  const count = `${matches.length}${isCut ? '+' : ''} in ${files} ${files === 1 ? 'file' : 'files'}`
  listMatches(picker, query, matches, matches.length === 0 ? 'no matches' : count)
  if (matches.length === 0) picker.isListing = false
  syncPrompt($)
}

/** Each file, followed by its matching lines. */
function listMatches(picker: Picker, query: string, matches: readonly TextMatch[], summary: string): void {
  textQuery = query
  picker.summary = summary
  picker.cursor = 0
  picker.top = 0
  picker.marks.clear()
  const placeOf = ({ row, col }: TextMatch) => ({ row, col, size: query.length })
  const byPath = Map.groupBy(matches, (match) => match.path)
  picker.items = [...byPath].flatMap(([path, found]): PickerItem[] => {
    const file = { label: baseName(path), detail: path.includes('/') ? dirName(path) : '', value: path, action: 'open', at: placeOf(found[0]!) } as const
    return [file, ...found.map((match): PickerItem => ({ label: String(match.row + 1), detail: '', value: path, action: 'open', at: placeOf(match), line: match.text }))]
  })
  touch()
}

/** Moves from the input into the results; a text search still waiting for a pause runs now. */
export function enterResults($: EngineInterface): void {
  const { picker } = app
  if (!picker) return
  const isOutdated = picker.kind === 'text' && picker.input.text !== textQuery && picker.input.text.trim().length >= MIN_TEXT_QUERY
  picker.isListing = isOutdated || picker.items.length > 0
  if (isOutdated) {
    picker.items = []
    start($, findText($))
  }
}

export function filterPicker($: EngineInterface): void {
  const { picker } = app
  if (!picker) return
  if (picker.kind === 'text') return searchSoon($)
  const query = picker.input.text
  picker.cursor = 0
  picker.top = 0
  if (picker.kind === 'files') {
    picker.items = rankPaths(query, app.tree.index, app.recent, MAX_RESULTS).map((path) => ({
      label: baseName(path), detail: path.includes('/') ? dirName(path) : '', value: path, action: 'open',
    }))
  } else {
    const byName = new Map(branches.map((item) => [item.value, item]))
    picker.items = rankPaths(query, [...byName.keys()], [], MAX_RESULTS).flatMap((name) => byName.get(name) ?? [])
    const name = query.trim().replace(/\s+/g, '-')
    if (name !== '' && !byName.has(name)) picker.items.push({ label: `+ Create branch ${name}`, detail: `from ${app.scm.status?.branch ?? 'here'}`, value: name, action: 'create' })
  }
  touch()
}

export function closePicker(): void {
  app.picker = undefined
  app.focus = app.pickerReturn === 'view' && !app.view ? 'prompt' : app.pickerReturn
  touch()
}

export function acceptPicker($: EngineInterface): void {
  const item = app.picker?.items[app.picker.cursor]
  if (!item) return
  const { action, value, at } = item
  const isTextSearch = app.picker?.kind === 'text'
  // Text matches stay listed, to go on to the next file from there
  if (!isTextSearch) closePicker()
  if (action !== 'open') return leaveFile($, () => start($, switchBranch($, { name: value, action })))
  const path = joinPath(app.cwd, value)
  const open = () => start($, openFile($, path, at && { row: at.row, col: at.col, query: textQuery }))
  if (app.view?.kind === 'file' && app.view.path === path) open()
  else leaveFile($, open)
}

export function markKey(item: PickerItem): string {
  return item.line === undefined ? item.value : `${item.value}\0${item.label}`
}

/** Mentions of what is marked, or else of the row under the cursor; a matching line names its line. */
export function pickedMentions(): string[] {
  const { picker } = app
  if (!picker || picker.kind === 'branches') return []
  // Files marked before the query changed may no longer be listed
  if (picker.kind === 'files' && picker.marks.size > 0) return [...picker.marks].map((path) => mention(path))
  const current = picker.items[picker.cursor]
  const marked = picker.items.filter((item) => picker.marks.has(markKey(item)))
  const picked = marked.length > 0 ? marked : current ? [current] : []
  return picked.map((item) => (item.line === undefined || !item.at ? mention(item.value) : mention(item.value, { first: item.at.row + 1, last: item.at.row + 1 })))
}
