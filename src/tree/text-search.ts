import type { EngineInterface } from '../app/state.ts'
import { GitError, runGit } from '../io/git.ts'

export type TextMatch = { path: string; row: number; /** Where the first match of the line starts. */ col: number; text: string }
export type TextMatches = { matches: TextMatch[]; isCut: boolean }

const MAX_MATCHES = 1000
const MAX_MATCHES_PER_FILE = 100
const TIMEOUT_MS = 20_000
/** Exit code of git grep when nothing matches. */
const NOTHING_FOUND = 1

/** Case matters only when the query has a capital letter, as in the editor's own search. */
export function isCaseSensitive(query: string): boolean {
  return query !== query.toLowerCase()
}

/** Finds lines holding the query as plain text, leaving out ignored and binary files. */
export async function searchText($: EngineInterface, cwd: string, query: string, isRepo: boolean): Promise<TextMatches> {
  const scope = isRepo ? ['--untracked'] : ['--no-index', '--exclude-standard']
  const args = ['grep', '-n', '-I', '-z', '-F', '--no-color', '--no-column', '--no-full-name', `--max-count=${MAX_MATCHES_PER_FILE}`, ...(isCaseSensitive(query) ? [] : ['-i']), ...scope, '-e', query]
  const result = await runGit($, args, { cwd, isBackground: true, timeoutMs: TIMEOUT_MS })
  if (result.exitCode === NOTHING_FOUND) return { matches: [], isCut: false }
  if (result.exitCode !== 0 && !result.isStdoutTruncated) throw new GitError(args, result)
  return parseMatches(result.stdout, query, result.isStdoutTruncated === true)
}

/** Reads `path NUL line NUL text` lines; one cut off at the end is dropped. */
export function parseMatches(output: string, query: string, isTruncated: boolean): TextMatches {
  const lines = output.split('\n')
  // Either the empty rest after the last line break, or a line that was cut
  lines.pop()
  const needle = isCaseSensitive(query) ? query : query.toLowerCase()
  const matches = lines.slice(0, MAX_MATCHES).flatMap((line): TextMatch[] => {
    const [path, number, ...rest] = line.split('\0')
    const row = Number(number) - 1
    if (!path || !Number.isInteger(row) || row < 0) return []
    const text = rest.join('\0').replace(/\r$/, '')
    const at = (isCaseSensitive(query) ? text : text.toLowerCase()).indexOf(needle)
    return [{ path, row, col: Math.max(0, at), text }]
  })
  return { matches, isCut: isTruncated || lines.length > MAX_MATCHES }
}
