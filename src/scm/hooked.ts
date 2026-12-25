import { app, type EngineInterface } from '../app/state.ts'
import { git, LONG_TIMEOUT_MS, runGit } from '../io/git.ts'
import { joinPath } from '../io/paths.ts'
import { repoRoot } from './repo.ts'

const COMMIT_HOOKS = ['pre-commit', 'prepare-commit-msg', 'commit-msg', 'post-commit']
const HOOKS: Record<string, string[]> = {
  commit: COMMIT_HOOKS,
  push: ['pre-push'],
  pull: ['post-merge', 'post-checkout'],
  switch: ['post-checkout'],
}

/** The command is waiting at the prompt for the user instead of having run. */
export class HandedOver extends Error {}

/**
 * Runs a git command that may trigger the repository's own hooks.
 *
 * Claude Code turns those hooks off for commands a mod runs. Going ahead would
 * skip the user's checks without a word, so when such a hook exists the command
 * goes to the prompt, where the user runs it with everything in place.
 */
export async function runHooked($: EngineInterface, args: readonly string[]): Promise<string> {
  const wanted = HOOKS[args[0]!] ?? []
  const present = await installedHooks($)
  const hook = wanted.find((name) => present.has(name))
  if (hook === undefined) return git($, args, { cwd: repoRoot(), timeoutMs: LONG_TIMEOUT_MS })
  if (app.draft.text.trim() !== '') throw new Error(`This repository has a ${hook} hook, so this command must run from the prompt. Send or clear your draft first, then repeat.`)
  const inRepo = app.cwd === repoRoot() ? [] : ['-C', repoRoot()]
  const text = ['git', ...inRepo, ...args].map(shellQuote).join(' ')
  // A filled "!" stays plain text: only a typed one starts shell mode, and it must go first
  app.draft = { text, cursor: 0 }
  throw new HandedOver(`Your ${hook} hook must run from the prompt: press ! then Enter`)
}

async function installedHooks($: EngineInterface): Promise<Set<string>> {
  const cwd = repoRoot()
  const configured = await runGit($, ['config', '--show-scope', '--type=path', '--get-all', 'core.hooksPath'], { cwd })
  // The "command" scope is Claude Code's own override, not the user's setting
  const paths = configured.stdout.split('\n').filter((line) => line !== '' && !line.startsWith('command\t')).map((line) => line.slice(line.indexOf('\t') + 1))
  const own = paths.at(-1)
  const common = (await git($, ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd })).trim()
  const dir = own === undefined ? joinPath(common, 'hooks') : own.startsWith('/') ? own : joinPath(cwd, own)
  if (!(await $.fs.exists(dir))) return new Set()
  return new Set((await $.fs.list(dir)).map((entry) => entry.name))
}

function shellQuote(word: string): string {
  return /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`
}
