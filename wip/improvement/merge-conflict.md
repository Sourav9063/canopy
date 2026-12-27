# Merge conflicts: possible improvements

Not planned for now. Lazygit is used next to Canopy and covers these, so Canopy gets no buttons or keys for them.

What Canopy does today: it lists conflicted files first, opens a file at its first marker, asks before staging a file that still has markers, leaves conflicts out of "stage all", and can commit a merge that has nothing staged.

## Resolving

- Accept ours, theirs or both for the conflict under the cursor.
- Accept ours or theirs for a whole file.
- Go to the next and previous conflict in a file.
- Color the two sides and the markers.
- Three-way merge view.
- Conflicts where one side deleted the file: choose to keep or delete it. Today Canopy points to `git add` or `git rm`.

## Merge and rebase

- Show that a merge, rebase or cherry-pick is in progress, also when no changed files are left.
- Start, continue and abort a merge or rebase; skip a commit in a rebase.
- Fill the commit box with Git's own merge message (`MERGE_MSG`).
- Pull with a merge or rebase. Today pull only fast-forwards.
