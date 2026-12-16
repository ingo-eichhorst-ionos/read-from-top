"""overlay.py: demo.cast + demo.cast.steps.json -> demo.gif. Renders the session
with agg, then draws on each frame what the viewer cannot see in a terminal: the
mouse pointer and a ring where it clicks, and a key bar under the screen whose
Option/Alt and arrow keys light up while pressed. Needs agg, ffmpeg and Pillow."""
import glob, json, math, os, subprocess
from PIL import Image, ImageDraw, ImageFont

FONT_SIZE, LINE_HEIGHT, FPS = 18, 1.4, 10
BAR = 64                                       # height of the key bar under the screen
BG, DIM, DIM_TEXT, LIT, LIT_TEXT = (30, 31, 28), (58, 59, 53), (150, 150, 140), (230, 219, 116), (39, 40, 34)
RING = (249, 38, 114)                          # the click ring: monokai pink, stands out from the text

lines = open('demo.cast').read().splitlines()
head = json.loads(lines[0]); events = [json.loads(l) for l in lines[1:]]
steps = json.load(open('demo.cast.steps.json'))
rows, cols = head['height'], head['width']
start = steps[0]['t'] - 1.0
# The container is not logged in; that notice of Claude Code's has nothing to do with the mod.
notice = 'Not logged in · run /login'
for e in events: e[2] = e[2].replace(notice, ' ' * len(notice))
first = [e for e in events if e[0] <= start]; rest = [e for e in events if e[0] > start]
out = [[0.0, 'o', ''.join(e[2] for e in first)]] + [[round(e[0] - start, 3), 'o', e[2]] for e in rest]
with open('trimmed.cast', 'w') as f:
    f.write(json.dumps(head) + '\n')
    for e in out: f.write(json.dumps(e) + '\n')
for s in steps: s['t'] = round(s['t'] - start, 3)
subprocess.run(['agg', '--font-size', str(FONT_SIZE), '--line-height', str(LINE_HEIGHT), '--theme', 'monokai',
                '--last-frame-duration', '3', '--idle-time-limit', '60', 'trimmed.cast', 'plain.gif'], check=True, capture_output=True)
for f in glob.glob('raw_*.png') + glob.glob('out_*.png'): os.remove(f)
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', 'plain.gif', '-vf', f'fps={FPS}', 'raw_%04d.png'], check=True)
frames = sorted(glob.glob('raw_*.png'))

W, H = Image.open(frames[0]).size
line = FONT_SIZE * LINE_HEIGHT; pad = (H - rows * line) / 2; cell = (W - 2 * pad) / cols
def at(row, col): return pad + col * cell, pad + (row + 0.5) * line   # pixel centre of a cell

def font(size):
    for name in ['/System/Library/Fonts/SFNS.ttf', '/System/Library/Fonts/Helvetica.ttc',
                 '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 'DejaVuSans.ttf', 'Arial.ttf']:
        try: return ImageFont.truetype(name, size)
        except OSError: pass
    return ImageFont.load_default(size=size)
KEY_FONT, LABEL_FONT = font(17), font(19)

def arrow(d, cx, cy, up, color):
    s = 1 if up else -1                         # head at cy - 9s, shaft to cy + 9s
    d.polygon([(cx, cy - 10 * s), (cx - 8, cy - 1 * s), (cx + 8, cy - 1 * s)], fill=color)
    d.rectangle([cx - 2.5, min(cy - 1 * s, cy + 9 * s), cx + 2.5, max(cy - 1 * s, cy + 9 * s)], fill=color)

def key(d, x, y, w, h, lit, label=None, up=None):
    d.rounded_rectangle([x, y, x + w, y + h], radius=7, fill=LIT if lit else DIM,
                        outline=(255, 255, 255) if lit else (80, 81, 74), width=2 if lit else 1)
    color = LIT_TEXT if lit else DIM_TEXT
    if label: d.text((x + w / 2, y + h / 2), label, font=KEY_FONT, fill=color, anchor='mm')
    else: arrow(d, x + w / 2, y + h / 2, up, color)

def pointer(d, x, y):
    pts = [(0, 0), (0, 24), (6, 18), (10, 28), (14, 26), (10, 17), (18, 17)]
    d.polygon([(x + a, y + b) for a, b in pts], fill=(255, 255, 255), outline=(0, 0, 0), width=2)

def ease(u): u = max(0.0, min(1.0, u)); return 1 - (1 - u) ** 3

keys = [s for s in steps if s['kind'] == 'key']; clicks = [s for s in steps if s['kind'] == 'click']
labels = [s for s in steps if s['kind'] == 'label']
for i, path in enumerate(frames):
    t = i / FPS
    src = Image.open(path).convert('RGB')
    im = Image.new('RGB', (W, H + BAR), BG); im.paste(src, (0, 0))
    d = ImageDraw.Draw(im)
    for c in clicks:                            # the pointer glides in, rings the button, clicks
        tx, ty = at(c['row'], c['col'])
        if c['t'] - 1.8 <= t <= c['t'] + 1.0:
            u = ease((t - (c['t'] - 1.8)) / 0.8)
            fx, fy = W * 0.55, H * 0.35
            px, py = fx + (tx - fx) * u, fy + (ty - fy) * u
            if c['t'] - 1.0 <= t <= c['t'] + 0.1:   # only while the button is still there
                d.ellipse([tx - 40, ty - 21, tx + 40, ty + 21], outline=RING, width=4)
            if c['t'] <= t <= c['t'] + 0.6:     # the click: a ring that spreads and thins out
                r = 20 + 50 * (t - c['t']) / 0.6
                d.ellipse([tx - r * 1.6, ty - r, tx + r * 1.6, ty + r], outline=RING, width=max(1, round(4 - 5 * (t - c['t']))))
            pointer(d, px + 6, py + 7)              # the tip just under the label, not over it
    lit = {k['key'] for k in keys if k['t'] - 0.05 <= t <= k['t'] + 1.2}
    clicking = any(c['t'] - 0.05 <= t <= c['t'] + 1.2 for c in clicks)
    y, h = H + 12, BAR - 24
    x = 24
    key(d, x, y, 112, h, bool(lit), 'option / alt'); x += 112 + 10
    d.text((x + 6, y + h / 2), '+', font=KEY_FONT, fill=DIM_TEXT, anchor='mm'); x += 22
    key(d, x, y, 44, h, 'up' in lit, up=True); x += 54
    key(d, x, y, 44, h, 'down' in lit, up=False); x += 64
    key(d, x, y, 76, h, clicking, 'click')
    now = [l for l in labels if l['t'] <= t]
    if now and now[-1]['text']:
        d.text((W - 24, y + h / 2), now[-1]['text'], font=LABEL_FONT, fill=LIT, anchor='rm')
    im.save('out_%04d.png' % i)
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-framerate', str(FPS), '-i', 'out_%04d.png', '-vf',
                'split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
                'demo.gif'], check=True)
for s in steps:                                  # a still per step, to check the overlays by eye
    if s['kind'] != 'label':
        n = min(len(frames) - 1, round((s['t'] + 0.3) * FPS))
        Image.open('out_%04d.png' % n).save(f"step_{s['kind']}_{n:04d}.png")
