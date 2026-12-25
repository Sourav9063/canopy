import sys, os, time, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from look import start, cmd
def stats(a): a = sorted(a); return f'n={len(a)} p50={a[len(a)//2]:.0f} p95={a[int(len(a)*.95)]:.0f} max={a[-1]:.0f} ms'
t = start(160, 45, 'latency')
try:
    base = []
    for i in range(40):
        want = '❯' + '\xa0' + 'z' * (i + 1); t.send('z'); a = time.time(); t.pump(1, lambda t: 'z' * (i + 1) in t.text()); base.append((time.time() - a) * 1e3); t.pump(random.uniform(.03, .09))
    print('typing in the normal prompt', stats(base))
    t.send('\x15'); t.pump(.5); cmd(t, '/spike-check', 2); cmd(t, '/spike-row')
    print('colors on line 1:', [t.screen.buffer[y][x].fg for y in range(45) for x in [9] if 'export async function f0' in t.screen.display[y]])
    out = []; miss = 0
    for i in range(150):
        want = f' L{i + 2} mode'; t.send('j'); a = time.time()
        if not t.pump(1, lambda t: want in t.text()): miss += 1
        out.append((time.time() - a) * 1e3); t.pump(random.uniform(.03, .09))
    print('cursor move in 5000-line file', stats(out), 'missed', miss)
finally: t.close()
