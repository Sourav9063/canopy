import sys; from harness import *
def prep(w): write(w, 'src/auth/session.ts', SESSION.replace('return null', 'throw new Error(id)')); write(w, 'new file.md', 'hi\n')
t = start(int(sys.argv[1]), int(sys.argv[2]), 'look' + sys.argv[1], prep)
try:
    if len(sys.argv) > 3: keys(t, '/canopy'); t.pump(.8); keys(t, '\r'); t.pump(2); show(t, 'command'); keys(t, '\x1b')
    keys(t, 'h', 'i', ' ', ' ', 'e'); t.pump(2.5); show(t, 'space space e'); print('prompt:', prompt(t))
    keys(t, *'/sess', gap=.2); t.pump(1); show(t, 'search'); keys(t, '\r', '\r', '\r'); t.pump(2.5); show(t, 'opened')
    keys(t, ' ', 's'); t.pump(1); show(t, 'scm'); keys(t, 'j', '\r', '\r'); t.pump(2); show(t, 'diff')
finally: t.close()
