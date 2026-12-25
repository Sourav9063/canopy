import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from look import start, cmd
t = start(160, 45, 'burst')
def log(): return json.load(open(t.base + '/work/log.json'))
try:
    cmd(t, '/spike-row'); t.send('p'); t.pump(.4); t.send('my draft'); t.pump(.6); t.send('\t'); t.pump(.5); t.send('i'); t.pump(.5)
    for b in ['a', 'ab', 'ab\x7f', '\x7f\x7f', 'x\x7fy', 'ab\r', '\rab', 'ab\rcd', '\r\r', 'ab\x1b', '\x1b[D\x1b[D', 'q\x1b[D']:
        n = len([x for x in log() if x['k'] in ('key', 'edit')]); t.send(b); t.pump(.7)
        ev = [x for x in log() if x['k'] in ('key', 'edit')][n:]
        print(repr(b), '->', [('key', x['id']) if x['k'] == 'key' else ('edit', x['text'], x['start'], x['end'], x['draft'], x.get('key')) for x in ev], '| prompt', [l[:30].rstrip() for l in t.text().split('\n') if l.startswith('❯')][-1:])
        if b.endswith('\x1b'): t.send('i'); t.pump(.4)
finally: t.close()
