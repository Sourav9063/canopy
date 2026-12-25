import type { EngineInterface } from 'claude-code'
import { createHighlighterCoreSync, type GrammarState, type HighlighterCore, type LanguageRegistration } from 'shiki/core'
import { createJavaScriptRawEngine } from 'shiki/engine/javascript'
import theme from 'shiki/themes/github-dark-default.mjs'
import typescriptLang from '../langs/typescript.ts'
import tsxLang from '../langs/tsx.ts'
import vueLang from '../langs/vue.ts'
import pythonLang from '../langs/python.ts'
import goLang from '../langs/go.ts'
import rustLang from '../langs/rust.ts'
import javaLang from '../langs/java.ts'
import kotlinLang from '../langs/kotlin.ts'
import swiftLang from '../langs/swift.ts'
import rubyLang from '../langs/ruby.ts'
import phpLang from '../langs/php.ts'
import cLang from '../langs/c.ts'
import csharpLang from '../langs/csharp.ts'
import luaLang from '../langs/lua.ts'
import cssLang from '../langs/css.ts'
import scssLang from '../langs/scss.ts'
import htmlLang from '../langs/html.ts'
import jsonLang from '../langs/json.ts'
import yamlLang from '../langs/yaml.ts'
import tomlLang from '../langs/toml.ts'
import markdownLang from '../langs/markdown.ts'
import shellLang from '../langs/shell.ts'
import sqlLang from '../langs/sql.ts'
import dockerLang from '../langs/docker.ts'
import { COLORS, type Run } from '../ui/paint.ts'

/** `files` lists the extensions, and whole names, each language claims. */
const LANGUAGES: { id: string; grammars: LanguageRegistration[]; files: string }[] = [
  { id: 'typescript', grammars: typescriptLang, files: 'ts mts cts' },
  { id: 'tsx', grammars: tsxLang, files: 'tsx js jsx mjs cjs' },
  { id: 'vue', grammars: vueLang, files: 'vue' },
  { id: 'python', grammars: pythonLang, files: 'py pyi' },
  { id: 'go', grammars: goLang, files: 'go' },
  { id: 'rust', grammars: rustLang, files: 'rs' },
  { id: 'java', grammars: javaLang, files: 'java' },
  { id: 'kotlin', grammars: kotlinLang, files: 'kt kts' },
  { id: 'swift', grammars: swiftLang, files: 'swift' },
  { id: 'ruby', grammars: rubyLang, files: 'rb rake gemspec Gemfile Rakefile' },
  { id: 'php', grammars: phpLang, files: 'php' },
  { id: 'c', grammars: cLang, files: 'c h cc cpp hpp cxx' },
  { id: 'csharp', grammars: csharpLang, files: 'cs' },
  { id: 'lua', grammars: luaLang, files: 'lua' },
  { id: 'css', grammars: cssLang, files: 'css' },
  { id: 'scss', grammars: scssLang, files: 'scss sass less' },
  { id: 'html', grammars: htmlLang, files: 'html htm svg xml' },
  { id: 'json', grammars: jsonLang, files: 'json jsonc json5 webmanifest' },
  { id: 'yaml', grammars: yamlLang, files: 'yml yaml' },
  { id: 'toml', grammars: tomlLang, files: 'toml' },
  { id: 'markdown', grammars: markdownLang, files: 'md mdx markdown' },
  { id: 'shellscript', grammars: shellLang, files: 'sh bash zsh fish .zshrc .bashrc' },
  { id: 'sql', grammars: sqlLang, files: 'sql' },
  { id: 'docker', grammars: dockerLang, files: 'dockerfile Dockerfile' },
]

/** How long highlighting may run before it lets waiting keys through. */
const SLICE_MS = 5
const MAX_LINE_LENGTH = 1000
const MAX_LINES = 20_000
const WARM_SAMPLE = 'export const a = f("x", 1) // note <b id="c"> # d: [e]'

let highlighter: HighlighterCore | undefined
const warmed = new Map<string, Promise<void>>()

/** Lines colored past the visible ones, so ordinary scrolling never shows plain text. */
const LINES_AHEAD = 200

/** A text with its colors, filled in from the top as highlighting catches up. */
export type ColoredText = {
  language: string | undefined
  /** May hold outdated runs past `states.length`: they look better than none while new ones are on the way. */
  colors: Run[][]
  /** Grammar state after each colored line; its length is how far the colors are correct. */
  states: (GrammarState | undefined)[]
  goal: number
  isRunning: boolean
}

export function coloredText(path: string): ColoredText {
  return { language: languageOf(path), colors: [], states: [], goal: 0, isRunning: false }
}

export function languageOf(path: string): string | undefined {
  const name = path.slice(path.lastIndexOf('/') + 1)
  const extension = name.slice(name.lastIndexOf('.') + 1).toLowerCase()
  return LANGUAGES.find((l) => l.files.split(' ').some((f) => f === name || f === extension))?.id
}

/** Colors of a line, unless they belong to a text it no longer holds. */
export function colorsAt(target: ColoredText, lines: readonly string[], row: number): readonly Run[] | undefined {
  const runs = target.colors[row]
  const length = runs?.reduce((sum, run) => sum + run[0].length, 0)
  return length === lines[row]?.length ? runs : undefined
}

export function outdateColors(target: ColoredText, from: number): void {
  target.states.length = Math.min(target.states.length, from)
}

/** Colors lines up to a little past `bottom`, in slices that let waiting keys through. */
export async function colorUpTo($: EngineInterface, target: ColoredText, getLines: () => readonly string[], bottom: number, onProgress: () => void): Promise<void> {
  target.goal = bottom + LINES_AHEAD
  const { language } = target
  if (!language || target.isRunning || target.states.length >= Math.min(target.goal, getLines().length, MAX_LINES)) return
  target.isRunning = true
  try {
    await warm($, language)
    let sliceStart = Date.now()
    while (target.states.length < Math.min(target.goal, getLines().length, MAX_LINES)) {
      colorNext(target, language, getLines())
      if (Date.now() - sliceStart < SLICE_MS) continue
      onProgress()
      await $.clock.sleep(0)
      sliceStart = Date.now()
    }
  } finally {
    target.isRunning = false
  }
  onProgress()
}

function colorNext(target: ColoredText, language: string, lines: readonly string[]): void {
  const row = target.states.length
  const line = lines[row] ?? ''
  const before = target.states[row - 1]
  if (!highlighter || line.length > MAX_LINE_LENGTH) {
    target.colors[row] = []
    target.states.push(before)
    return
  }
  const result = highlighter.codeToTokens(line, { lang: language, theme: 'github-dark-default', ...(before ? { grammarState: before } : {}) })
  target.colors[row] = (result.tokens[0] ?? []).map((token) => [token.content, token.color ?? COLORS.text] as const)
  target.states.push(result.grammarState)
}

function warm($: EngineInterface, language: string): Promise<void> {
  const known = warmed.get(language)
  if (known) return known
  const started = warmLanguage($, language)
  warmed.set(language, started)
  return started
}

/**
 * Compiles a language's patterns a few at a time. Left to the first use, they
 * compile together and hold up key presses for a fifth of a second.
 */
async function warmLanguage($: EngineInterface, language: string): Promise<void> {
  const grammars = LANGUAGES.find((l) => l.id === language)!.grammars
  let sliceStart = Date.now()
  for (const pattern of patternsIn(grammars)) {
    pattern.lastIndex = 0
    pattern.exec(WARM_SAMPLE)
    pattern.lastIndex = 0
    if (Date.now() - sliceStart < SLICE_MS) continue
    await $.clock.sleep(0)
    sliceStart = Date.now()
  }
  highlighter ??= createHighlighterCoreSync({ themes: [theme], langs: [], engine: createJavaScriptRawEngine() })
  highlighter.loadLanguageSync(grammars)
}

function patternsIn(root: unknown): RegExp[] {
  const seen = new Set<object>()
  const found: RegExp[] = []
  const stack: unknown[] = [root]
  while (stack.length > 0) {
    const value = stack.pop()
    if (typeof value !== 'object' || value === null || seen.has(value)) continue
    seen.add(value)
    if (value instanceof RegExp) found.push(value)
    else stack.push(...Object.values(value))
  }
  return found
}
