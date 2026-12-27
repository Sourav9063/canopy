import type { EngineInterface, PromptBox } from 'claude-code'
import { LineInput } from '../editor/line-input.ts'
import type { FileFormat } from '../editor/text.ts'
import type { Vim } from '../editor/vim.ts'
import type { ColoredText } from '../io/highlight.ts'
import type { LineDiff } from '../scm/diff.ts'
import type { Change, RepoStatus } from '../scm/status.ts'
import type { DiffMeta } from '../view/diff-layout.ts'

export type Focus = 'prompt' | 'files' | 'scm' | 'commit' | 'picker' | 'view'

export type FileView = {
  kind: 'file'
  path: string
  vim: Vim
  format: FileFormat
  /** Version of the file on disk that `saved` holds, or 0 for a file not created yet. */
  version: number
  saved: string[]
  color: ColoredText
  left: number
  /** Difference between the committed text and the buffer, for the change marks. */
  gitDiff?: LineDiff
  head?: string[]
  /** The file changed on disk while the buffer had unsaved changes. */
  isConflicted: boolean
}

export type DiffSource = { type: 'change'; change: Change } | { type: 'replay'; turn: number; step: number }

export type DiffView = {
  kind: 'diff'
  path: string
  source: DiffSource
  label: string
  old: DiffSide
  new: DiffSide
  diff: LineDiff
  meta: DiffMeta[]
  /** One editor for unified, two (old, new) side by side. */
  vims: Vim[]
  side: number
  left: number
  isUnified?: boolean
  isFolded: boolean
}

export type DiffSide = { lines: string[]; format: FileFormat; color: ColoredText; isMissing: boolean; isLossy: boolean }

export type TextView = { kind: 'text'; title: string; vim: Vim; left: number }

export type View = FileView | DiffView | TextView

export type TreeRow = { path: string; name: string; depth: number; isDir: boolean; isOpen: boolean }

export type ReplayStep = { path: string; tool: string; before: string; after: string; isNew: boolean; agentId?: string }
export type ReplayTurn = { id: string; steps: ReplayStep[] }

export type Chip =
  | { kind: 'edit'; path: string; from: string; to: string }
  | { kind: 'text'; path: string; label: string; text: string }

export type PickerItem = {
  label: string
  detail: string
  value: string
  action: 'open' | 'switch' | 'track' | 'create'
  /** Where a text match starts in the file, and how long it is. */
  at?: { row: number; col: number; size: number }
  /** The line of a text match; a file above its lines has none. */
  line?: string
}
export type Picker = { kind: 'files' | 'branches' | 'text'; title: string; /** What a text search found, in words. */ summary: string; input: LineInput; items: PickerItem[]; cursor: number; top: number; /** The keys move through the results instead of typing. */ isListing: boolean; marks: Set<string> }

export type Confirm = { question: string; onYes: () => void; onNo?: () => void }

export type Options = { viewHeight: number; sidebarWidth: number; attachesEdits: boolean }

export type Discard = { path: string; backup?: string; /** Text on disk right after the discard; absent when the file was removed. */ after?: string }

/** The mod's one session: hooks read and change it, the drawing code only reads it. */
export const app = {
  options: { viewHeight: 70, sidebarWidth: 38, attachesEdits: true } as Options,
  cwd: '',
  focus: 'prompt' as Focus,
  /** The user's own draft, held while the mod has the keyboard. */
  draft: { text: '', cursor: 0 } as PromptBox,
  /** What the prompt box holds as far as the mod knows: the draft, or a stand-in while the user types elsewhere. */
  boxText: '',
  /** Whether typed characters reach the prompt box as text. In normal mode of Claude Code's Vim setting they are commands, which raise no `prompt.edit`. */
  isBoxInserting: true,
  isDraftHeld: false,
  /** A long paste waits in the prompt box, where only a submission reveals its text. */
  hasLongPaste: false,
  version: 1,
  isSidebarOpen: false,
  /** Claude Code docks a pane only in a wide enough terminal; elsewhere the sidebar shows above the prompt while in use. */
  sidebarSeat: 'pane' as 'pane' | 'band',
  isBandShown: false,
  /** Width of the terminal, 0 until the first drawing. */
  columns: 0,
  confirm: undefined as Confirm | undefined,
  notice: undefined as { text: string; isError: boolean } | undefined,
  hasLeader: false,
  /** Keys of an unfinished command outside the Vim engine, like `g` or `]`. */
  prefix: '',

  view: undefined as View | undefined,
  rowId: '',
  rowCount: 0,
  viewSize: { width: 80, height: 24 },
  lastPath: undefined as string | undefined,
  recent: [] as string[],

  tree: {
    entries: new Map<string, { name: string; isDir: boolean }[]>(),
    open: new Set<string>(),
    ignored: new Set<string>(),
    rows: [] as TreeRow[],
    cursor: 0,
    top: 0,
    marks: new Set<string>(),
    showsHidden: true,
    showsIgnored: true,
    index: [] as string[],
    search: undefined as LineInput | undefined,
    /** Matches of the last search, shown in place of the tree until Esc. */
    results: undefined as { query: string; paths: string[]; cursor: number; top: number } | undefined,
  },

  scm: {
    root: undefined as string | undefined,
    gitDir: '',
    status: undefined as RepoStatus | undefined,
    raw: '',
    letters: new Map<string, string>(),
    /** Folders holding changes: M when any file in them is modified, U when all are new. */
    changedDirs: new Map<string, 'M' | 'U'>(),
    /** The first row is a section title, so start on the first file. */
    cursor: 1,
    top: 0,
    marks: new Set<string>(),
    collapsed: new Set<string>(),
    search: undefined as LineInput | undefined,
    query: '',
    message: new LineInput(true),
    /** Focused button under the commit box; undefined while typing in the box. */
    button: undefined as number | undefined,
    busy: '',
    /** The message went to the prompt with a commit the user runs there. */
    isMessageHandedOver: false,
    discards: [] as Discard[],
  },

  picker: undefined as Picker | undefined,
  /** The last file search and text search, to go back to from anywhere until Esc ends them. */
  searches: {} as { files?: Picker; text?: Picker },
  pickerReturn: 'prompt' as Focus,

  chips: [] as Chip[],
  notes: [] as string[],

  replay: { turns: [] as ReplayTurn[], isPlaying: false, hasHint: false },
}

export type { EngineInterface }

/** Marks the screen as out of date; the drawing side picks the change up on its next pull. */
export function touch(): void {
  app.version++
}

export function activeVim(view: View): Vim {
  return view.kind === 'diff' ? view.vims[view.side] ?? view.vims[0]! : view.vim
}

/** Whether printable keys are text now, rather than commands. */
export function isTyping(): boolean {
  if (app.confirm) return false
  if (app.focus === 'commit') return app.scm.button === undefined
  if (app.focus === 'picker') return !app.picker?.isListing
  if (app.focus === 'files') return app.tree.search !== undefined
  if (app.focus === 'scm') return app.scm.search !== undefined
  return app.focus === 'view' && app.view !== undefined && activeVim(app.view).isTyping
}

/** Whether `n` and `N` in the list in use move through the view beside it. */
export function isPreviewing(): boolean {
  if (!app.view) return false
  return app.focus === 'files' || app.focus === 'scm' || (app.focus === 'picker' && app.picker?.kind !== 'branches')
}

export function isModified(view: FileView): boolean {
  const { lines } = view.vim
  if (lines === view.saved) return false
  if (lines.length !== view.saved.length) return true
  return lines.some((line, at) => line !== view.saved[at])
}
