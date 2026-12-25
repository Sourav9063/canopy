# Canopy

A file explorer, Vim-style editor, Source Control panel and edit replay for Claude Code, inside your terminal and beside your conversation.

Point at code and it lands in your message. Change code and Claude is told about it. Your prompt and your draft stay where they are.

![A file open over the conversation, with the file tree and Source Control on the right](docs/images/editor.png)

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

## Installation

### Requirements

- Claude Code with mod support. Canopy is built and tested on 2.1.358; check yours with `claude --version`.
- The fullscreen interface: run `/tui fullscreen` in Claude Code.
- Git, for Source Control and change marks. The file tree and editor work without it.
- 110 columns or more to dock the sidebar on the right. In a narrower terminal it shows above the prompt while you use it.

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

1. At the prompt press `Space` twice, then `e`. The sidebar opens and the file tree has the keys. `/canopy` does the same.
2. Move with `j` and `k`, open folders with `l`, and press `Enter` on a file.
3. In the file, press `V`, select some lines with `j`, and press `Shift+Enter`. `@path#L3-7` is now in your message.
4. Press `Space p` to go back to the prompt, and type your question.
5. Press `Space Space s` to see your Git changes, and `Enter` on one for its diff.

`Space ?` lists every key at any time. A blue border shows which part has the keys.

## Usage

### Files

The tree follows your project, with the same colors as VS Code: yellow for modified, green for new, dim for ignored. A dot marks a folder that holds changes.

- **Add a file to your message:** press `a` or `Shift+Enter` on it.
- **Add several:** press `m` on each one to mark it, then `a` once.
- **Add a folder:** press `a` on the folder.

### Search

![Search results with two files marked](docs/images/search.png)

1. Press `/` and type part of a name. The tree turns into a list of matches.
2. Press `Enter` to move into the matches.
3. Use `j` and `k` to move, `a` to add, `m` to mark, and `Enter` to open.
4. Press `Esc` to go back to the tree, at the file you were on.

Search works the same way in Source Control, where `s`, `S` and `x` then act on the matches only.

![File search](docs/images/file-search.png)

`Space f` finds a file from a few letters in order: `authses` finds `src/auth/session.ts`. As in the search, `Enter` moves into the matches for `j`, `k`, `a` and `m`, and `Enter` again opens one.

### Text search

![Text matches listed under each file](docs/images/text-search.png)

`Space t` searches the text of your project, and `Space Space t` does it from the prompt. Ignored and binary files are left out. Capital letters count only when you type one.

1. Type at least two letters. Each file is listed with its matching lines below it.
2. Press `Enter` to move into the list, and `Enter` again on a file or a line. The file opens at the match, with the line and the text highlighted.
3. Press `n` and `N` in the file for the next and previous match.
4. Press `Space t` to go back to the list. `/` starts a new search there, and `Esc` closes it.

`a` on a line adds `@path#L12` to your message. `m` marks several first.

### View and edit

Files open over the top 70% of the conversation, with syntax highlighting and marks for lines changed since the last commit. Editing uses Vim keys: motions, operators, text objects, counts, visual modes, undo and repeat.

- **Add lines to your message:** select them, then press `Shift+Enter`. Without a selection it adds the current line.
- **Save:** `Space w` or `:w`. Claude learns about the edit with your next message.
- **Close:** `Space Esc` or `:q`. Canopy asks first when there are unsaved changes.
- **Come back:** press `Space` three times at the prompt.

### Source Control

![Writing a commit message in Source Control](docs/images/source-control.png)

- **Stage:** `s` on a file or on a section title. `S` or `+` stages everything, `U` or `-` unstages everything. The `+` and `−` beside the section titles do the same for that section with a click.
- **Commit:** press `c`, write the message, press `Enter` to reach the buttons, and `Enter` again to commit. `Tab` moves to the next button.
- **Push:** the second button, or `gp`. It only pushes. For a branch that is not on the remote yet it reads **Publish Branch**, and asks before it creates one.
- **Commit message by Claude:** `Space g` drafts one from your changes.
- **Branches:** `b` opens a list. Type to filter it, or type a new name to create that branch. `Enter` moves into the list, and `Enter` again switches.
- **Pull, fetch:** `gl`, `gf`.
- **Discard:** `x` asks first. `u` brings the last discard back.

### Diff

![A side-by-side diff](docs/images/diff.png)

Old on the left, new on the right. A narrow window gets one column. `n` and `N` go to the next and previous change. Press `s` to stage the change under the cursor, or select lines with `V` first to stage only those. `Enter` opens the file at that line for editing.

### Replay

![The replay of an edit by Claude](docs/images/replay.png)

After Claude edits files, a line above the prompt shows how many edits there were. Press `Space Space r` to step through them one by one: `n` for the next, `p` or `N` for the previous, `P` to play them all. `Shift+Enter` adds an edit to your message, so you can ask about it.

### Mouse

Click a file, folder, change, button or the message box. Drag in a file to select text.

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

### In every Canopy view

`Space` is the leader key. `Space e`, `s`, `f`, `t`, `b` and `r` open the same places as above.

While you type in a commit message or a search, press `Space` twice and then the key, as at the prompt. The two spaces are removed from your text. In the file editor's insert mode, spaces are always text.

| Key | Action |
| --- | --- |
| `Space p` | Back to the prompt; everything stays open |
| `Space Esc` | Close the open file or diff |
| `Space q` | Close Canopy |
| `Space a` | Add the whole file, or a file's diff in Source Control |
| `Space Enter` | Same as `Shift+Enter` |

### Files

| Key | Action |
| --- | --- |
| `j` `k` `gg` `G` `Ctrl+F` `Ctrl+B` | Move |
| `l` `h` | Open, close a folder |
| `Enter` | Open |
| `a` or `Shift+Enter` | Add `@path` to your message |
| `m` | Mark |
| `/` | Search |
| `]g` `[g` | Next, previous changed file |
| `y` | Copy the path |
| `H` `I` | Show or hide dotfiles, ignored files |
| `W` | Close all folders |
| `R` | Refresh |
| `Tab` | To Source Control |
| `Esc` | Clear marks, then back to the prompt |

### Search results

| Key | Action |
| --- | --- |
| `Enter` while typing | Move into the matches |
| `j` `k` or `n` `p` | Move |
| `a` or `Shift+Enter` | Add the file, or all marked files |
| `m` | Mark and go to the next one |
| `Enter` | Open |
| `/` | New search |
| `Esc` | Back to the full list |

### File

| Key | Action |
| --- | --- |
| Vim keys | Move, edit, select |
| `Shift+Enter` | Add the selection, or the line |
| `Space w` or `:w` | Save |
| `:w!` `:e!` | Keep your version, load the one on disk |
| `/` `n` `N` | Search, next, previous match (`:noh` hides the marks) |
| `]c` `[c` | Next, previous change since the last commit |
| `Space d` `Space u` | Half a page down, up |
| `Ctrl+W l` `Ctrl+W j` | To the sidebar, to the prompt |

### Source Control

| Key | Action |
| --- | --- |
| `Enter` | Diff |
| `o` | Open the file |
| `s` | Stage or unstage |
| `S` or `+` | Stage all |
| `U` or `-` | Unstage all |
| `x` `u` | Discard, bring the last discard back |
| `a` or `Shift+Enter` | Add the change to your message |
| `m` | Mark |
| `c` | Write the commit message |
| `gc` `gp` `gl` `gf` | Commit, push or publish, pull, fetch |
| `b` | Branches |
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
| `n`, `p` or `N` | Next, previous edit |
| `gg` `G` `3G` | First, last, third edit |
| `]f` `[f` | Next, previous file |
| `]t` `[t` | Next, previous turn |
| `P` | Play or pause |
| `Enter` | Open the file here |
| `q` | Close |

## What Claude receives

- The `@path` references you add. You see them in your message.
- Text you selected where a line reference would be wrong, for example in a file with unsaved changes. It shows as a chip above the prompt.
- The diff of files you saved in Canopy. It shows as a chip and is sent once.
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
