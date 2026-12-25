import { LineInput } from '../editor/line-input.ts'
import { git } from '../io/git.ts'
import { baseName, dirName, joinPath } from '../io/paths.ts'
import { switchBranch } from '../scm/commands.ts'
import { repoRoot } from '../scm/repo.ts'
import { loadIndex } from '../tree/model.ts'
import { rankPaths } from '../tree/fuzzy.ts'
import { leaveFile, openFile } from '../view/file.ts'
import { start } from './feedback.ts'
import { holdDraft } from './prompt-box.ts'
import { app, touch, type EngineInterface, type Picker, type PickerItem } from './state.ts'

const MAX_RESULTS = 200

let branches: PickerItem[] = []

export async function openFinder($: EngineInterface): Promise<void> {
  await holdDraft($)
  showPicker('files', 'Open file')
  await loadIndex($)
  filterPicker()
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
  showPicker('branches', 'Switch branch')
}

function showPicker(kind: Picker['kind'], title: string): void {
  app.picker = { kind, title, input: new LineInput(), items: [], cursor: 0, top: 0, isListing: false, marks: new Set() }
  if (app.focus !== 'picker') app.pickerReturn = app.focus
  app.focus = 'picker'
  filterPicker()
}

export function filterPicker(): void {
  const { picker } = app
  if (!picker) return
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
  closePicker()
  leaveFile($, () => {
    const { action, value } = item
    if (action === 'open') start($, openFile($, joinPath(app.cwd, value)))
    else start($, switchBranch($, { name: value, action }))
  })
}

/** The marked files, or the one under the cursor. */
export function pickedPaths(): string[] {
  const { picker } = app
  if (picker?.kind !== 'files') return []
  const current = picker.items[picker.cursor]?.value
  if (picker.marks.size > 0) return [...picker.marks]
  return current === undefined ? [] : [current]
}
