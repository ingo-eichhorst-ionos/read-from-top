"""screen.py CMD [SECONDS ACTION]... : run CMD on a pty rendered by pyte; after
each wait, print the screen or send ACTION (python escapes). ACTION 'show' prints."""
import os, pty, sys, time, select, codecs, fcntl, termios, struct, pyte
COLS, ROWS = int(os.environ.get('COLS', 120)), int(os.environ.get('ROWS', 40))
CAST = os.environ.get('CAST'); T0 = time.time(); events = []; marks = []
pid, fd = pty.fork()
if pid == 0:
    os.environ['TERM'] = 'xterm-256color'; os.environ['COLUMNS']=str(COLS); os.environ['LINES']=str(ROWS)
    os.execvp('bash', ['bash', '-c', sys.argv[1]])  # NOSONAR: a test driver; running the given command is its job
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', ROWS, COLS, 0, 0))
screen = pyte.Screen(COLS, ROWS); stream = pyte.ByteStream(screen)
def pump(t):
    end = time.time() + t
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.05)
        if r:
            try: d = os.read(fd, 65536)
            except OSError: return
            if b'\x1b[6n' in d: os.write(fd, b'\x1b[%d;%dR' % (screen.cursor.y+1, screen.cursor.x+1))
            stream.feed(d); events.append([round(time.time()-T0, 3), 'o', d.decode('utf8', 'replace')])
def show(label):
    print(f'----- {label}'); [print(f'{i:2d}|{l.rstrip()}') for i, l in enumerate(screen.display) if l.strip()]
a = sys.argv[2:]
for i in range(0, len(a), 2):
    pump(float(a[i])); act = a[i+1]
    if act.startswith('mark:'): marks.append([round(time.time()-T0, 3), act[5:]]); continue
    if act.startswith('show'): show(act)
    elif act.startswith('click:'):
        want = act[6:]; hit = [(y, l.find(want)) for y, l in enumerate(screen.display) if want in l]
        if not hit: print(f'----- {want!r} not on screen'); continue
        y, x = hit[-1]; print(f'----- click {want!r} at row {y} col {x}')
        os.write(fd, b'\x1b[<0;%d;%dM\x1b[<0;%d;%dm' % (x+2, y+1, x+2, y+1))
    else: os.write(fd, codecs.decode(act, 'unicode_escape').encode('latin1'))
pump(0.5); show('end')
if CAST:
    import json
    with open(CAST, 'w') as f:
        f.write(json.dumps({'version': 2, 'width': COLS, 'height': ROWS}) + '\n')
        for e in events: f.write(json.dumps(e) + '\n')
    with open(CAST + '.marks.json', 'w') as f: json.dump(marks, f)
