"""Starts Claude Code with the built plugin in a throwaway repository and an isolated configuration."""
import json, os, re, shutil, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from term import Term
HERE = os.path.dirname(os.path.abspath(__file__)); PLUGIN = os.path.abspath(HERE + '/../../plugin')
SESSION = '''export async function refresh(id: string) {
  const s = await store.get(id)
  if (!s) return null
  return rotate(s)
}

export function audit(id: string) {
\tconsole.log("audit", id) // tab above
}
'''
def git(cwd, *a, check=True):
    env = {**os.environ, 'GIT_CONFIG_GLOBAL': '/dev/null', 'GIT_CONFIG_SYSTEM': '/dev/null'}
    return subprocess.run(['git', *a], cwd=cwd, env=env, capture_output=True, text=True, check=check).stdout
def write(root, name, text):
    p = os.path.join(root, name); os.makedirs(os.path.dirname(p), exist_ok=True); open(p, 'w').write(text)
def fixture(work):
    git(work, 'init', '-q', '-b', 'main'); git(work, 'config', 'user.name', 'Test'); git(work, 'config', 'user.email', 'test@example.invalid'); git(work, 'config', 'commit.gpgsign', 'false')
    write(work, 'src/auth/session.ts', SESSION); write(work, 'src/auth/token.ts', ''.join(f'export const t{i} = {i}\n' for i in range(1, 61)))
    write(work, 'src/db/index.ts', 'export {}\n'); write(work, 'README.md', '# Demo\n\nHello\n'); write(work, '.gitignore', 'build/\n.env\n'); write(work, '.env', 'SECRET=1\n')
    write(work, 'build/x.js', '1\n'); write(work, 'docs/my notes.md', 'one\ntwo\n'); write(work, 'src/gone.ts', 'export const gone = 1\n')
    git(work, 'add', '-A'); git(work, 'commit', '-qm', 'first'); git(work, 'branch', 'feature/login')
def start(cols, rows, tag, prepare=None, port=None, settings=None, base=None, name='work', env=None):
    base = base or f'{HERE}/out/run-{tag}'; shutil.rmtree(base, ignore_errors=True); work = f'{base}/{name}'; os.makedirs(base + '/config'); os.makedirs(work)
    json.dump({'hasCompletedOnboarding': True, 'theme': 'dark', 'customApiKeyResponses': {'approved': ['sk-ant-dummy-offline'[-20:]], 'rejected': []}}, open(base + '/config/.claude.json', 'w'))
    json.dump({'permissions': {'deny': ['Read(**/secret.ts)']}, **(settings or {})}, open(base + '/config/settings.json', 'w'))
    fixture(work)
    if prepare: prepare(work)
    # A port nobody listens on unless a stand-in model runs: these tests never reach the network
    t = Term(cols, rows, ['--plugin-dir', PLUGIN], work, base + '/config', {'ANTHROPIC_BASE_URL': f'http://127.0.0.1:{port or 9}', **(env or {})}); t.work = work; t.base = base; t.fails = 0
    t.pump(15, lambda t: 'Trust this' in t.text() or '? for shortcuts' in t.text()); t.pump(.5)
    if 'Trust this' in t.text(): t.send('\x1b[B'); t.pump(.4); t.send('\r'); t.pump(8, lambda t: '? for shortcuts' in t.text())
    t.pump(float(os.environ.get('CANOPY_SETTLE', 2.5)))  # mods finish loading a moment after the prompt shows
    if 'Make auto mode' in t.text(): t.send('\x1b'); t.pump(1)
    return t
def keys(t, *ks, gap=.12):
    for k in ks: t.send(k); t.pump(gap)
def show(t, label):
    print('---', label); print('\n'.join(l for l in t.text().split('\n') if l.strip()))
def expect(t, name, cond, wait=2.5):
    f = cond if callable(cond) else (lambda t: cond in t.text())
    ok = f(t) or t.pump(wait, f)
    print('PASS' if ok else 'FAIL', name)
    if not ok: t.fails += 1; show(t, 'screen at failure: ' + name)
    return ok
def section(name, count): return lambda t: re.search(rf'▾ {name}[ SU+−]+{count}\b', t.text())
def prompt(t):
    lines = t.text().split('\n'); at = [i for i, l in enumerate(lines) if l.lstrip().startswith('❯')]
    return lines[at[-1]].split('│')[0].replace('\xa0', ' ').strip() if at else ''
def read(t, name): return open(os.path.join(t.work, name)).read()
SENTER = '\x1b[13;2u'
