import { charClass } from '../editor/text.ts'

const START_BONUS = 8
const RUN_BONUS = 5
const BASENAME_BONUS = 4

/** Higher is better; undefined when the query's letters are not all present in order. */
export function fuzzyScore(query: string, path: string): number | undefined {
  const needle = query.toLowerCase().replace(/\s/g, '')
  const hay = path.toLowerCase()
  const baseAt = path.lastIndexOf('/') + 1
  // Prefer a match that fits the file name over one scattered across folders
  const inName = scoreFrom(needle, hay, path, baseAt)
  const anywhere = scoreFrom(needle, hay, path, 0)
  if (inName === undefined) return anywhere
  return Math.max(inName + needle.length * BASENAME_BONUS, anywhere ?? -Infinity)
}

function scoreFrom(needle: string, hay: string, path: string, from: number): number | undefined {
  let score = 0
  let at = from - 1
  for (const ch of needle) {
    const next = hay.indexOf(ch, at + 1)
    if (next < 0) return undefined
    if (next === at + 1) score += RUN_BONUS
    const before = path[next - 1]
    const isWordStart = before === undefined || charClass(before) !== 'word' || before === '_' || (/[a-z]/.test(before) && /[A-Z]/.test(path[next]!))
    if (isWordStart) score += START_BONUS
    at = next
  }
  return score - path.length / 20
}

export function rankPaths(query: string, paths: readonly string[], recent: readonly string[], limit: number): string[] {
  if (query.trim() === '') return [...new Set([...recent, ...paths])].slice(0, limit)
  const scored: { path: string; score: number }[] = []
  for (const path of paths) {
    const score = fuzzyScore(query, path)
    if (score === undefined) continue
    const recency = recent.indexOf(path)
    scored.push({ path, score: score + (recency < 0 ? 0 : 6 - recency / 4) })
  }
  return scored.sort((a, b) => b.score - a.score || a.path.length - b.path.length).slice(0, limit).map((s) => s.path)
}
