# Canopy

A file explorer, Vim-style editor, Source Control panel and edit replay for Claude Code, inside your terminal and beside your conversation.

Point at code and it lands in your message. Change code and Claude is told about it. Your prompt and your draft stay where they are.

![A file open over the conversation, with the file tree and Source Control on the right](docs/images/editor.png)

- [Features](#features)
- [Installation](#installation)
- [First five minutes](#first-five-minutes)
- [Usage](#usage)
- [Keybindings](#keybindings)
- [What Claude receives](#what-claude-receives)
- [Options](#options)
- [Safety and privacy](#safety-and-privacy)
- [Limits](#limits)
- [Troubleshooting](#troubleshooting)
- [Development](#development)

## Features

- **Files:** a tree with Git colors, search, marking, and toggles for dotfiles and ignored files.
- **Preview:** `Enter` shows a file or diff and leaves the keys in the list. `Enter` again goes into it.
- **File search and text search:** find a file from a few letters, or any text in the project.
- **Editor:** Vim motions, operators, text objects, visual modes, undo and repeat, with syntax highlighting for 24 languages and marks for changed lines.
- **Source Control:** stage, commit, push, pull, fetch, discard with undo, and branches. Claude can draft the commit message.
- **Diff:** side by side or in one column. Stage or discard a file, one change, or only the lines you select.
- **Replay:** step through the edits Claude made, turn by turn.
- **Context for Claude:** add files, folders, lines or diffs to your message with one key. Claude is told about files you edit and commits you make.
- **Safe by default:** nothing unsaved or changed on disk is overwritten silently, and discards keep a copy.
- **Keyboard and mouse:** everything has a key, and files, changes and buttons can be clicked.

## Installation

### Requirements

- Claude Code with mod support. Canopy is built and tested on 2.1.358; check yours with `claude --version`.
- The fullscreen interface: run `/tui fullscreen` in Claude Code.
- Git, for Source Control and change marks. The file tree and editor work without it.
- 144 columns or more for the sidebar to open by itself with a new session, and 110 or more to dock it on the right with `/canopy`. In a narrower terminal it shows above the prompt while you use it.

Tested on macOS. Linux, Windows and tmux are not tested yet.

### Install

[This repository](https://github.com/Sourav9063/canopy) is its own plugin marketplace. In your terminal:

```sh
claude plugin marketplace add Sourav9063/canopy
claude plugin install canopy@canopy
```

Or inside Claude Code:

```text
/plugin marketplace add Sourav9063/canopy
/plugin install canopy@canopy
```

Restart Claude Code. No build step is needed: the built files are included.

### Try it without installing

```sh
git clone https://github.com/Sourav9063/canopy.git
claude --plugin-dir ./canopy/plugin
```

This loads Canopy for one session only.

### Set up your terminal

In the VS Code terminal, run `/terminal-setup` in Claude Code once so that `Shift+Enter` reaches it. In a terminal without `Shift+Enter`, use `Alt+Enter` or `Space Enter` instead.

### Update and remove

To get the latest version:

```sh
claude plugin marketplace update canopy
claude plugin update canopy@canopy
```

`update` looks at the version number only. To pick up changes under the same version, uninstall and install again.

To remove it:

```sh
claude plugin uninstall canopy@canopy
claude plugin marketplace remove canopy
```

## First five minutes

1. The sidebar is open when a session starts, and the prompt has the keys. Press `Space` twice, then `e`, to move to the file tree. `/canopy` does the same.
2. Move with `j` and `k`, open folders with `l`, and press `Enter` on a file for a preview. Press `Enter` again to go into it.
3. In the file, press `V`, select some lines with `j`, and press `Shift+Enter`. `@path#L3-7` is now in your message.
4. Press `Space p` to go back to the prompt, and type your question.
5. Press `Space Space s` to see your Git changes, and `Enter` on one to preview its diff.

`Space ?` lists every key at any time. A blue border shows which part has the keys.

## Usage

### Preview

In every list (files, search results, file search, text search and Source Control), the first `Enter` on a row opens a preview. The keys stay in the list, so `j` and `k` go on to the next row. Press `Enter` again on the same row to move into the file or diff. `o` skips the preview and goes straight into the file, also from a change in Source Control.

While a preview is open, `n` and `N` in the list move through it:

- **Diff:** the next and previous change, going around at the ends.
- **File:** half a page down and up, like `Ctrl+D` and `Ctrl+U` in Vim.
- **Replay:** the next and previous edit.

The mouse works the same way: click a row for a preview, and double-click it, or click it again, to move into it. `Space Esc` closes the preview. `Space o` moves into it from anywhere in Canopy.

### Files

The tree follows your project, with the same colors as VS Code: yellow for modified, green for new, dim for ignored. A dot marks a folder that holds changes.

- **Add a file to your message:** press `a` or `Shift+Enter` on it.
- **Add several:** press `m` on each one to mark it, then `a` once.
- **Add a folder:** press `a` on the folder.
- **Jump between changed files:** `]g` and `[g`.
- **Show more or less:** `H` for dotfiles, `I` for ignored files, `W` closes all folders.
- **Copy a path:** `y`.

### Search

![Search results with two files marked](docs/images/search.png)

1. Press `/` and type part of a name. The tree turns into a list of matches.
2. Press `Enter` to move into the matches.
3. Use `j` and `k` to move, `a` to add, `m` to mark, and `Enter` to preview.
4. Press `Esc` to go back to the tree, at the file you were on.

Search works the same way in Source Control, where `s`, `S` and `x` then act on the matches only.

![File search](docs/images/file-search.png)

`Space f` finds a file from a few letters in order: `authses` finds `src/auth/session.ts`. As in the search, `Enter` moves into the matches for `j`, `k`, `a` and `m`, and `Enter` again previews one. Files you opened recently rank higher.

File search and text search stay as you left them when you go to the files, Source Control, a file or the prompt. `Space f` or `Space t` brings back the query, the matches, your place and your marks. `/` starts a new search, `i` edits the query, and `Esc` ends the search.

### Text search

![Text matches listed under each file](docs/images/text-search.png)

`Space t` searches the text of your project, and `Space Space t` does it from the prompt. Ignored and binary files are left out. Capital letters count only when you type one.

1. Type at least two letters. Each file is listed with its matching lines below it.
2. Press `Enter` to move into the list, and `Enter` again on a file or a line. A preview opens at the match, with the line and the text highlighted. One more `Enter` moves into it.
3. Press `n` and `N` in the file for the next and previous match.
4. Press `Space t` to go back to the list. `/` starts a new search there, and `Esc` closes it.

`a` on a line adds `@path#L12` to your message. `m` marks several first.

### View and edit

Files open over the top 70% of the conversation, with syntax highlighting and marks for lines changed since the last commit. Editing uses Vim keys: motions, operators, text objects, counts, visual modes, undo and repeat.

- **Add lines to your message:** select them, then press `Shift+Enter`. Without a selection it adds the current line.
- **Save:** `Space w` or `:w`. Claude learns about the edit with your next message.
- **Copy:** `y` also copies to the system clipboard.
- **See your changes:** marks show lines changed since the last commit. `]c` and `[c` go through them.
- **Changed on disk:** a file without unsaved work reloads by itself. Otherwise Canopy tells you, and you choose `:e!` (load it) or `:w!` (keep yours).
- **Close:** `Space Esc` or `:q`. Canopy asks first when there are unsaved changes.
- **Come back:** press `Space` three times at the prompt.

### Source Control

![Writing a commit message in Source Control](docs/images/source-control.png)

- **Stage:** `s` on a file or on a section title. `S` or `+` stages everything except conflicts, `U` or `-` unstages everything. The `+` and `−` beside the section titles do the same for that section with a click.
- **Commit:** press `c`, write the message (`Shift+Enter` for a new line), press `Enter` to reach the buttons, and `Enter` again to commit. `Tab` moves to the next button.
- **Push:** the second button, or `gp`. It only pushes. For a branch that is not on the remote yet it reads **Publish Branch**, and asks before it creates one.
- **Commit message by Claude:** `Space g` drafts one from your changes.
- **Branches:** `b` opens a list. Type to filter it, or type a new name to create that branch. `Enter` moves into the list, and `Enter` again switches.
- **Switch with uncommitted work:** when Git refuses, Canopy offers to stash the changes first.
- **Pull, fetch:** `gl`, `gf`. Pull only fast-forwards; it never creates a merge commit.
- **Conflicts:** conflicted files are listed first. Open one, fix it, save, then stage it with `s`. Canopy asks first when conflict markers are left in the file. Commit once all are staged, also when nothing differs from your branch any more: that finishes the merge.
- **Several files:** mark them with `m`, then `s`, `x` or `a` acts on all of them.
- **Discard:** `x` asks first. `u` brings the last discard back.

### Diff

![A side-by-side diff](docs/images/diff.png)

Old on the left, new on the right. A narrow window gets one column. `n` and `N` go to the next and previous change. Press `s` to stage the change under the cursor, or select lines with `V` first to stage only those. `Enter` opens the file at that line for editing.

`x` discards the change or the selected lines, after asking. `t` changes between two columns and one, and `f` between the whole file and only the changes. `Shift+Enter` adds the selected lines to your message.

### Replay

![The replay of an edit by Claude](docs/images/replay.png)

After Claude edits files, a line above the prompt shows how many edits there were. Press `Space Space r` to step through them one by one: `n` for the next, `N` for the previous, `P` to play them all. `]f` goes to the next file and `[t` to the previous turn; up to 20 turns with edits are kept, including edits by subagents. `/replay` opens it too. `Shift+Enter` adds an edit to your message, so you can ask about it.

### Mouse

Click a file or change to preview it, and double-click to move into it. Folders, buttons and the message box can be clicked too. Click `+` or `−` beside a section to stage or unstage it. Drag in a file to select text.

## Keybindings

### At the prompt

Press `Space` twice, then:

| Key | Action |
| --- | --- |
| `e` | Files |
| `s` | Source Control |
| `f` | File search |
| `t` | Text search |
| `b` | Switch branch |
| `r` | Replay Claude's last edits |
| `Space` | Back to the last file |
| `x` | Remove the last attachment |
| `?` | All keys |

`/canopy` opens the files and `/replay` opens the replay.

**One key instead of three.** Run `/keybindings` and add a key for `/canopy` to the `Chat` bindings. Your draft stays as it is:

```json
{ "context": "Chat", "bindings": { "ctrl+q": "command:canopy" } }
```

### In every Canopy view

`Space` is the leader key. `Space e`, `s`, `f`, `t`, `b` and `r` open the same places as above. Extra spaces do nothing, so `Space Space e` works here too.

While you type in a commit message or a search, press `Space` twice and then the key, as at the prompt. The two spaces are removed from your text. In the file editor's insert mode, spaces are always text.

| Key | Action |
| --- | --- |
| `Space p` | Back to the prompt; everything stays open |
| `Space o` | Back to the last file |
| `Space g` | Let Claude draft the commit message |
| `Space ?` | All keys |
| `Space Esc` | Close the open file or diff |
| `Space q` | Close Canopy |
| `Space a` | Add the whole file, or a file's diff in Source Control |
| `Space Enter` | Same as `Shift+Enter` |

### Files

| Key | Action |
| --- | --- |
| `j` `k` `gg` `G` `Ctrl+F` `Ctrl+B` | Move |
| `l` `h` | Open, close a folder |
| `Enter` | Preview a file, again to go into it; open or close a folder |
| `o` | Go straight into the file |
| `n` `N` | Half a page down, up in the preview |
| `a` or `Shift+Enter` | Add `@path` to your message |
| `m` | Mark |
| `/` | Search |
| `]g` `[g` | Next, previous changed file |
| `y` | Copy the path |
| `H` `I` | Show or hide dotfiles, ignored files |
| `W` | Close all folders |
| `R` | Refresh |
| `Tab` | To Source Control |
| `Esc` or `q` | Back to the prompt; `Esc` clears marks first |

### Search results

| Key | Action |
| --- | --- |
| `Enter` while typing | Move into the matches |
| `j` `k` | Move |
| `n` `N` | Move; with a preview open, half a page down, up in it |
| `a` or `Shift+Enter` | Add the file, or all marked files |
| `m` | Mark and go to the next one |
| `Enter` | Preview, again to go into it |
| `o` | Go straight into the file, at the match in text search |
| `/` | New search |
| `i` | Change the search |
| `Esc` | Back to the full list |

### File

| Key | Action |
| --- | --- |
| Vim keys | Move, edit, select; see below |
| `Shift+Enter` | Add the selection, or the line |
| `Space w` or `:w` | Save |
| `:w!` `:e!` | Keep your version, load the one on disk |
| `/` `n` `N` | Search, next, previous match (`:noh` hides the marks) |
| `]c` `[c` | Next, previous change since the last commit |
| `Space d` `Space u` | Half a page down, up |
| `Ctrl+W l` `Ctrl+W j` | To the sidebar, to the prompt |

Vim keys that work:

| Kind | Keys |
| --- | --- |
| Move | `h` `j` `k` `l` `w` `b` `e` `W` `B` `E` `0` `^` `$` `gg` `G` `{` `}` `%` `f` `t` `F` `T` `;` `,` `H` `M` `L` |
| Scroll | `Ctrl+F` `Ctrl+B` `Ctrl+E` `Ctrl+Y` `zz` `zt` `zb` |
| Search | `/` `?` `n` `N` `*` |
| Operators | `d` `c` `y` `>` `<` with a motion or text object, or doubled as in `dd` |
| Text objects | `i` or `a` with `w` `W` `p`, quotes and brackets |
| Edit | `i` `a` `I` `A` `o` `O` `x` `X` `r` `s` `S` `C` `D` `Y` `p` `P` `J` `~` |
| Select | `v` `V` `Ctrl+V`; `o` goes to the other end, `u` and `U` change case |
| Repeat and undo | `.` `u` `Ctrl+R`, and counts such as `3dd` |
| Commands | `:w` `:q` `:wq` `:x` `:e` `:noh` `:42` `:$`, and `:w!` `:q!` `:wq!` `:e!` |

### Source Control

| Key | Action |
| --- | --- |
| `Enter` | Preview the diff, again to go into it; fold a section |
| `n` `N` | Next, previous change in the preview |
| `{` `}` | Previous, next section |
| `/` | Search |
| `o` | Go straight into the file |
| `s` | Stage or unstage |
| `S` or `+` | Stage all |
| `U` or `-` | Unstage all |
| `x` `u` | Discard, bring the last discard back |
| `a` or `Shift+Enter` | Add the change to your message |
| `m` | Mark |
| `c` | Write the commit message |
| `gc` `gp` `gl` `gf` | Commit, push or publish, pull, fetch |
| `b` | Branches |
| `R` | Refresh |
| `Tab` | To Files |
| `Esc` or `q` | Back to the prompt; `Esc` clears marks and the search first |
| `Space g` | Let Claude draft the message |

### Diff

| Key | Action |
| --- | --- |
| `Tab` | Other side |
| `n` `N` or `]c` `[c` | Next, previous change; after a `/` search the next, previous match until `Esc` |
| `]f` `[f` | Next, previous file |
| `s` `x` | Stage, discard the change or the selected lines |
| `t` | Side by side or one column |
| `f` | Whole file or only the changes |
| `Enter` | Edit the file here |
| `q` | Close |

### Replay

| Key | Action |
| --- | --- |
| `n` `N` | Next, previous edit |
| `gg` `G` `3G` | First, last, third edit |
| `]f` `[f` | Next, previous file |
| `]t` `[t` | Next, previous turn |
| `P` | Play or pause |
| `Shift+Enter` | Add the selection, or the line, to your message |
| `Enter` | Open the file here |
| `q` | Close |

## What Claude receives

- The `@path` references you add. You see them in your message.
- Text you selected where a line reference would be wrong, for example in a file with unsaved changes, part of a line, or the old side of a diff. It shows as a chip above the prompt.
- The diff of files you saved in Canopy. It shows as a chip and is sent once. For very large edits Claude gets the changed line numbers instead.
- One line after you commit, pull, stash, discard or switch branches in Canopy.

`Space Space x` removes the last chip before you send.

## Options

In Claude Code, run `/plugin configure canopy@canopy`.

| Option | Default | Meaning |
| --- | --- | --- |
| `viewer_height` | 70 | Height of files, diffs and replays, in percent of the terminal (30 to 90) |
| `sidebar_width` | 38 | Width of the sidebar in columns (26 to 80) |
| `attach_edits` | on | Tell Claude about files you save in Canopy |

## Safety and privacy

- A save never overwrites a change made on disk since you opened the file, unless you use `:w!`.
- Discarding asks first and keeps a copy under `.git/canopy/discarded`.
- Canopy never force-pushes and never changes your Git configuration.
- `.env` files and files covered by your `Read` deny rules are never attached.
- Canopy makes no network requests of its own. Push, pull and fetch run Git. `Space g` asks Claude with your account, only when you press it.
- Claude Code does not let a mod run your Git hooks. When your repository has a hook that applies, Canopy puts the command at your prompt so that you run it: press `!`, then `Enter`.

## Limits

- Files over 4 MB, and files that are not UTF-8 text, do not open.
- A long paste into the editor needs one extra `Enter`.
- `Ctrl+D` belongs to Claude Code. Use `Space d` and `Space u` for half pages.
- The replay does not show edits Claude makes through shell commands.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Nothing happens after `Space Space e` | Check that Canopy is on in `/plugin`, and run `/tui fullscreen`. |
| `Shift+Enter` sends the message | Run `/terminal-setup`, or use `Space Enter`. |
| The sidebar shows above the prompt | The terminal is narrower than 110 columns. Widen it. |
| Colors look rough | The terminal shows 256 colors. Use one with true color. |

Something else? [Open an issue](https://github.com/Sourav9063/canopy/issues) with your Claude Code version, terminal and system.

## Development

```sh
git clone https://github.com/Sourav9063/canopy.git
cd canopy
npm install
npm run build     # writes plugin/hooks
npm run check     # types
npm test          # unit tests, and the editor against Neovim
sh test/e2e/run.sh   # drives the real Claude Code in an emulated terminal
```

The end-to-end tests need a Python environment in `.venv` with `pyte`, and `pillow` for the pictures. They use a throwaway repository, their own configuration folder and a stand-in model, so they cost nothing. `.venv/bin/python test/e2e/shot.py` redraws the pictures above.

Source is in `src/`, the plugin that ships is in `plugin/`, and design decisions are in [docs/plan.md](docs/plan.md).

## License

[MIT](plugin/LICENSE). Bundles [Shiki](https://github.com/shikijs/shiki) (MIT) and [jsdiff](https://github.com/kpdecker/jsdiff) (BSD-3-Clause); see [THIRD_PARTY_NOTICES](plugin/THIRD_PARTY_NOTICES).
