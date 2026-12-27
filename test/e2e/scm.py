from harness import *
def prep(w):
    lines = read_lines(w, 'src/auth/token.ts'); lines[4] = 'export const t5 = 500\n'; lines[39] = 'export const t40 = 4000\n'; open(w + '/src/auth/token.ts', 'w').writelines(lines)
    write(w, 'src/auth/session.ts', SESSION.replace('return null', 'throw new Error(id)')); os.remove(w + '/src/gone.ts'); write(w, 'new file.md', 'hi\n')
def read_lines(w, n): return open(w + '/' + n).readlines()
t = start(160, 45, 'scm', prep); w = t.work
def ok(name, cond): print('PASS' if cond else 'FAIL', name); return cond
def status(): return git(w, 'status', '--short')
try:
    keys(t, ' ', ' ', 's'); expect(t, 'changes listed', section('Changes', 4)); keys(t, *'/token', gap=.08); keys(t, '\r', '\r', '\r'); expect(t, 'diff opens', 'export const t5 = 500'); t.pump(.5); show(t, 'diff')
    keys(t, 's'); expect(t, 'staged message', 'Staged'); d = git(w, 'diff', '--cached'); ok('only the first change is staged', 't5 = 500' in d and 't40 = 4000' not in d)
    expect(t, 'rest still shown', 't40 = 4000'); keys(t, 'x'); expect(t, 'discard asks', 'Discard this change?'); keys(t, 'y'); t.pump(1.2); ok('second change discarded', 't40 = 40\n' in read(t, 'src/auth/token.ts')); ok('first change kept', 't5 = 500' in read(t, 'src/auth/token.ts'))
    keys(t, 'q'); t.pump(.4); keys(t, ' ', 's', 'u'); t.pump(1.2); ok('discard undone', 't40 = 4000' in read(t, 'src/auth/token.ts')); show(t, 'after undo')
    keys(t, 'c'); keys(t, *'Raise t5', gap=.04); keys(t, '\r'); t.pump(.4); show(t, 'commit box'); keys(t, '\r'); expect(t, 'committed', 'Committed')
    ok('commit holds only the staged part', 't5 = 500' in git(w, 'show', 'HEAD') and 't40 = 4000' not in git(w, 'show', 'HEAD') and 'Raise t5' in git(w, 'log', '-1', '--format=%B')); t.pump(.5); print(status())
    keys(t, 'b'); expect(t, 'branches listed', 'feature/login'); keys(t, *'topic/new', gap=.05); t.pump(.3); show(t, 'branch picker'); keys(t, '\r', '\r'); expect(t, 'branch created', '⎇ topic/new'); ok('git agrees', git(w, 'branch', '--show-current').strip() == 'topic/new')
    keys(t, '/', *'new f', '\r', 'x'); expect(t, 'delete asks', 'Delete new'); keys(t, 'y'); t.pump(1); ok('new file deleted', not os.path.exists(w + '/new file.md')); keys(t, 'u'); t.pump(1); ok('new file restored', os.path.exists(w + '/new file.md'))
    write(w, '.git/hooks/pre-commit', '#!/bin/sh\necho ran > hook-ran\n'); os.chmod(w + '/.git/hooks/pre-commit', 0o755)
    keys(t, '\x1b', 'S'); t.pump(.8); keys(t, 'c'); keys(t, *'With hook', gap=.04); keys(t, '\r', '\r'); t.pump(2); show(t, 'commit hook hand-over'); ok('nothing committed yet', 'With hook' not in git(w, 'log', '--format=%s'))
    keys(t, '!'); t.pump(.4); show(t, 'shell mode'); keys(t, '\r'); expect(t, 'user runs it with the hook', lambda t: os.path.exists(w + '/hook-ran') and 'With hook' in git(w, 'log', '-1', '--format=%s'), 8); expect(t, 'list and message clear afterwards', lambda t: 'hook-ran' in t.text() and 'Staged  ' not in t.text() and 'Message (c' in t.text(), 6)
finally: t.close()
