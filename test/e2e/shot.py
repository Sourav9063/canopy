"""Draws the README pictures in docs/images from the running plugin. Needs macOS fonts."""
from harness import *; import fake_model
from PIL import Image, ImageDraw, ImageFont
SCALE = 2; SIZE = 14 * SCALE; W, H = 8.43 * SCALE, 17 * SCALE; TERMINAL = '#0d1117'
F, BOLD = (ImageFont.truetype('/System/Library/Fonts/Menlo.ttc', SIZE, index=i) for i in (0, 1)); SYMBOLS = ImageFont.truetype('/System/Library/Fonts/Apple Symbols.ttf', SIZE)
IMAGES = os.path.abspath(HERE + '/../../docs/images'); FOOTER_ROWS = 3
def color(c, default): return default if c == 'default' else '#' + c if len(c) == 6 else {'brown': '#d29922'}.get(c, c)
def font(cell): return SYMBOLS if cell.data in '⎇⏵' else BOLD if cell.bold else F
def shot(t, name, left=0):
    s = t.screen; rows = s.lines - FOOTER_ROWS; im = Image.new('RGB', (int(s.columns * W), rows * H), TERMINAL); d = ImageDraw.Draw(im)
    for y in range(rows):
        for x in range(s.columns):
            c = s.buffer[y][x]; fg, bg = color(c.fg, '#e6edf3'), color(c.bg, TERMINAL)
            if c.reverse: fg, bg = bg, fg
            if bg != TERMINAL: d.rectangle([x * W, y * H, (x + 1) * W, (y + 1) * H], fill=bg)
            if c.data == '─': d.line([x * W, (y + .5) * H, (x + 1) * W, (y + .5) * H], fill=fg, width=SCALE)
            elif c.data == '│': d.line([(x + .5) * W, y * H, (x + .5) * W, (y + 1) * H], fill=fg, width=SCALE)
            elif c.data.strip(): d.text((x * W, y * H), c.data, font=font(c), fill=fg)
    os.makedirs(IMAGES, exist_ok=True); im.crop((int(left * W), 0, im.width, im.height)).quantize(128).save(f'{IMAGES}/{name}.png', optimize=True)
def prep(w):
    write(w, 'src/auth/session.ts', SESSION.replace('return null', 'throw new Error(id)').replace('const s =', 'const session =').replace('if (!s)', 'if (!session)').replace('rotate(s)', 'rotate(session)').replace('}\n\n', '}\n// new helper below\n\n'))
    write(w, 'docs/guide.md', '# Guide\n'); git(w, 'add', 'docs/guide.md'); write(w, 'notes/todo.md', '- tests\n')
base = '/private/tmp/canopy-shot'; work = base + '/demo'; f = work + '/src/auth/token.ts'
t = start(160, 44, 'shot', prep, port=fake_model.serve(work, [('Read', {'file_path': f}), ('Edit', {'file_path': f, 'old_string': 't3 = 3\n', 'new_string': 't3 = 33\nexport const extra = [t1, t2]\n'})]), settings={'permissions': {'defaultMode': 'acceptEdits'}}, base=base, name='demo', env={'TERM_PROGRAM': 'WezTerm'})
try:
    keys(t, 'why '); keys(t, ' ', ' ', 'e'); t.pump(1.2); keys(t, *'/sess', gap=.1); keys(t, '\r', '\r', '\r'); t.pump(2); keys(t, ' ', 'e', '\x1b'); t.pump(.5); keys(t, ' ', 'o'); t.pump(.6); keys(t, 'j', 'w', 'v', 'j', 'e'); t.pump(.4); shot(t, 'editor')
    keys(t, '\x1b', ' ', 'e', *'/.ts', gap=.1); keys(t, '\r', 'm', 'm'); t.pump(.4); shot(t, 'search'); keys(t, 'm', 'k', 'm', '\x1b', '\x1b')
    keys(t, ' ', 's'); t.pump(.4); keys(t, *'/sess', '\r', '\r', '\r'); t.pump(1.5); shot(t, 'diff'); keys(t, 'q', ' ', 's', 'c', *'Reject missing sessions'); t.pump(.3); shot(t, 'source-control', left=121); keys(t, '\x1b', ' ', '\x1b', '\x1b'); t.pump(.5)
    keys(t, ' ', ' ', 'f'); t.pump(.6); keys(t, *'ts', gap=.1); keys(t, '\r', 'm', 'j', 'm'); t.pump(.4); shot(t, 'file-search', left=121); keys(t, '\x1b', '\x1b', ' ', 'p'); t.pump(.5)
    keys(t, ' ', ' ', 't'); t.pump(.6); keys(t, *'session', gap=.1); t.pump(1.2); keys(t, '\r', 'j', 'j', '\r', '\r'); t.pump(1.5); shot(t, 'text-search'); keys(t, ' ', 't', '\x1b', ' ', '\x1b', ' ', 'p'); t.pump(.5)
    keys(t, 'RUNEDITS'); t.pump(.4); keys(t, '\r'); t.pump(8, lambda t: '▶ 1' in t.text()); keys(t, ' ', ' ', 'r'); t.pump(1.5); shot(t, 'replay')
finally: t.close(); shutil.rmtree(base, ignore_errors=True)
