import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from term import Term
here = os.path.dirname(os.path.abspath(__file__))
import json, shutil
def start(cols, rows, tag, settings=None, extra=None):
    base = os.path.abspath(here + '/../out/run-' + tag); shutil.rmtree(base, ignore_errors=True)
    os.makedirs(base + '/config'); os.makedirs(base + '/work')
    json.dump({"hasCompletedOnboarding": True, "theme": "dark", "customApiKeyResponses": {"approved": ["sk-ant-dummy-offline"[-20:]], "rejected": []}}, open(base + '/config/.claude.json', 'w'))
    json.dump({"permissions": {"deny": ["Read(**/.env)"]}, **(settings or {})}, open(base + '/config/settings.json', 'w'))
    for f in ('.env', 'ok.txt'): open(base + '/work/' + f, 'w').write('dummy\n')
    t = Term(cols, rows, ['--plugin-dir', here + '/../plugin'], base + '/work', base + '/config', extra); t.base = base
    t.pump(12, lambda t: 'Trust this' in t.text() or '? for shortcuts' in t.text()); t.pump(0.5)
    if 'Trust this' in t.text():
        t.send('\x1b[B'); t.pump(0.5); t.send('\r'); t.pump(8, lambda t: '? for shortcuts' in t.text()); t.pump(1)
    return t
def cmd(t, c, wait=1.5): t.send(c); t.pump(0.8); t.send('\r'); t.pump(wait)
def show(t, label):
    print('---', label)
    prev = None
    for l in t.text().split('\n'):
        if l != prev or l.strip(): print(l)
        prev = l
if __name__ == '__main__':
    t = start(int(sys.argv[1]), int(sys.argv[2]), sys.argv[3])
    try:
        for c in sys.argv[4:]: cmd(t, c); show(t, c)
    finally: t.close()
