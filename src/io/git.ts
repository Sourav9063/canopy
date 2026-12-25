import type { EngineInterface, ProcessRunResult } from 'claude-code'

const DEFAULT_TIMEOUT_MS = 30_000
/** Commit hooks and network transfers may take long. */
export const LONG_TIMEOUT_MS = 600_000

/** No prompt may take over the terminal Claude Code is drawing in. */
const NO_PROMPTS = { GIT_TERMINAL_PROMPT: '0', SSH_ASKPASS: '/usr/bin/false', SSH_ASKPASS_REQUIRE: 'force' }

export type GitOptions = { cwd: string; stdin?: string; timeoutMs?: number; isBackground?: boolean }

export class GitError extends Error {
  readonly output: string

  constructor(args: readonly string[], result: ProcessRunResult) {
    const output = `${result.stdout}\n${result.stderr}`.trim()
    const reason = result.stderr.trim().split('\n').find((line) => /^(fatal|error)/.test(line)) ?? output.split('\n')[0]
    super(reason || `git ${args[0]} failed with code ${result.exitCode}`)
    this.output = output
  }
}

/** Runs the user's git with literal paths, never through a shell. */
export async function runGit($: EngineInterface, args: readonly string[], options: GitOptions): Promise<ProcessRunResult> {
  return $.process.run(['git', '--literal-pathspecs', ...args], {
    cwd: options.cwd,
    env: options.isBackground ? { ...NO_PROMPTS, GIT_OPTIONAL_LOCKS: '0' } : NO_PROMPTS,
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    ...(options.stdin === undefined ? {} : { stdin: options.stdin }),
  })
}

export async function git($: EngineInterface, args: readonly string[], options: GitOptions): Promise<string> {
  const result = await runGit($, args, options)
  if (result.exitCode !== 0) throw new GitError(args, result)
  if (result.isStdoutTruncated) throw new Error(`git ${args[0]} returned more than Canopy can read`)
  return result.stdout
}
