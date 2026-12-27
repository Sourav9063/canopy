# Canopy

Browse, edit, diff and commit files beside your Claude Code conversation, with Vim keys. Point at code and it lands in your message. Change code and Claude is told about it.

See the [full guide with pictures](https://github.com/Sourav9063/canopy#readme).

## Install

```sh
claude plugin marketplace add Sourav9063/canopy
claude plugin install canopy@canopy
```

Then restart Claude Code.

## Start

1. Canopy needs the fullscreen interface: run `/tui fullscreen`.
2. In VS Code, run `/terminal-setup` once so that `Shift+Enter` works.
3. At the prompt press `Space` twice, then `e`. Or run `/canopy`.

From 144 columns the sidebar opens with every new session. From 110 columns it docks on the right. In a narrower terminal it shows above the prompt while you use it.

## Keys

At the prompt, press `Space Space` and then:

| Key | Opens |
| --- | --- |
| `e` | Files |
| `s` | Source Control |
| `f` | File search |
| `t` | Text search |
| `b` | Switch branch |
| `r` | Replay of Claude's last edits |
| `Space` | The last file |
| `x` | Removes the last attachment |
| `?` | All keys |

Inside Canopy, `Space` is the leader key; in a commit message or a search, press it twice. `Space ?` lists every key.

- **Preview:** `Enter` or a click in any list shows the file or diff and leaves the keys in the list. `Enter` again or a double click goes into it, and `o` goes straight into the file. Meanwhile `n` and `N` go through a diff's changes, or half pages of a file.
- **Files:** `h j k l`, `Enter` to preview, `a` or `Shift+Enter` to add `@path` to your message, `m` to mark several first.
- **Search:** `/`, type, `Enter`. Then `j` `k` move through the matches, `a` adds, `m` marks, `Enter` previews and `Esc` goes back.
- **File:** Vim motions, operators, text objects and visual modes. `Shift+Enter` adds the selected lines. `Space w` saves, `Space Esc` closes.
- **Source Control:** `Enter` to preview a side-by-side diff, `s` to stage, `c` to write a message, `gc` to commit, `gp` to push, `x` to discard and `u` to undo that.
- **Diff:** `s` stages the change under the cursor or only the selected lines. `n` and `N` go to the next and previous change, `]f` to the next file.
- **Replay:** `n` goes to Claude's next edit, `N` to the previous one.

## What Claude receives

- `@path` references you add, visible in your message.
- Text you select where a line reference would be wrong, shown as a chip above the prompt.
- A diff of files you saved in Canopy, shown as a chip and sent once. Turn it off with the `attach_edits` option.
- One line after you commit, pull, stash, discard or switch branches in Canopy.

Files covered by your `Read` deny rules and `.env` files are never attached. Canopy makes no network requests of its own. `Space g` in Source Control asks Claude for a commit message, only when you press it, and uses your account.

## Safety

- A save never overwrites a change made on disk since you opened the file, unless you use `:w!`.
- Discarding asks first and keeps a copy under `.git/canopy/discarded`.
- Canopy never force-pushes and never changes your Git configuration.
- Claude Code does not let a mod run your Git hooks. If your repository has one that applies, Canopy puts the command at your prompt so that you run it: press `!`, then `Enter`.

## Limits

- Bytes other than UTF-8 text and files over 4 MB do not open.
- A long paste into the editor needs one extra `Enter`.
- `Ctrl+D` belongs to Claude Code. Use `Space d` and `Space u` for half pages.
- Edits Claude makes through shell commands do not appear in the replay.

## Options

`viewer_height` (percent, default 70), `sidebar_width` (columns, default 38), `attach_edits` (default on).

## Help

Report a problem in the [issues](https://github.com/Sourav9063/canopy/issues).

## License

MIT. Bundles [Shiki](https://github.com/shikijs/shiki) (MIT) and [jsdiff](https://github.com/kpdecker/jsdiff) (BSD-3-Clause); see `THIRD_PARTY_NOTICES`.
