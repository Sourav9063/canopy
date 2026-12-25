"""Saves pictures of the main views, for looking at colors and spacing."""
from harness import *; import fake_model
from PIL import Image, ImageDraw, ImageFont
F = ImageFont.truetype('/System/Library/Fonts/Menlo.ttc', 14); W, H = 8.43, 17
def color(c, default): return default if c == 'default' else '#' + c if len(c) == 6 else {'brown': '#d29922'}.get(c, c)
def shot(t, name):
    s = t.screen; im = Image.new('RGB', (int(s.columns * W), s.lines * H), '#181818'); d = ImageDraw.Draw(im)
    for y in range(s.lines):
        for x in range(s.columns):
            c = s.buffer[y][x]; fg, bg = color(c.fg, '#cccccc'), color(c.bg, '#181818')
            if c.reverse: fg, bg = bg, fg
            if bg != '#181818': d.rectangle([x * W, y * H, (x + 1) * W, (y + 1) * H], fill=bg)
            if c.data.strip(): d.text((x * W, y * H), c.data, font=F, fill=fg)
    im.save(f'{HERE}/out/{name}.png')
def prep(w):
    write(w, 'src/auth/session.ts', SESSION.replace('return null', 'throw new Error(id)').replace('const s =', 'const session =').replace('}\n\n', '}\n// new helper below\n\n')); write(w, 'new file.md', 'hi\n'); git(w, 'add', 'new file.md')
work = f'{HERE}/out/run-shot/work'; f = work + '/src/auth/token.ts'
t = start(170, 46, 'shot', prep, port=fake_model.serve(work, [('Read', {'file_path': f}), ('Edit', {'file_path': f, 'old_string': 't3 = 3\n', 'new_string': 't3 = 33\nexport const extra = [t1, t2]\n'})]), settings={'permissions': {'defaultMode': 'acceptEdits'}})
try:
    keys(t, 'why '); keys(t, ' ', ' ', 'e'); t.pump(1.2); keys(t, *'/sess', gap=.1); keys(t, '\r', '\r'); t.pump(2.5); keys(t, 'j', 'w', 'v', 'j', 'e'); t.pump(.4); shot(t, 'file')
    keys(t, '\x1b', ' ', 's'); t.pump(.4); keys(t, *'/sess', '\r', '\r'); t.pump(1.5); shot(t, 'diff'); keys(t, 'q', 'c', *'Reject missing sessions'); t.pump(.3); shot(t, 'commit'); keys(t, '\x1b', ' ', '\x1b', '\x1b'); t.pump(.5)
    keys(t, 'RUNEDITS'); t.pump(.4); keys(t, '\r'); t.pump(8, lambda t: '▶ 1' in t.text()); shot(t, 'hint'); keys(t, ' ', ' ', 'r'); t.pump(1.5); shot(t, 'replay')
finally: t.close()
