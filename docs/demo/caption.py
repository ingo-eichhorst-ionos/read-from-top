"""caption.py: demo.cast + marks -> captioned.cast -> demo.gif, plus frameN.png after each step."""
import json, subprocess
lines = open('demo.cast').read().splitlines()
head = json.loads(lines[0]); events = [json.loads(l) for l in lines[1:]]
marks = json.load(open('demo.cast.marks.json'))
rows, cols = head['height'], head['width']; head['height'] = rows + 2
start = marks[0][0] - 1.0
def caption(text):
    pad = (cols - len(text)) // 2
    return f'\x1b7\x1b[{rows+1};1H\x1b[0m\x1b[2K\x1b[{rows+2};1H\x1b[2K{" "*pad}\x1b[1;38;5;222m{text}\x1b[0m\x1b8'
# The container is not logged in; that notice of Claude Code's has nothing to do with the mod.
notice = 'Not logged in · run /login'
for e in events: e[2] = e[2].replace(notice, ' ' * len(notice))
events += [[t, 'o', caption(text)] for t, text in marks]
events.sort(key=lambda e: e[0])
first = [e for e in events if e[0] <= start]; rest = [e for e in events if e[0] > start]
out = [[0.0, 'o', ''.join(e[2] for e in first)]] + [[round(e[0] - start, 3), 'o', e[2]] for e in rest]
with open('captioned.cast', 'w') as f:
    f.write(json.dumps(head) + '\n')
    for e in out: f.write(json.dumps(e) + '\n')
subprocess.run(['agg', '--font-size', '14', '--theme', 'monokai', '--last-frame-duration', '3', '--idle-time-limit', '60', 'captioned.cast', 'demo.gif'], check=True, capture_output=True)
import glob, os, shutil
for f in glob.glob('all_*.png'): os.remove(f)
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', 'demo.gif', '-vf', 'fps=10', 'all_%04d.png'], check=True)
frames = sorted(glob.glob('all_*.png'))
for i, (t, _) in enumerate(marks):
    shutil.copy(frames[min(len(frames) - 1, round((t - start + 2.0) * 10))], f'frame{i}.png')
