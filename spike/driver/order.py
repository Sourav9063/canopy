import sys, os, json, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from look import start, cmd
seed = int(sys.argv[1]); human = sys.argv[2] == 'human'; random.seed(seed)
t = start(160, 45, f'order{seed}{sys.argv[2]}')
try:
    cmd(t, '/spike-row'); t.send('p'); t.pump(.4); t.send('my draft'); t.pump(.6); t.send('\t'); t.pump(.5); t.send('i'); t.pump(.4)
    want = ''; leaks = 0; sent = 0
    def look():
        global leaks
        row = [l for l in t.text().split('\n') if l.startswith('❯')]
        if row and row[-1].split('│')[0].rstrip() not in ('❯\xa0my draft', '❯\xa0-- INSERT -- (Esc to stop)'): leaks += 1
    for _ in range(500 if human else 700):
        r = random.random()
        if r < .08: t.send('\r'); want += '\n'
        elif r < .16 and want: t.send('\x7f'); want = want[:-1]
        elif r < .18: p = 'paste\nof two (lines)'; t.send('\x1b[200~' + p + '\x1b[201~'); want += p
        else:
            c = ''.join(random.choice('abc {}()=>"x1 ') for _ in range(random.choice([1] * 30 + [2] if human else [1, 1, 1, 2, 3, 8]))); t.send(c); want += c
        sent += 1; t.pump(random.uniform(.03, .12) if human else random.choice([0, 0, .002, .01, .03])); look()
    t.pump(1.5)
    got = [x['buf'] for x in json.load(open(t.base + '/work/log.json')) if x['k'] == 'buf'][-1]
    t.send('\x1b'); t.pump(.6); print('draft after Esc:', [l.split('│')[0].rstrip() for l in t.text().split('\n') if l.startswith('❯')][-1:], 'sent to model:', 'my draft' in t.text().split('mode=')[0])
    d = next((i for i, (a, b) in enumerate(zip(got, want)) if a != b), min(len(got), len(want)))
    print(f'{sys.argv[2]} seed {seed}: {sent} inputs, intact={got == want} ({len(got)}/{len(want)}), frames with changed draft={leaks}', '' if got == want else f'first diff {d}: {got[d-8:d+12]!r} vs {want[d-8:d+12]!r}')
finally: t.close()
