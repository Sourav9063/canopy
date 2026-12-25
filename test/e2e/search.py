"""Moving, adding and marking in search results: files, finder, Source Control."""
from harness import *
def prep(w):
    for n in ['src/auth/session.ts', 'src/db/index.ts', 'README.md']: open(w + '/' + n, 'a').write('// changed\n')
t = start(160, 45, 'search', prep); w = t.work
def ok(name, cond): print('PASS' if cond else 'FAIL', name)
def staged(): return git(w, 'diff', '--cached', '--name-only').split()
try:
    keys(t, 'see', ' ', ' ', 'e'); t.pump(1.2); keys(t, *'/.ts', gap=.1); expect(t, 'matches counted', '1 of 4'); show(t, 'typing')
    keys(t, '\r', 'j'); expect(t, 'j moves', '2 of 4'); keys(t, 'j', 'k'); expect(t, 'k moves back', '2 of 4'); show(t, 'results')
    keys(t, 'a'); expect(t, 'a adds one file', lambda t: prompt(t).count('@src/') == 1)
    keys(t, 'g', 'g', 'm', 'm'); expect(t, 'm marks and moves on', lambda t: '2 marked' in t.text() and '3 of 4' in t.text())
    keys(t, 'a'); expect(t, 'a adds the marked files', lambda t: prompt(t).count('@src/') == 3 and 'marked' not in t.text())
    keys(t, 'G'); expect(t, 'G goes to the last', '4 of 4'); keys(t, '\x1b'); expect(t, 'Esc brings the tree back', lambda t: ' of 4' not in t.text() and 'README.md' in t.text())
    keys(t, *'/zzz', '\r'); expect(t, 'no matches said', 'no matches'); keys(t, 'j', 'a', 'm', '\r', '\x1b'); expect(t, 'and harmless', lambda t: prompt(t).count('@') == 3)
    keys(t, ' ', 'f'); t.pump(.8); keys(t, *'token', gap=.1); keys(t, '\r', 'a'); expect(t, 'finder adds from its list', lambda t: '@src/auth/token.ts' in prompt(t)); show(t, 'finder')
    keys(t, 'm', '\x1b', '\x1b'); t.pump(.3); keys(t, ' ', 's'); t.pump(.5); expect(t, 'all changes', section('Changes', 3))
    keys(t, *'/.ts', '\r'); expect(t, 'changes filtered', section('Changes', 2)); keys(t, 'S'); t.pump(1.5); ok('S stages only the matches', staged() == ['src/auth/session.ts', 'src/db/index.ts'])
    keys(t, '\x1b'); expect(t, 'the rest is back', section('Changes', 1)); show(t, 'end')
    def click(x, y): t.send(f'\x1b[<0;{x+1};{y+1}M'); t.pump(.05); t.send(f'\x1b[<0;{x+1};{y+1}m'); t.pump(1.2)
    def find(s): return next((l.index(s), y) for y, l in enumerate(t.text().split('\n')) if s in l)
    x, y = find('S +'); click(x + 2, y); ok('+ stages the section', len(staged()) == 3); x, y = find('U −'); click(x + 2, y); ok('− unstages it', staged() == [])
    keys(t, '+'); t.pump(1.2); ok('+ key stages all', len(staged()) == 3); keys(t, '-'); t.pump(1.2); ok('- key unstages all', staged() == [])
    top = t.text().split('\n')[0]; ok('title and close mark share a row', '╭─ work' in top and '✕' in top)
    x, y = find('✕'); click(x, y); expect(t, 'closing leaves no border behind', lambda t: '╭─ work' not in t.text() and 'Spc s ─' not in t.text())
finally: t.close()
