export type Section = 'conflicts' | 'staged' | 'changes'

export type Change = {
  section: Section
  /** Path relative to the repository root. */
  path: string
  /** Where a renamed or copied file came from. */
  origPath?: string
  /** M, A, D, R, C, T, U (untracked) or ! (conflict). */
  letter: string
}

export type RepoStatus = {
  branch: string
  isDetached: boolean
  upstream?: string
  ahead: number
  behind: number
  /** Changes whenever the staged content does, so a commit can prove it matches the screen. */
  stagedKey: string
  changes: Change[]
}

/** Parses `git status --porcelain=v2 --branch -z`. */
export function parseStatus(output: string): RepoStatus {
  const status: RepoStatus = { branch: '', isDetached: false, ahead: 0, behind: 0, stagedKey: '', changes: [] }
  const records = output.split('\0')
  for (let i = 0; i < records.length; i++) {
    const record = records[i]!
    if (record.startsWith('# ')) readHeader(status, record)
    else if (record.startsWith('? ')) status.changes.push({ section: 'changes', path: record.slice(2), letter: 'U' })
    else if (record.startsWith('u ')) status.changes.push({ section: 'conflicts', path: fieldsAfter(record, 10), letter: '!' })
    else if (record.startsWith('1 ') || record.startsWith('2 ')) {
      const isRename = record.startsWith('2 ')
      const path = fieldsAfter(record, isRename ? 9 : 8)
      const origPath = isRename ? records[++i] : undefined
      const [index, worktree] = [record[2]!, record[3]!]
      if (index !== '.') status.stagedKey += `${record.split(' ')[7]} ${path}\0`
      if (index !== '.') status.changes.push({ section: 'staged', path, letter: index, ...(origPath && 'RC'.includes(index) ? { origPath } : {}) })
      if (worktree !== '.') status.changes.push({ section: 'changes', path, letter: worktree, ...(origPath && 'RC'.includes(worktree) ? { origPath } : {}) })
    }
  }
  return status
}

function readHeader(status: RepoStatus, record: string): void {
  const [, name, ...rest] = record.split(' ')
  const value = rest.join(' ')
  if (name === 'branch.head') {
    status.isDetached = value === '(detached)'
    status.branch = status.isDetached ? 'detached' : value
  } else if (name === 'branch.upstream') status.upstream = value
  else if (name === 'branch.ab') {
    status.ahead = Number(rest[0]?.slice(1) ?? 0)
    status.behind = Number(rest[1]?.slice(1) ?? 0)
  }
}

/** The path is the last field and may itself contain spaces. */
function fieldsAfter(record: string, count: number): string {
  let at = 0
  for (let n = 0; n < count; n++) at = record.indexOf(' ', at) + 1
  return record.slice(at)
}
