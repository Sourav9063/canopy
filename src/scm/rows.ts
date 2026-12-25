import { app } from '../app/state.ts'
import type { Change, Section } from './status.ts'

export type ScmRow = { type: 'section'; section: Section; count: number } | { type: 'change'; change: Change }

export const SECTIONS: { id: Section; title: string }[] = [
  { id: 'conflicts', title: 'Conflicts' }, { id: 'staged', title: 'Staged' }, { id: 'changes', title: 'Changes' },
]

export function changesIn(section: Section): Change[] {
  const changes = app.scm.status?.changes.filter((c) => c.section === section) ?? []
  return changes.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }))
}

export function scmRows(): ScmRow[] {
  return SECTIONS.flatMap(({ id }) => {
    const changes = changesIn(id)
    if (changes.length === 0) return []
    const header: ScmRow = { type: 'section', section: id, count: changes.length }
    return [header, ...(app.scm.collapsed.has(id) ? [] : changes.map((change): ScmRow => ({ type: 'change', change })))]
  })
}

export function allChanges(): Change[] {
  return SECTIONS.flatMap(({ id }) => changesIn(id))
}
