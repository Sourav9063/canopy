export const HELP = `Anywhere at the prompt: press Space twice, then
  e  files             s  Source Control     f  file search
  t  text search
  r  replay edits      b  switch branch      Space  last file
  x  drop the last attachment                ?  this page

In every Canopy view, Space is the leader key
  Space e / s / f / t / b / r  the same places as above. Extra spaces do nothing
  Space o       back to the last file
  In a text field (commit message, searches) press Space twice, as at the prompt
  Space p       back to the prompt, everything stays open
  Space Esc     close the open file or diff
  Space q       close Canopy
  Space a       add the whole file, or a file's diff in Source Control
  Space Enter   same as Shift+Enter, for terminals without it

Preview: Enter in any list shows a file or diff, and the keys stay in the list
  Enter again   go into it. A click and a double click do the same
  o             go straight into the file
  n N           next, previous change in a diff; half a page in a file

Files
  j k  gg G  Ctrl+F Ctrl+B   move          l h   open and close folders
  Enter         preview, again to go in    Shift+Enter or a   add @path
  m             mark several, then add     /     search, see below
  ]g [g         next, previous changed file
  y copy path   H dotfiles   I ignored files   W close folders   R refresh

Search results: Files, Source Control, file finder, branches
  type, then Enter   move into the matches
  j k           move                       Enter   preview, again to go in
  a             add @path                  m       mark several, then a
  Text search lists the matching lines under each file. Enter shows the file
  at the match. In the file, n and N go to the next and previous one, Space t back to the list
  Esc           back to the whole list, at the file you were on
  File and text search stay as you left them until Esc: Space f or t goes back, / starts anew

File
  Vim motions, operators, text objects, counts, visual modes, . u Ctrl+R
  Shift+Enter   add the selection, or the line, to your message
  Space w  :w   save. Claude learns about the edit with your next message
  :w!  :e!      keep your version, load the one on disk
  ]c [c         next, previous change since the last commit
  Space d / u   half a page. Claude Code keeps Ctrl+D for itself
  Ctrl+W l      to the sidebar             Ctrl+W j   to the prompt

Source Control
  Enter  preview     o  go into file     s  stage or unstage
  S / U or + / -  stage, unstage all     x  discard, u brings it back
  c  write the commit message            gc commit
  b  branches        gp push   gl pull   gf fetch
  Space g  let Claude draft the message

Diff
  Tab  other side    n N  change         ]f [f  file
  s  stage or unstage the change, or only the selected lines
  x  discard it      t  side by side or unified
  f  whole file or only changes          Enter  edit here     q  close

Replay
  n N  step          gg G 3G  first, last, third
  ]f [f  file        ]t [t  turn         P  play or pause
  Enter  open the file here              q  close`
