import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from look import start, cmd, show, here
from fake_model import serve
base = os.path.abspath(here + '/../out/run-edits'); port = serve(base + '/work')
t = start(160, 45, 'edits', settings={'permissions': {'defaultMode': 'default', 'deny': ['Read(**/.env)']}}, extra={'ANTHROPIC_BASE_URL': f'http://127.0.0.1:{port}'})
try:
    cmd(t, '/spike-row'); t.send('jjj'); t.pump(.5); t.send('p'); t.pump(.4)
    cmd(t, 'RUNEDITS', 1); shown = 0
    for i in range(4):
        if not t.pump(6, lambda t: 'Do you want' in t.text() or 'REPLY LINE 6' in t.text()): break
        if 'REPLY LINE 6' in t.text(): break
        t.pump(.8); show(t, f'permission prompt {i}')
        t.send('\r' if i == 0 else '\x1b'); t.pump(1.5)
    t.pump(3); show(t, 'after the turn')
    for x in json.load(open(base + '/work/log.json')):
        if x['k'] == 'tool': print(json.dumps(x)[:330])
    print('files', sorted(os.listdir(base + '/work')), repr(open(base + '/work/ok.txt').read()))
finally: t.close()
