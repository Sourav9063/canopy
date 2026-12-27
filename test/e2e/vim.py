"""Typing into Canopy's text fields while the prompt box is in Vim's normal or insert mode."""
from harness import *
def field(t, text): return lambda t: re.search(r'│ > ' + re.escape(text) + r'\s*│', t.text())
t = start(160, 45, 'vim', settings={'editorMode': 'vim'})
STAND = '❯ -- SEARCH -- (Esc to stop)'
def leave(t, draft):
    keys(t, '\x1b'); expect(t, 'draft is back: ' + draft, lambda t: prompt(t) == '❯ ' + draft)
try:
    keys(t, *'hello world', '\x1b', '0', 'd', 'w'); expect(t, 'dw deletes in the draft', lambda t: prompt(t) == '❯ world')
    keys(t, ' ', ' ', 't'); t.pump(1); keys(t, *'pxdiao P0', gap=.08)
    expect(t, 'normal mode: every key reaches the search', field(t, 'pxdiao P0')); expect(t, 'and none the prompt', lambda t: prompt(t) == STAND)
    keys(t, '\x7f', '\x7f', '\x7f'); expect(t, 'Backspace works', field(t, 'pxdiao'))
    t.send('\x1b[200~pasted text\x1b[201~'); expect(t, 'normal mode: a paste reaches the search', field(t, 'pxdiaopasted text')); expect(t, 'the prompt after a paste', lambda t: prompt(t) == STAND)
    leave(t, 'world')
    keys(t, ' ', ' ', 'f'); t.pump(1); keys(t, *'port'); expect(t, 'normal mode: file finder', field(t, 'port')); leave(t, 'world')
    keys(t, 'P'); expect(t, 'the draft can still be pasted into', lambda t: 'hello' in prompt(t)); keys(t, 'u'); expect(t, 'and undone', lambda t: prompt(t) == '❯ world')
    keys(t, 'A', '!', ' ', 'x', ' ', ' ', 't'); t.pump(1); keys(t, *'ppx'); t.send('burst'); expect(t, 'insert mode: keys and a burst reach the search', field(t, 'ppxburst')); expect(t, 'and not the prompt', lambda t: prompt(t) == STAND); leave(t, 'world! x')
    keys(t, '\x1b', ' ', ' ', 's'); t.pump(1); keys(t, 'c', *'pdx fix'); expect(t, 'normal mode: commit message', lambda t: 'pdx fix' in t.text() and prompt(t).startswith('❯ -- COMMIT')); keys(t, '\x1b', ' ', 'e'); t.pump(1)
    keys(t, *'/README', '\r', '\r', '\r'); t.pump(1); keys(t, 'i', *'pdx '); expect(t, 'normal mode: editor', lambda t: 'pdx # Demo' in t.text() and prompt(t).startswith('❯ -- INSERT'))
finally: t.close()
sys.exit(t.fails > 0)
