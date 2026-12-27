"""Clicks a button many times and counts the clicks that do nothing."""
from harness import *
hold = float(sys.argv[1]); t = start(160, 45, 'clicks' + sys.argv[1]); lost = 0
def find(s): return next((l.index(s), y) for y, l in enumerate(t.text().split('\n')) if s in l)
def click(x, y):
    t.send(f'\x1b[<0;{x+1};{y+1}M'); t.pump(hold); t.send(f'\x1b[<0;{x+1};{y+1}m')
try:
    keys(t, ' ', ' ', 'e'); t.pump(1.5); keys(t, *'/README', gap=.1); keys(t, '\r', '\r', '\r'); t.pump(1.5)
    for i in range(14):
        x, y = find('⎇ main'); click(x, y)
        if not t.pump(2, lambda t: 'feature/login' in t.text()): lost += 1; print('lost', i, 'NORMAL' in t.text())
        keys(t, '\x1b'); t.pump(.4); x, y = find('Hello'); click(x, y); t.pump(.5)
    print('PASS' if lost == 0 else 'FAIL', 'hold', hold, 'lost', lost, 'of 14')
finally: t.close()
