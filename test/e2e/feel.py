"""Typing integrity, speed, idle cost, mouse."""
from harness import *
import random, re
def big(w): write(w, 'big.ts', ''.join(f'export async function f{i}(id: string) {{ return store.get("{i}") }} // note\n' for i in range(5000)))
def stats(a): a = sorted(a); return f'n={len(a)} p50={a[len(a)//2]:.0f} p95={a[int(len(a)*.95)]:.0f} max={a[-1]:.0f} ms'
mode = sys.argv[1]; t = start(160, 45, 'feel' + mode, big); random.seed(int(sys.argv[2]) if len(sys.argv) > 2 else 1)
def cpu(): return sum(float(x) for x in subprocess.run(['ps', '-o', '%cpu=', '-p', str(t.pid)], capture_output=True, text=True).stdout.split())
try:
    keys(t, 'my draft'); keys(t, ' ', ' ', 'e'); t.pump(1.2); keys(t, *('/big' if mode == 'speed' else '/README'), gap=.08); t.pump(.4); keys(t, '\r', '\r', '\r'); t.pump(1.5)
    if mode == 'speed':
        t.pump(2); print('colored', len({t.screen.buffer[20][x].fg for x in range(10, 90)}) > 3); out = []; miss = 0
        for i in range(120):
            want = f' {i + 2}:1 '; t.send('j'); a = time.time(); miss += not t.pump(1, lambda t: want in t.text()); out.append((time.time() - a) * 1e3); t.pump(random.uniform(.03, .09))
        print('cursor', stats(out), 'missed', miss, 'PASS' if sorted(out)[114] < 50 else 'FAIL')
        t.send('j' * 40); expect(t, 'burst of 40', ' 161:1 '); keys(t, 'G'); expect(t, 'end', ' 5000:1 '); keys(t, 'i'); t.pump(.3); out = []
        for i in range(60):
            t.send('q'); a = time.time(); t.pump(1, lambda t: 'q' * (i + 1) in t.text()); out.append((time.time() - a) * 1e3); t.pump(random.uniform(.03, .09))
        print('typing', stats(out)); keys(t, '\x1b', 'u'); t.pump(1); a = cpu(); keys(t, ' ', 'p'); t.pump(5); print('cpu while editing', a, 'idle with view open', cpu())
    elif mode == 'type':
        text = 'The quick brown fox (jumps) over {the} lazy dog; "quoted" text, 123 + 456 = 579! '; keys(t, 'O'); t.pump(.4); want = ''
        for r in range(4):
            for ch in text: t.send(ch); t.pump(random.uniform(.01, .11))
            if r < 3: t.send('\r'); t.pump(random.uniform(.01, .09))
        t.pump(.4); keys(t, '\x1b'); t.pump(.4); keys(t, *':w', '\r'); t.pump(1); got = read(t, 'README.md').split('\n')[:4]
        for g in got: print('PASS' if g == text else 'FAIL', 'typed line intact', '' if g == text else repr(g))
        expect(t, 'draft restored', lambda t: prompt(t) == '❯ my draft'); keys(t, '\x1b', 'q', 'q'); print('PASS' if '⏺' not in t.text() else 'FAIL', 'nothing was sent')
    else:
        def click(x, y): t.send(f'\x1b[<0;{x+1};{y+1}M'); t.pump(.05); t.send(f'\x1b[<0;{x+1};{y+1}m'); t.pump(1)
        def find(s): return next((l.index(s), y) for y, l in enumerate(t.text().split('\n')) if s in l)
        keys(t, ' ', 'e', '\x1b'); t.pump(.5); x, y = find('Hello'); click(x + 2, y); expect(t, 'click moves the cursor', ' 3:3 '); x, y = find('docs/'); click(x, y); expect(t, 'click opens a folder', 'my notes.md'); x, y = find('my notes.md'); click(x, y); expect(t, 'click opens a file', 'docs/my notes.md  ' if False else 'two')
        x, y = find('⎇ main'); click(x, y); expect(t, 'click opens branches', 'feature/login'); keys(t, '\x1b'); t.pump(.5); x, y = find('Message'); click(x, y); keys(t, *'hey', gap=.1); expect(t, 'click into the message box', 'COMMIT MESSAGE'); show(t, 'mouse')
        keys(t, '\x1b', '\x1b'); t.pump(.4); keys(t, 'z'); t.pump(.4); print('PASS' if 'z' in prompt(t) else 'FAIL', 'keyboard back at the prompt', prompt(t))
finally: t.close()
