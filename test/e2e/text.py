"""Text search: results by file and line, opening at a match, n and N; n and N in a diff."""
from harness import *
def prep(w):
    write(w, 'src/db/index.ts', 'export {}\n// session one\nconst a = 1\n// a Session and a session\n'); write(w, 'build/hidden.js', 'session\n'); write(w, 'notes.md', 'new session\n')
    s = open(w + '/src/auth/token.ts').read(); write(w, 'src/auth/token.ts', s.replace('t5 = 5\n', 't5 = 55\n').replace('t40 = 40\n', 't40 = 404\n'))
t = start(160, 45, 'text', prep); w = t.work
def bgs(row): return {t.screen.buffer[row][x].bg for x in range(8, 60)}
try:
    keys(t, 'why', ' ', ' ', 't'); t.pump(1.2); expect(t, 'search opens', 'Text search'); keys(t, *'session', gap=.1); expect(t, 'counts matches and files', '3 in 2 files', 5); show(t, 'typing')
    ok = lambda name, cond: print('PASS' if cond else 'FAIL', name)
    ok('lines are listed under their file', re.search(r'index\.ts.*\n.*2 // session one.*\n.*4 // a Session', t.text())); ok('ignored files are left out', 'hidden.js' not in t.text())
    keys(t, '\r', 'j', 'j', 'j', 'a'); expect(t, 'a adds the line', lambda t: '@src/db/index.ts#L2' in prompt(t)); keys(t, 'k')
    keys(t, '\r', '\r'); expect(t, 'file opens at its first match', ' 2:4 '); expect(t, 'results stay listed', '3 in 2 files'); show(t, 'opened')
    keys(t, 'n'); expect(t, 'n: next match', ' 4:6 '); keys(t, 'n'); expect(t, 'n: same line', ' 4:20 '); keys(t, 'n'); expect(t, 'n goes around', ' 2:4 '); keys(t, 'N'); expect(t, 'N goes back', ' 4:20 ')
    keys(t, ' ', 't'); t.pump(.4); keys(t, '/', *'zzqq', '\r'); expect(t, 'says when nothing matches', 'no matches', 5); keys(t, '\x1b'); t.pump(.4); expect(t, 'Esc closes the search', lambda t: 'Text search' not in t.text())
    keys(t, ' ', 's'); t.pump(.8); keys(t, *'/token', '\r', '\r', '\r'); expect(t, 'diff opens', 'export const t5 = 55'); t.pump(.6); row = lambda: next((l for l in t.text().split('\n') if 't40 = 404' in l), '')
    keys(t, 'n'); expect(t, 'n shows the next change', 't40 = 404'); keys(t, 'n'); expect(t, 'then says it was the last', 'Last change'); keys(t, 'N'); keys(t, 'N'); expect(t, 'N goes back to the first', 'First change'); show(t, 'end')
    keys(t, 'q', ' ', 's', 'c', *'fix it', gap=.1); keys(t, ' ', ' ', 'f'); expect(t, 'file search from the commit box', 'File search'); keys(t, *'tok', ' ', ' ', 't', gap=.1); expect(t, 'text search from file search', 'Text search'); expect(t, 'message kept without the spaces', lambda t: re.search(r'│ fix it +│', t.text()))
    keys(t, *'new', gap=.1); expect(t, 'found', '1 in 1 file', 5); keys(t, ' ', ' '); expect(t, 'leader keys shown', 'Space e s f'); keys(t, 's'); t.pump(.6); expect(t, 'to Source Control', 's stage  c commit'); expect(t, 'search text is clean', lambda t: re.search(r'> new +│', t.text()))
    keys(t, 'c', *'. a  x', gap=.1); expect(t, 'x after two spaces is a command', lambda t: re.search(r'│ fix it. a +│', t.text())); keys(t, *'.  see', gap=.1); expect(t, 'two spaces after a sentence stay', 'fix it. a.  see'); keys(t, ' '); t.pump(.6); keys(t, ' '); t.pump(.6); keys(t, 'f'); expect(t, 'slow spaces stay', 'see  f'); show(t, 'fields')
finally: t.close()
