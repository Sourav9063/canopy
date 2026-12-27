# Canopy: a Vim File Explorer and Editor Mod for Claude Code

Status: Tasks 1-12 built on 2026-12-25 and passing in an emulated terminal; see [Verification results](#verification-results). The user is testing in the VS Code terminal. Restyled after the first round (no gray surfaces, VS Code borders and colors) and search results became a list with `j` `k` `a` `m`. Public since 2026-12-25 at [Sourav9063/canopy](https://github.com/Sourav9063/canopy), which is also its marketplace; installing from there was tested. Not independently reviewed, and not submitted to Anthropic's directory.

Next step: the user tests with `claude --plugin-dir ./plugin` and reports what to fix. Then Task 13.

`canopy` is a working name. A published plugin name is permanent, so Q1 must close before Task 13.

## Goal

A Claude Code mod that puts a file tree on the right and opens files in a Vim-style editor over the top 70% of the transcript. Anything the user points at or changes reaches Claude without copy and paste. The prompt stays visible and usable throughout.

```text
┌ src/auth/session.ts ● ──────────── ts  12:8 ┐┌ FILES ────────────────┐
│  9  export async function refresh(id) {     ││ ▾  src                │
│ 10    const s = await store.get(id)         ││   ▾  auth             │
│ 11 ┃  if (!s) return null                   ││     ● session.ts    M │
│ 12 ┃  return rotate(s)                      ││       token.ts        │
│ 13  }                                       ││   ▸  db               │
│ V-LINE  2 lines   S-Enter add   Spc Esc close││ ▸  tests              │
├─────────────────────────────────────────────┤│                       │
│ (transcript tail, about 30%)                ││                       │
│ + session.ts#L11-12   ± session.ts +4 -2    ││ / search   ? keys     │
│ > explain why this returns null█            ││                       │
└─────────────────────────────────────────────┘└───────────────────────┘
```

### Acceptance criteria

Requested:

1. With the prompt focused, `Space Space e` focuses the tree, opening it first if needed. The two spaces do not remain in the draft, and the rest of the draft is unchanged.
2. The tree docks on the right and shows nested folders with expand markers, indent guides, file icons and a highlighted cursor row.
3. In the tree, `h j k l` navigate, `/` searches files, and `n` / `N` move between matches. (Extended 2026-12-25 at the user's request: matches are a list where `j` / `k` move, `a` adds and `m` marks.)
4. `Shift+Enter` on a tree file inserts `@<path>` at the prompt cursor and keeps the existing draft.
5. `Enter` on a file opens it over the top 70% of the transcript area, in GitHub Dark Default colors on a `#000000` background, with syntax highlighting. (Background changed from the theme's `#0d1117` at the user's request, 2026-12-25.)
6. The viewer supports Vim motions and `v`, `V` and `Ctrl+V` selection. `Shift+Enter` on a selection adds it to the message.
7. `Space Esc` closes the file. It never discards unsaved changes silently.
8. A file edited and saved in the viewer has its diff added to the next message automatically, exactly once. The user can see and remove it before sending.
9. `Space` is the leader key in the tree and the viewer. Extra spaces there do nothing; `Space o` returns to the last open file.
10. The mod installs from a marketplace and passes `claude plugin validate --profile directory --strict`.

Requested 2026-12-25, from Replay Theater:

16. After a turn in which Claude edited files, a one-line hint shows the number of edits and the key that opens the replay. The replay steps through those edits one diff at a time, forward and back, with a step counter and timeline.
17. The replay shows only edits that succeeded, never blocks or changes a tool call, and stays available until a later turn edits files.

Requested 2026-12-25, Source Control and diff viewer:

18. `Space Space s` from the prompt, or `Space s` from any Canopy view, focuses Source Control and opens it if needed. The draft is unchanged.
19. It lists staged changes, unstaged changes and merge conflicts, with a status letter for each file, and updates within 2 seconds of a change by anyone.
20. `Enter` on a file opens its diff in the 70% window, old on the left and new on the right, in the same colors and with syntax highlighting. Under 100 columns it shows a unified diff.
21. In the diff, motions, `v` / `V` / `Ctrl+V` and `Shift+Enter` work as in the file viewer, on either side.
22. The section has a commit message box, a Commit button and a branch button, like VS Code. All three work from the keyboard and by mouse.
23. The branch button opens a searchable list that switches to a branch or creates one.

Safety rules for the same feature:

24. Nothing is discarded without confirmation, and the last discard can be undone.
25. A commit contains exactly the staged changes that were on screen when it was confirmed.
26. Canopy never force-pushes, skips commit hooks, or changes Git configuration.

Added to make the requested features safe and usable:

11. No typed or pasted character is lost, reordered or sent to the wrong place, including fast typing and key repeat.
12. A save never overwrites a change made on disk since the file was read.
13. Content of a file that the user's `Read` deny rules cover is never sent to Claude by this mod.
14. Permission prompts, questions and menus keep the keyboard while they show; the open file and cursor return afterwards.
15. Cursor movement in a 5,000-line file draws within 50 ms of the key press at the 95th percentile.

Out of scope for v1: LSP features, multiple splits, Vimscript, macros, remote files, and drawing in Desktop or the VS Code chat panel. Outside a fullscreen terminal the mod says why it cannot draw.

## What the platform allows

Read on 2026-12-25 from the [mods docs](https://code.claude.com/docs/en/plugins/mods/overview) and the [type declarations](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts) on `main`. The names `ui.key`, `prompt.edit`, `floatRows` and `ifVersion` also appear in the installed 2.1.358 binary. Nothing here has been run yet.

| Fact | Consequence |
| --- | --- |
| A docked `Pane` sits right of the transcript, at 24 columns up to 45% of the width, in a fullscreen terminal of 110+ columns | The tree is a docked pane |
| Several panes in one seat become tabs, not splits | The viewer cannot be a second pane beside the tree |
| A `BesidePrompt` cell may float an absolute `Box` over the transcript, within `floatRows` and `floatColumns`. It takes no room at width 0 | Too small in practice (8x40), so not used. See [Spike results](#spike-results) |
| A `BesidePrompt` cell holds only `Box`, `Text` and `Client`, and never has the keyboard | No built-in `Code` element or `Input` in the viewer: the mod highlights text and handles keys itself |
| `ui.key` fires for keys at the `Prompt` and in panes before anything handles them. Returning `{}` takes the key. All hooks share 50 ms | Modal keys are possible while the prompt keeps real focus |
| `ui.key` is not raised for pastes or for keys read in one burst. `prompt.edit` carries those at the prompt, and can consume them | Both events must feed the editor, or fast typing leaks into the draft |
| `ui.key` is not raised under a permission prompt, question, menu or search | Criterion 14 comes mostly for free |
| A `placement: "full"` pane loses its seat on `Esc`, and its `Client` never receives `Esc` | Rejected for the viewer: Vim needs `Esc` |
| `ui.render` redraws are limited to 10 a second at this site, 30 for a visible pane | Too slow for a cursor, so the viewer needs the faster path in D4 |
| A `ui.message` hook may answer `{ props }` to update a `Client` without `ui.render` | Basis of D4 |
| `$.prompt.fill({ mode: "insert" })` writes at the cursor; `prompt.submit` accepts `context` that Claude reads and the user does not see | References go in the draft; diffs go in `context` |
| `$.fs.write` takes `ifVersion` and writes only if the file is unchanged | Basis of criterion 12 |
| Mods API has no file watcher in the declarations read | Poll open files and visible folders |
| A module file may be 1 MiB, the whole module 8 MiB; no Node or DOM | Dependencies are bundled as plain JavaScript |

## Spike results

Claude Code 2.1.358 in an emulated 160x45 terminal, with an offline test configuration and a fake local model. Not yet tried in a real terminal. Code: `spike/`, throwaway.

| Item | Result | Evidence |
| --- | --- | --- |
| 0a. Float over the top 70% | **Fail** | `floatRows` was 8 and `floatColumns` 40 at both 160x45 and 220x70 |
| 0a. Fallback: transcript row (`$.ui.place`) | **Pass** | 31 of 45 rows, full transcript width, beside the docked tree. A fresh row can be placed at the end after each turn |
| 0a. Fallback: band above the prompt | Too small | 15 of 45 rows |
| 0b. Keys reach the mod | **Pass, except `Ctrl+D`** | `Esc`, `Space`, `Shift+Enter` (both encodings), `Ctrl+V`, `Ctrl+R`, `Ctrl+F`, `Ctrl+B` arrive. `Ctrl+D` never does |
| 0b. Input stays in order | **Pass at typing speed, fail under stress** | 2 of 2 runs intact at 30-120 ms per key. 1 of 2 intact at 0-30 ms with mixed groups, `Enter`, `Backspace` and pastes |
| 0c. Drawing speed | **Pass** | 150 cursor moves in a 5,000-line file: median 23 ms, 95th percentile 40 ms, maximum 67 ms |
| 0d. Shiki runs in a mod | **Pass with warm-up** | Unprepared, one line blocked for 204 ms. Compiling 515 patterns in slices first (1.1 s in the background, longest slice 47 ms) cut the longest line to 9 ms |
| 0e. `Read` deny rules visible | **Pass** | `$.tool.check` returned `deny` for `.env` and `allow` for another file |
| 0f. Failed and denied edits distinguishable | **Pass** | Both return `isError: true`; a successful edit has none |
| Permission prompt over an open file | **Pass** | The prompt took the keys and the file view returned afterwards |

What the input tests taught:

- `ui.key` and `prompt.edit` are delivered separately and can swap. Printable keys must use `prompt.edit` only.
- Keys read together arrive as one net change to the draft, so insert mode needs a stand-in draft and must apply deletions too. The user's draft is saved and restored on `Esc`.
- **`Enter` grouped with other keys submits the prompt.** While the editor has focus, a `prompt.submit` hook must drop the submission and treat it as a new line. Without it, the user's draft could be sent by accident.
- Under stress the prompt box briefly showed typed text in about a third of the sampled frames.

## Verification results

2026-12-25, Claude Code 2.1.358, `./test/e2e/run.sh` plus unit tests, in an emulated 160x45 terminal with temporary repositories and a local stand-in model.

- Unit tests: 13 of 13. The Vim engine differs from Neovim in 15 of 400 random key sequences (block selection past a short line's end; `dw`, `daw` and `J` around blank lines).
- End to end: files, editing, saving, conflicts with disk changes, chips and what the model receives, replay, staging by change and by line, discard and undo, commit, branches, stash and switch, push to a local remote, merge conflicts, permission prompts, mouse, and a 100-column window.
- Cursor movement in a 5,000-line file: median 26 ms, 95th percentile 36-45 ms, maximum 137 ms. Idle cost: not measurable above Claude Code's own.
- Not covered: a real terminal, Linux, Windows, tmux, submodules, pull, fetch, commit signing, and drafting a message with a real model.

What building it taught:

- Claude Code runs `git` for mods with the repository's hooks turned off, so a commit would silently skip them. See D14.
- Below 110 columns a pane sits above the prompt permanently, so Canopy draws its sidebar in the band above the prompt instead, only while it is in use.
- Pastes over two line breaks or about 800 characters reach a mod only when submitted. Canopy asks for one `Enter` and takes the text from the submission.
- A drawing may send one message per frame, and a later one replaces it. Clicks are repeated until handled.
- Claude Code sent 256 colors in the emulator, where tinted dark grays turn teal. Dark surfaces are neutral grays.

## Decisions

- **D1. Tree in a docked pane, viewer in a transcript row.** Replaced the float on 2026-12-25 after 0a failed. The row is 70% of the terminal height and sits directly above the prompt when opened; new messages push it up, and a fresh row returns it to view after each turn. Closed rows shrink to nothing. Accepted by the user on 2026-12-25 (Q5). Under 110 columns the sidebar shows above the prompt while in use.
- **D2. The prompt keeps engine focus; the mod tracks its own focus** (`prompt`, `tree`, `viewer`). One pure function, `(state, key) => { state, effects }`, handles keys from both `ui.key` (special keys) and `prompt.edit` (all printable keys and pastes). If a click moves real focus to the pane, the same function handles its keys.
- **D3. Key handling does no I/O.** The reducer runs synchronously inside the 50 ms budget. File, git and highlighting work runs afterwards as effects.
- **D4. The viewer is a `Client` that pulls frames.** While open, it posts a small poll on its frame clock, and the `ui.message` hook returns new `props` only when the state version changed. Props carry the visible rows only, already split into colored runs.
- **D5. Highlighting uses Shiki** with its JavaScript regex engine and `github-dark-default` theme, bundled with a chosen set of precompiled grammars, each warmed up in slices before first use. Visible lines go first; other lines follow in slices. Plain text shows until colors are ready.
- **D6. References are visible; edits are context.** Files and line selections become `@path#L11-12` in the draft. Saved edits become a unified diff in `prompt.submit` `context`, shown as a removable chip above the prompt.
- **D7. Only edits saved in the viewer count as user edits.** Changes by Claude, git or another editor reload the buffer and are never reported as the user's.
- **D8. Implemented as strict TypeScript, built with esbuild, in its own repository**, [Sourav9063/canopy](https://github.com/Sourav9063/canopy) (confirmed 2026-12-25).
- **D9. Minimum Claude Code version is 2.1.333**, where `ui.key` arrived. Raise it if the spike finds a later dependency.
- **D10. Replay reuses the viewer.** It is a read-only mode of the same transcript row, with the same highlighting, colors and scrolling, not a second pane. See [Replay](#replay).

- **D11. Source Control sits at the bottom of the file sidebar, both always visible.** Confirmed by the user on 2026-12-25 (Q6); it replaced switching between the two. The focused one gets more room, and a sidebar under 22 rows shows only the one in use.
- **D12. Git does the work.** Canopy runs the user's `git` for status, staging and commits. It computes diffs and partial staging itself, from the exact staged text, and writes the result to the index as a new object. This replaced patches on 2026-12-25: it cannot be rejected, and it stops if the staged version changed. Files with a Git filter (such as LFS) and files that are not UTF-8 are staged whole.
- **D13. The commit box uses the same typing path as insert mode**, not Claude Code's `Input`, whose focus needs an empty prompt. Changed 2026-12-25.
- **D14. Commands that would trigger a repository hook go to the prompt**, where the user runs them with `!` and `Enter`. Working around the restriction from inside the mod was rejected: it exists to protect users from hooks in untrusted repositories.

### Rejected alternatives

| Alternative | Why not |
| --- | --- |
| Full-window pane holding tree and editor | `Esc` leaves the seat, and the prompt is hidden |
| Viewer in the band above the prompt | The bottom area is capped at half the terminal, prompt included; it cannot reach 70% |
| Viewer in the docked pane | At most 45% width, and it would replace the tree |
| Embedding real Neovim | No terminal-emulator element; would need a full screen parser. Possible v2 |
| Putting diffs in the draft as text | Buries the user's message; long diffs make the prompt hard to edit |

## Interaction design

### Keys

`Shift+Enter` needs terminal support. In VS Code, `/terminal-setup` installs it. `Alt+Enter` and `a` do the same thing in normal and visual mode, so no terminal is left out.

| Where | Key | Action |
| --- | --- | --- |
| Prompt | `Space Space e` | Focus the tree |
| Prompt | `Space Space f` / `Space Space Space` | Fuzzy file finder / return to the last open file |
| Tree | `j` `k`, `gg` `G`, `Ctrl+F` `Ctrl+B` | Move |
| Tree | `l` / `h` | Expand or enter / collapse or go to parent |
| Every list | `Enter` or click, then `Enter` or double click | Preview with the keyboard still in the list, then go into it |
| Every list | `o` | Go straight into the file |
| Every list | `n` / `N` with a preview open | Next / previous change in a diff, half a page in a file |
| Tree | `Enter` | Preview file, or toggle folder |
| Tree | `Shift+Enter` | Insert `@path`; folders insert `@dir/` |
| Tree | `m`, then `Shift+Enter` | Mark several files, then insert them all |
| Tree | `/`, then `n` / `N` | Search, next, previous |
| Tree | `]g` / `[g` | Next / previous git-changed file |
| Tree | `H`, `I`, `R`, `y` | Toggle hidden, toggle ignored, refresh, copy path |
| Tree | `Esc` or `q` | Back to the prompt, tree stays open |
| Viewer | Motions | `h j k l w b e 0 ^ $ gg G { } % f t ; , H M L zz Ctrl+F Ctrl+B Space d Space u`, with counts |
| Viewer | `/ ? n N *` | Search in file |
| Viewer | `v V Ctrl+V o`, `iw i" i( ip` and `a` forms | Select |
| Viewer | `Shift+Enter` | Add the selection, or the current line, to the message |
| Viewer | `i a I A o O x r s c d y p J > < . u Ctrl+R` | Edit |
| Viewer | `:w :q :q! :wq :e! :42`, `Space w` | Commands |
| Viewer | `]c` / `[c` | Next / previous changed hunk |
| Viewer | `Space a` | Add the whole file as `@path` |
| Viewer | `Space e` / `Space p` | Focus tree / focus prompt, file stays open |
| Viewer | `Space Esc` | Close the file |
| Prompt | `Space Space r` | Open the replay of Claude's last edits |
| Tree, viewer | `Space r` | Same |
| Replay | `n` or `l` / `N` or `h` | Next / previous step |
| Replay | `gg` / `G` / `3G` | First / last / third step |
| Replay | `]f` / `[f` | Next / previous file |
| Replay | `[t` / `]t` | Earlier / later turn |
| Replay | `j` `k` `Ctrl+F` `Ctrl+B` | Scroll the diff |
| Replay | `P` | Play or pause automatic stepping |
| Replay | `f` | Switch between changed lines and the whole file |
| Replay | `Enter` | Open the file in the viewer at this change |
| Replay | `Shift+Enter` | Add this change to the message |
| Replay | `q`, `c`, `Esc` or `Space Esc` | Close the replay |
| Tree, viewer, replay | `Space ?` | Key help. The key bar also lists continuations after `Space` |

`Ctrl+D` cannot be used: Claude Code keeps it for exiting. `Space d` and `Space u` move half a page instead.

### Replay

Based on the [Replay Theater](https://github.com/anthropics/claude-code-playground/tree/main/claude-code/mods/replay-theater) sample mod. It keeps that mod's `n`, `p`, `c` and `Esc` keys.

```text
┌ REPLAY  step 2 of 5 ─────────── src/auth/session.ts ┐
│  1  [2]  3   4   5                      Edit  +2 -1 │
│ 10     const s = await store.get(id)                │
│ 11  -  if (!s) return null                          │
│ 11  +  if (!s) throw new SessionError(id)           │
│ 12  +  audit(id)                                    │
│ n next  p prev  P play  Enter open  S-Enter add  q  │
└─────────────────────────────────────────────────────┘
```

- **Recording.** A `tool.call` hook for `Edit`, `Write` and `MultiEdit` takes the file text before the call, always passes the call on with `next(e)`, then records the change from the result. `turn.start` and `turn.complete` group changes by turn.
- **Hint.** `▶ 5 edits by Claude  Spc Spc r` appears in the band above the prompt when the turn ends. The replay never opens by itself.
- **Commands.** `/replay` opens it too. If another mod already owns that name, only `/canopy replay` is registered.
- **Improvements over the sample:**
  - Denied and failed edits are left out; the sample records them.
  - Real file line numbers, syntax colors and full scrolling replace its 12-line limit.
  - Subagent edits are labeled with the agent.
  - Earlier turns stay available: up to 20 turns or 8 MiB in memory, oldest dropped first.
- **Limits.** Files changed through `Bash` are not recorded, and the hint says so when git shows changes the replay lacks. History ends with the session.
- **Privacy.** `Shift+Enter` follows the same deny-rule check as every other attachment.
- **License.** The sample is Apache-2.0. Write this from the described behavior; if any of its code is copied, keep its license and notice.

### Source Control

```text
┌ token.ts  Changes ──────────────────────────────── 2 of 3 ┐┌ SOURCE CONTROL ────────────┐
│ 21  const t = read(id)        │ 21  const t = read(id)    ││ ⎇ feature/auth ▾   ↑2 ↓1   │
│ 22 -if (!t) return null       │ 22 +if (!t) {             ││ ┌ Message ───────────────┐ │
│                               │ 23 +  throw new Expired() ││ │ Reject expired tokens  │ │
│                               │ 24 +}                     ││ └────────────────────────┘ │
│ 23  return t.value            │ 25  return t.value        ││ [ Commit ] [ Commit+Push ] │
│                                                           ││ ▾ Staged 1                 │
│ s stage hunk  ]c next  ]f file  S-Enter add  t unified    ││   session.ts  src/auth   M │
├───────────────────────────────────────────────────────────┤│ ▾ Changes 2                │
│ (transcript tail)                                         ││ ❯ token.ts    src/auth   M │
│ > why throw here?█                                        ││   notes.md               U │
└───────────────────────────────────────────────────────────┘└────────────────────────────┘
```

| Where | Key | Action |
| --- | --- | --- |
| Prompt / any Canopy view | `Space Space s` / `Space s` | Focus Source Control |
| Prompt / any Canopy view | `Space Space e` / `Space e` | Back to Files in the same sidebar |
| Changes | `j` `k` `gg` `G`, `{` `}` | Move by file, by section |
| Changes | `Enter` or `l` | Preview the diff, again to go into it |
| Changes | `o` | Open the file in the editor |
| Changes | `s` | Stage or unstage the file, the marked files, or the section |
| Changes | `S` / `U` | Stage all / unstage all |
| Changes | `x` | Discard, after `y` to confirm |
| Changes | `u` | Undo the last discard |
| Changes | `m`, `/`, `n`, `N` | Mark, search, next, previous |
| Changes | `Shift+Enter` | Insert `@path`; a deleted file attaches its diff instead |
| Changes | `Space a` | Attach the file's diff to the message |
| Changes | `c` | Focus the commit box |
| Changes | `gc` | Press Commit |
| Changes | `b` | Open the branch list |
| Changes | `gp` / `gl` / `gf` | Push / pull / fetch |
| Changes | `Esc` or `q` | Back to the prompt |
| Commit box | `Enter`, then `Enter` | Move to the Commit button, then commit |
| Commit box | `Shift+Enter` | New line |
| Commit box | `Tab` / `Esc` | Next button / back to the list, message kept |
| Branch list | Type, `Up` `Down`, `Enter`, `Esc` | Filter, move, switch, cancel. An unknown name offers "Create branch" |
| Diff | All viewer motions and `/` | Move and search |
| Diff | `Tab` or `Ctrl+W h` / `Ctrl+W l` | Switch side |
| Diff | `]c` / `[c`, `]f` / `[f` | Next / previous change, next / previous file |
| Diff | `s` / `x` | Stage or unstage / discard the change, or only the selected lines |
| Diff | `v V Ctrl+V`, `Shift+Enter` | Select, add to the message |
| Diff | `t` / `f` | Side by side or unified / whole file or changes only |
| Diff | `Enter` | Edit the file at this line |
| Diff | `q` or `Space Esc` | Close |

`Shift+Enter` keeps its meaning everywhere except in the commit box, where the user is typing text.

Behavior:

- **What gets added from a diff.** Lines on the new side of an unstaged change insert `@path#L22-24`. Old-side lines and staged versions are not what is on disk, so they attach as exact text labeled with their version.
- **Nothing staged.** Commit asks `Stage all 2 changes and commit? y / n`.
- **Commit confirmed against what was shown.** Status refreshes first. If the staged content changed since it was drawn, for example because Claude staged a file, the new list shows and the user confirms again.
- **Commit hooks.** When a hook applies, the command goes to the prompt for the user to run (D14). Other failures open their output in the 70% window, with the message kept.
- **Switching branches.** If uncommitted changes block the switch, offer `Stash and switch` or cancel. Never switch while the editor has unsaved changes.
- **Push and pull.** Push offers to set the upstream for a new branch. Pull is fast-forward only; otherwise it explains the state and stops. Credential prompts are disabled so nothing hangs.
- **Conflicts.** They are listed first. `Enter` opens the file at its first conflict marker; `s` marks it resolved. A three-way merge editor is out of scope for v1.
- **Keeping Claude up to date.** After a commit, discard, stash or branch switch made here, the next message carries one line of context, such as `The user committed 2 files as abc1234 on feature/auth`.
- **Draft a commit message.** `Space g` in this section asks the model for a message from the staged diff. It runs only on that key, says it uses the account's usage, leaves out denied files, and never commits by itself.

Git safety:

- Pass arguments as lists, never through a shell. Use `--` before paths, literal path matching, and NUL-separated output.
- Use `GIT_OPTIONAL_LOCKS=0` for background status, and turn off external diff and text-conversion programs.
- Before a discard, copy the file into `.git/canopy/discarded` so `u` can restore it, including untracked files.
- If `index.lock` exists, retry briefly, then report it. Never delete it.
- Every attached diff passes the `Read` deny check. Denied files are listed, but their content is never attached.

### Rules that need care

- **Leader at the prompt.** `Space Space e` also occurs in normal typing after a sentence. It triggers on an empty draft, or when each key follows within 400 ms and the text before the spaces does not end in `.`, `!`, `?` or `:`. On trigger, only those two spaces are removed. The timing and keys are configurable.
- **Vim mode in the prompt.** Users with `editorMode: vim` keep their normal mode. The sequence must work from both modes without moving the cursor.
- **Selections.** Whole-line selections of a saved file insert `@path#L11-12`. Partial-line, block or unsaved selections attach the exact text as context with a chip, because a line reference would misstate them.
- **Closing with unsaved changes.** The key bar asks `Save changes? y / n / Esc`.
- **Claude edits the open file.** A clean buffer reloads, keeps its position and briefly marks changed lines. A modified buffer shows a conflict bar: keep mine, load theirs, or view the diff.
- **Focus is always visible.** The focused area has a blue border, and the key bar names the mode.

### Visual design

GitHub Dark Default on a pure black background, used in both areas regardless of the Claude Code theme:

| Role | Color | Role | Color |
| --- | --- | --- | --- |
| Background | `#000000` | Keyword | `#ff7b72` |
| Text | `#e6edf3` | String | `#a5d6ff` |
| Muted, comments | `#8b949e` | Constant | `#79c0ff` |
| Line numbers | `#6e7681` | Function | `#d2a8ff` |
| Focus border | `#1f6feb` | Tag | `#7ee787` |
| Added | `#3fb950` | Variable, modified | `#ffa657`, `#d29922` |

Take final values from the Shiki theme rather than this table, except the background: override the theme's `#0d1117` with `#000000`. Icons default to plain Unicode; Nerd Font icons are an option because a missing font draws broken glyphs.

## What Claude receives

On submit, pending edits become one `context` entry per file:

```text
The user edited src/auth/session.ts in the Canopy editor and saved it.
The file on disk already has this change. Do not reapply it.
<unified diff from the version first opened, or last sent, to the version saved>
```

- **Once only.** Clear an edit after `next(e)` resolves without a `drop`. If the prompt is refused, keep it.
- **Net change.** Several saves of one file merge into one diff. A change that is undone disappears.
- **Size.** Over 400 changed lines, send the path and changed line ranges and ask Claude to read the file.
- **Slash commands.** Keep edits pending for the next ordinary prompt.
- **Deny rules.** Before attaching text, call `$.tool.check` for `Read` on that path. On `deny`, attach nothing and say so. `.env` files are viewable but never attached.
- **Untrusted names.** File names and contents are data: strip control characters before drawing, and quote paths containing spaces or special characters.

## Structure

```text
canopy/
  plugin/          what users install: manifest, README and the built modules
  src/
    register.ts    event wiring
    app/           state, keys, focus, attachments, the submit context
    editor/        pure: Vim engine, text format, small text fields
    tree/          folders, search, fuzzy ranking
    scm/           status, diffs, staging, commit, branches, hook hand-over
    replay/        edit recorder and player
    view/          file, diff and row placement
    io/            git runner, paths, highlighting
    ui/            drawing: both frames, and the Client that shows them
  test/            unit tests; test/e2e drives the real Claude Code
```

Options (`userConfig`): viewer height, sidebar width, attach edits automatically (default on).

## Tasks

Each task ends with its checkpoint passing. Task 0 decides whether D1, D2, D4 and D5 stand.

- [ ] **0. Spike, throwaway code.** Done in an emulated terminal; the real-terminal check remains. In the user's VS Code terminal and one other terminal, prove:
  - a. A `BesidePrompt` float covers the top 70% beside a docked pane, with an opaque background, and is not cut by either.
  - b. `ui.key` takes `Esc`, `Space`, `Shift+Enter` and letters at the prompt; a pasted paragraph and held-down `j` arrive in order through `ui.key` plus `prompt.edit`.
  - c. The D4 pull path updates a 120x40 view within 50 ms at the 95th percentile.
  - d. Bundled Shiki loads and highlights 100 lines without delaying a key hook.
  - e. `$.tool.check` reports a `Read` deny rule.
  - f. A `tool.call` hook can tell a successful edit from a denied or failed one after `next(e)`.
  - Checkpoint: a results table in this plan with pass, fail or fallback for each item. Any failure returns to the user before Task 1.
- [x] **1. Skeleton.** Repository, build, types, `claude plugin validate`, test run in CI, and a `/canopy` command that opens and closes the tree. Checkpoint: validate and tests pass from a clean clone.
- [x] **2. Tree.** Lazy folder loading, ignore rules through `git ls-files`, git status marks, icons, navigation, narrow-terminal fallback. Checkpoint: criteria 2 and the `hjkl` part of 3; a repository of 50,000 files opens without a visible stall.
- [x] **3. Prompt integration.** Leader sequence, `Shift+Enter` references, marks, key bar. Checkpoint: criteria 1, 4 and 9, including drafts in Vim mode and sentences with double spaces.
- [x] **4. Search and finder.** `/`, `n`, `N`, `p`, fuzzy finder ranked by recency. Checkpoint: criterion 3.
- [x] **5. Viewer, read-only.** Float, scrolling, highlighting, motions, in-file search, close. Checkpoint: criteria 5, 14 and 15, and `Space Esc` on an unmodified file.
- [x] **6. Selection.** Visual modes, text objects, line references and exact-text attachments with chips. Checkpoint: criteria 6 and 13.
- [x] **7. Editing.** Insert mode, operators, undo, repeat, save with `ifVersion`, conflict bar. Checkpoint: criteria 7, 11 and 12, using scripted key sequences compared with real Vim output.
- [x] **8. Edit context.** Diffs, chips, submit hook, external-change handling. Checkpoint: criterion 8, including a refused prompt, a slash command, two edited files, and Claude editing the open file.
- [x] **9. Replay.** Edit recorder, turn grouping, step view, playback, hint chip. Checkpoint: criteria 16 and 17, including a denied edit, a failed edit, a new file, a subagent edit, and a turn with no edits.
- [x] **10. Source Control view.** Changed-file list, sidebar switching, staging, discard with undo, live refresh. First prove that a pane `Input` can take focus while the user has a draft. Checkpoint: criteria 18, 19 and 24, on renamed, deleted, untracked, conflicted and submodule entries, and paths with spaces and newlines.
- [x] **11. Diff viewer.** Side-by-side and unified layouts, hunk and line staging, selection into the message. Checkpoint: criteria 20 and 21, including new, deleted, binary and 5,000-line files, and files without a final newline.
- [x] **12. Commit, branch and sync.** Commit box and buttons, branch picker, push, pull, fetch, notes to Claude. Checkpoint: criteria 22, 23, 25 and 26, using temporary repositories with a local remote, a failing commit hook, a missing identity and a held `index.lock`.
- [ ] **13. Release.** README with a short recording, key reference, privacy statement, changelog, license, version 1.0.0. Try it on macOS and Linux, and in VS Code, iTerm2, Ghostty and tmux. Checkpoint: criterion 10, and a clean install from the marketplace on a second machine or user account.

Dependencies: 1 needs 0; 2 needs 1; 3-5 need 2; 6 needs 3 and 5; 7 needs 5; 8 needs 7; 9 needs 3 and 5, so it can run before 6-8; 10 needs 2 and 3; 11 needs 6 and 10; 12 needs 10; 13 needs all. If scope must shrink, ship 0-6 and 9 as a read-only 0.x release first: it is useful alone and carries no risk of damaging files.

## Verification

- **Pure logic:** table tests for the keymap, leader and tree. For the editor, replay random key sequences through this reducer and `nvim --headless`, then compare text and cursor.
- **Drawing and events:** `claude plugin test` with stubbed files, for wide, narrow and non-fullscreen layouts.
- **Input integrity:** inject bursts and pastes split at random points between `ui.key` and `prompt.edit`; the result must equal the input.
- **Git:** compare status, staged lines and undo against plain `git` in temporary repositories, never in a real one.
- **Data safety:** change a file on disk between open and save; the save must refuse.
- **By hand:** a full session in the VS Code terminal, including a permission prompt appearing during insert mode.

## Risks

| Risk | Settled by | Fallback |
| --- | --- | --- |
| Long replies push the file view out of sight while Claude works | Q5, Task 5 | Place a fresh row during the turn as well as after it |
| Burst keys arrive out of order between two events. Confirmed under stress | Task 7 | Insert mode through the pane's multi-line `Input` |
| A tool result does not show whether an edit succeeded | 0f | Compare the file before and after the call, and record only real changes |
| Frame pull is throttled or costly | 0c | Local cursor drawing inside the `Client`, state synced after |
| Shiki does not run in the mod environment | 0d | A smaller regex highlighter for the most common languages |
| The file view scrolls off screen, or a dialog covers it | Task 5 | Release the keyboard whenever the viewer is not drawn, so keys never go to something invisible |
| The commit box cannot take focus reliably while a draft exists | Task 10 | Type the message through the same path as insert mode |
| Staging selected lines produces a patch Git rejects | Task 11 | Stage whole changes only, and say so |
| Canopy and Claude change the Git index at the same time | Task 12 | Refresh before each action, retry on a lock, confirm again if the staged content changed |
| Side-by-side text is too narrow in a VS Code terminal | Task 11 | Unified layout by width, with `t` to override |
| Another mod also hooks `ui.key` and uses up the shared 50 ms | Task 3 | Keep the reducer under 5 ms; document the conflict |
| The mods API changes | CI against the latest release | Declare a minimum version; keep all `$` calls in `io/`, `context/` and `register.ts` |
| Directory review objects to key interception or file writes | Task 13 | Publish through our own marketplace first; explain both in the README |

## Open questions

| ID | Question | Owner | Blocks | Recommendation |
| --- | --- | --- | --- | --- |
| Q1 | What is the permanent plugin name? | User | Task 13 | `canopy`, after checking the directory and GitHub for conflicts |
| Q3 | Anthropic's directory, our own marketplace, or both? | User | Task 13 | Both: our own first for early users, then submit to the directory |
| Q4 | Should saved edits attach automatically for everyone by default? | User | Task 8 | Yes, with the visible chip and an option to turn it off |

## Review

This plan covers a public plugin that writes user files, changes Git history and sends content to a model, so it needs an independent review before implementation. Not run: the subagent tool is denied in this setup, and the user approved going ahead on 2026-12-25. It is still worth doing before publishing: ask a fresh session to challenge D1, D2, D4, D12, D14 and "What Claude receives".
