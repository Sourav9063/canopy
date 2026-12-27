"""Enter or a click previews and leaves the keys in the list; the same again goes in. n and N move the preview."""
from harness import *
def prep(w):
    s = open(w + '/src/auth/token.ts').read(); write(w, 'src/auth/token.ts', s.replace('t5 = 5\n', 't5 = 55\n').replace('t40 = 40\n', 't40 = 404\n')); write(w, 'README.md', '# Demo\n\nHello\nmore\n')
t = start(160, 45, 'preview', prep)
def ok(name, cond): print('PASS' if cond else 'FAIL', name)
def has(*parts): return lambda t: all(p in t.text() for p in parts)
def entered(t): return 'NORMAL' in t.text() and 'PREVIEW' not in t.text()
def find(s): return next((l.index(s), y) for y, l in enumerate(t.text().split('\n')) if s in l)
def click(x, y, n=1):
    for _ in range(n): t.send(f'\x1b[<0;{x+1};{y+1}M'); t.pump(.03); t.send(f'\x1b[<0;{x+1};{y+1}m'); t.pump(.09)
def at(): m = re.findall(r' (\d+):\d+ ', t.text()); return int(m[0]) if m else -1
try:
    keys(t, 'd', ' ', ' ', 'e'); t.pump(1.2); keys(t, *'/.ts', '\r', gap=.1); keys(t, 'g', 'g', '\r'); expect(t, 'Enter previews', has('PREVIEW', 'half page')); first = t.text()
    keys(t, 'j', 'j', '\r'); t.pump(1); ok('j stays in the list', '3 of 4' in t.text() and 'PREVIEW' in t.text() and t.text() != first)
    keys(t, '/', *'token', '\r', '\r', gap=.1); expect(t, 'next file previewed', has('PREVIEW', 't1 = 1')); a = at(); keys(t, 'n'); t.pump(.5); b = at(); ok(f'n is half a page ({a} to {b})', b > a + 5); keys(t, 'N'); t.pump(.5); ok('N goes back', at() == a); show(t, 'file preview')
    keys(t, '\r'); expect(t, 'Enter again goes in', entered); keys(t, 'x'); t.pump(.4); expect(t, 'keys are in the file', 'token.ts ●'); keys(t, 'u')
    keys(t, ' ', 's'); t.pump(.6); keys(t, *'/token', '\r', '\r', gap=.1); expect(t, 'diff preview', has('PREVIEW', 'n N change')); t.pump(.4); far = lambda: 't40 = 404' in t.text(); a = far(); keys(t, 'n'); t.pump(.5); b = far(); top = lambda: 't5 = 55' in t.text(); keys(t, 'n'); t.pump(.5); ok('n goes through the changes and around', not a and b and top()); keys(t, 'N'); t.pump(.5); ok('N goes around the other way', far())
    keys(t, '\x1b'); t.pump(.3); keys(t, 'g', 'g', 'j', '\r'); expect(t, 'another diff', has('PREVIEW', 'more')); keys(t, 'j', '\r'); expect(t, 'keys stay with a diff already open', has('PREVIEW', 't5 = 55')); keys(t, '\r'); expect(t, 'second Enter goes into it', entered); show(t, 'diff')
    keys(t, 'q'); t.pump(.4); keys(t, ' ', 'e'); t.pump(.5); x, y = find("token.ts  src/auth"); click(x, y); t.pump(1.2); expect(t, 'click previews', 'PREVIEW'); t.pump(.6); keys(t, 'k'); t.pump(.3); expect(t, 'the list has the keys', 'PREVIEW'); show(t, 'clicked')
    keys(t, ' ', '\x1b', ' ', 'e'); t.pump(.6); x, y = find('token.ts  src/auth'); click(x, y, 2); expect(t, 'double click goes in', entered)
    keys(t, 'q'); t.pump(.4); keys(t, ' ', 't'); t.pump(.5); keys(t, *'export', gap=.1); t.pump(1); keys(t, '\r', 'j', '\r'); expect(t, 'text match previewed', 'PREVIEW'); keys(t, 'j', '\r'); t.pump(.6); expect(t, 'next match previewed', 'PREVIEW'); keys(t, '\r'); expect(t, 'text match entered', entered); ok('matches stay listed', 'Text search' in t.text())
    keys(t, ' ', 'f'); t.pump(.6); keys(t, *'readme', '\r', '\r', gap=.1); expect(t, 'finder previews', has('PREVIEW', '# Demo', 'File search')); keys(t, '\r'); expect(t, 'finder closes on going in', lambda t: entered(t) and 'File search' not in t.text())
    keys(t, ' ', 'e'); t.pump(.4); keys(t, ' ', '\x1b'); t.pump(.4); keys(t, *'/zz', '\x1b'); t.pump(.4); keys(t, 'g', 'g', 'o'); t.pump(.5); ok('o on a folder does nothing', 'NORMAL' not in t.text() and 'PREVIEW' not in t.text()); keys(t, 'G', 'o'); expect(t, 'o goes into a file of the tree', lambda t: entered(t) and '# Demo' in t.text())
    keys(t, ' ', 'e', *'/token', '\r', 'o', gap=.1); expect(t, 'o goes into a search result', lambda t: entered(t) and 't1 = 1' in t.text())
    keys(t, ' ', 'f'); t.pump(.6); keys(t, *'/session', '\r', 'o', gap=.1); expect(t, 'o goes into a found file', lambda t: entered(t) and 'function refresh' in t.text() and 'File search' not in t.text())
    keys(t, ' ', 't'); t.pump(.5); keys(t, *'/t40', gap=.1); t.pump(1); keys(t, '\r', 'j', 'o'); expect(t, 'o goes to the text match', lambda t: entered(t) and at() == 40)
    keys(t, ' ', 's'); t.pump(.5); keys(t, 'g', 'g', 'j', 'o'); expect(t, 'o in Source Control goes into the file', lambda t: entered(t) and '# Demo' in t.text() and 'q close' not in t.text())
    keys(t, ' ', 'e'); t.pump(.4); keys(t, ' ', 'p'); t.pump(.4); ok('draft kept', prompt(t) == '❯ d'); keys(t, 'n'); t.pump(.3); ok('n types at the prompt', prompt(t) == '❯ dn')
finally: t.close()
