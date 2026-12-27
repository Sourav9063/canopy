"""Remote, blocked switch, conflicts, odd names, line staging, narrow window, permission prompt."""
from harness import *; import fake_model
mode = sys.argv[1]
def ok(name, cond): print('PASS' if cond else 'FAIL', name)
def prep(w):
    if mode == 'remote': git(w, 'init', '-q', '--bare', '../remote.git'); git(w, 'remote', 'add', 'origin', '../remote.git'); git(w, 'switch', '-q', 'feature/login'); write(w, 'README.md', 'branch version\n'); git(w, 'commit', '-qam', 'b'); git(w, 'switch', '-q', 'main'); write(w, 'README.md', 'my work\n')
    if mode in ('conflict', 'merge'):
        git(w, 'switch', '-q', 'feature/login'); write(w, 'README.md', '# Demo\n\nBranch\n'); git(w, 'commit', '-qam', 'b'); git(w, 'switch', '-q', 'main'); write(w, 'README.md', '# Demo\n\nMain\n'); git(w, 'commit', '-qam', 'm'); git(w, 'merge', 'feature/login', check=False)
        write(w, 'docs/my notes.md', 'one\nTWO\nthree'); git(w, 'mv', 'src/gone.ts', 'src/moved [1].ts'); open(w + '/bin.dat', 'wb').write(b'\0\1\2')
    if mode == 'lines': write(w, 'src/auth/token.ts', open(w + '/src/auth/token.ts').read().replace('t10 = 10\n', 't10 = 10\nadd A\nadd B\nadd C\n'))
work = f'{HERE}/out/run-more{mode}/work'
port = fake_model.serve(work, [('Write', {'file_path': work + '/asked.txt', 'content': 'x\n'})]) if mode == 'ask' else None
t = start(100 if mode == 'narrow' else 160, 45, 'more' + mode, prep, port=port, settings={'permissions': {'defaultMode': 'default'}} if mode == 'ask' else None); w = t.work
try:
    if mode == 'remote':
        keys(t, ' ', ' ', 's'); t.pump(1); expect(t, 'new branch reads publish', 'Publish Branch'); keys(t, 'c', '\r', '\t', '\r'); expect(t, 'publish asks first', 'as a new branch?'); keys(t, 'y'); expect(t, 'pushed', 'Pushed', 6); ok('remote has it', git(w, 'rev-parse', 'origin/main') == git(w, 'rev-parse', 'main'))
        expect(t, 'button is Push now', lambda t: '✓ Commit ─ Push ─' in t.text()); git(w, 'commit', '-q', '--allow-empty', '-m', 'more'); expect(t, 'counts commits to push', 'Push ↑1', 6); x, y = next((l.index('Push ↑1'), y) for y, l in enumerate(t.text().split('\n')) if 'Push ↑1' in l); t.send(f'\x1b[<0;{x+1};{y+1}M'); t.pump(.05); t.send(f'\x1b[<0;{x+1};{y+1}m'); t.pump(2); ok('click pushes', git(w, 'rev-parse', 'origin/main') == git(w, 'rev-parse', 'main')); ok('and commits nothing', git(w, 'status', '--short').strip() == 'M README.md'); keys(t, ' ', 's')
        keys(t, 'b'); t.pump(.8); keys(t, *'login', '\r', '\r'); expect(t, 'blocked switch offers a stash', 'Stash them', 5); keys(t, 'n'); t.pump(.3); ok('no means no', read(t, 'README.md') == 'my work\n'); keys(t, 'b'); t.pump(.8); keys(t, *'login', '\r', '\r'); t.pump(1); keys(t, 'y'); expect(t, 'switched', '⎇ feature/login', 5); ok('work is in the stash', 'Canopy: work on main' in git(w, 'stash', 'list') and read(t, 'README.md') == 'branch version\n')
    elif mode == 'conflict':
        keys(t, ' ', ' ', 's'); expect(t, 'conflict listed first', section('Conflicts', 1)); keys(t, '\r'); expect(t, 'opens at the marker', '<<<<<<< HEAD'); show(t, 'conflict'); keys(t, ' ', 's', *'/notes', '\r', '\r', '\r'); expect(t, 'name with a space', 'docs/my notes.md  Changes'); keys(t, SENTER); expect(t, 'quoted mention', '@"docs/my notes.md#L2"'); keys(t, 'q', *'/moved', '\r', '\r', '\r'); expect(t, 'pure rename', '+0 -0'); expect(t, 'and entered', lambda t: 'NORMAL' in t.text() and 'PREVIEW' not in t.text()); keys(t, 'q', *'/bin', '\r', '\r'); expect(t, 'binary explained', 'binary file')
        keys(t, *'/README', '\r', 's'); expect(t, 'asks about markers', 'still has conflict'); keys(t, 'y'); expect(t, 'resolved by staging', lambda t: '▾ Conflicts' not in t.text())
    elif mode == 'merge':
        unmerged = lambda: git(w, 'diff', '--name-only', '--diff-filter=U').split(); staged = lambda: git(w, 'diff', '--cached', '--name-only', '--diff-filter=u').split()
        keys(t, ' ', ' ', 's'); expect(t, 'conflict listed', section('Conflicts', 1)); keys(t, 'S'); expect(t, 'S leaves conflicts out', 'Conflicts are left out'); ok('but stages the rest', unmerged() == ['README.md'] and 'bin.dat' in staged())
        keys(t, 'U'); t.pump(1.2); ok('all unstaged', staged() == []); keys(t, 'g', 'g', 'j', 's'); expect(t, 'asks about markers', 'still has conflict'); keys(t, 'n'); t.pump(.6); ok('no leaves it alone', unmerged() == ['README.md'])
        write(w, 'README.md', '# Demo\n\nMain\n'); keys(t, 's'); expect(t, 'a resolved file is staged at once', lambda t: '▾ Conflicts' not in t.text()); ok('nothing is staged now', staged() == [] and unmerged() == [])
        keys(t, 'c', *'merge it', '\r', '\r', gap=.1); expect(t, 'merge is committed', 'Committed', 5); ok('with two parents', len(git(w, 'log', '-1', '--format=%P').split()) == 2); ok('and without the other changes', git(w, 'diff', 'HEAD~1', 'HEAD', '--name-only') == '' and '?? bin.dat' in git(w, 'status', '--short')); show(t, 'merged')
    elif mode == 'lines':
        keys(t, ' ', ' ', 's'); t.pump(1); keys(t, 'g', 'g', 'j', '\r', '\r'); expect(t, 'diff', 'add B'); keys(t, ']', 'c', 'j', 'V', 's'); t.pump(1.5); d = git(w, 'diff', '--cached'); ok('one line staged', '+add B' in d and 'add A' not in d and 'add C' not in d); ok('file untouched', 'add A\nadd B\nadd C' in read(t, 'src/auth/token.ts'))
        keys(t, 'q', 'g', 'g', 'j', '\r', '\r'); expect(t, 'staged diff', 'Staged'); t.pump(.5); keys(t, 's'); t.pump(1.5); ok('unstaged again', git(w, 'diff', '--cached') == ''); show(t, 'lines')
        keys(t, 'g', 'g', 'j', '\r', '\r'); t.pump(1); keys(t, 't'); t.pump(.4); show(t, 'unified'); keys(t, 'f'); t.pump(.4); expect(t, 'folded', 'unchanged lines')
    elif mode == 'narrow':
        keys(t, 'd', ' ', ' ', 's'); expect(t, 'source control above the prompt', 'Source Control'); keys(t, '\x1b'); t.pump(.6); expect(t, 'gone when left', lambda t: 'Source Control' not in t.text()); keys(t, ' ', ' ', 'f'); t.pump(.6); keys(t, *'tok', gap=.1); expect(t, 'finder', 'token.ts'); show(t, 'narrow finder'); keys(t, '\r', '\r'); expect(t, 'opens', 'export const t1 = 1'); keys(t, ' ', '?'); expect(t, 'help', 'Canopy keys'); show(t, 'help')
    else:
        keys(t, ' ', ' ', 'e'); t.pump(1.2); keys(t, *'/sess', gap=.1); keys(t, '\r', '\r'); t.pump(1.2); keys(t, ' ', 'p'); keys(t, 'RUNEDITS'); t.pump(.3); keys(t, '\r'); expect(t, 'permission prompt shows', 'Do you want', 10); t.pump(1); keys(t, '\r'); expect(t, 'answered', 'REPLY LINE 6', 8); ok('written', os.path.exists(w + '/asked.txt')); expect(t, 'file is back above the prompt', 'export async function refresh'); expect(t, 'hint', '▶ 1 edit by Claude'); keys(t, 'n', 'o'); t.pump(.3); ok('prompt works', 'no' in prompt(t))
finally: t.close()
