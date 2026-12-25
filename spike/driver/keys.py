import sys, os, json, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from look import start, cmd
random.seed(7)
def run():
    t = start(160, 45, 'keys')
    try:
        cmd(t, '/spike-row'); t.send('p'); t.pump(.3); t.send('my draft'); t.pump(.5); t.send('\t'); t.pump(.5)
        for name, b in [('esc', '\x1b'), ('space', ' '), ('S-enter kitty', '\x1b[13;2u'), ('S-enter vscode', '\x1b\r'), ('ctrl-d?', '\x04'), ('ctrl-u', '\x15'), ('ctrl-v', '\x16'), ('ctrl-r', '\x12'), ('G', 'G'), ('/', '/'), ('?', '?'), (':', ':'), ('tab', '\t'), ('ctrl-f', '\x06'), ('ctrl-b', '\x02'), ('ctrl-e', '\x05'), ('ctrl-y', '\x19'), ('ctrl-w', '\x17'), ('ctrl-o', '\x0f'), ('pgdn', '\x1b[6~')]:
            n = len(json.load(open(t.base + '/work/log.json'))); t.send(b); t.pump(0.45)
            print(f'{name:15}', [(x['k'], x.get('id'), x.get('via'), x.get('action')) for x in json.load(open(t.base + '/work/log.json'))[n:] if x['k'] in ('key', 'edit')])
        t.send('j' * 50); t.pump(1); print('burst of 50 j ->', t.text().split('mode=')[0][-6:].strip())
        for _ in range(100): t.send('j'); t.pump(0.01)
        t.pump(1); print('then 100 j at 10ms -> expect L151:', t.text().split('mode=')[0][-6:].strip())
        t.send('i'); t.pump(0.3)
        words = ' '.join(random.choice(['return', 'null', 'x=>y', 'Foo(1)', 'a  b', '"s"', '{}']) for _ in range(120)); i = 0
        while i < len(words):
            k = random.choice([1, 1, 1, 2, 3, 9]); t.send(words[i:i+k]); i += k; t.pump(random.choice([0, 0.002, 0.02]))
        para = 'pasted line one\nline two\nline three'
        t.send('\x1b[200~' + para + '\x1b[201~'); t.pump(1); t.send('END'); t.pump(1)
        got = ''
        for x in json.load(open(t.base + '/work/log.json')):
            if x['k'] == 'buf': got = x['buf']
        want = words + para + 'END'
        print('typed+pasted intact:', got == want, len(got), len(want))
        if got != want:
            d = next((i for i, (a, b) in enumerate(zip(got, want)) if a != b), min(len(got), len(want))); print('first diff', d, repr(got[d-15:d+25]), repr(want[d-15:d+25]))
        print('prompt row:', [l for l in t.text().split('\n') if l.startswith('❯')])
    finally: t.close()
run()
