"""screen.py CMD [SECONDS ACTION]... : run CMD on a pty rendered by pyte; after
each wait, do ACTION: 'show' prints the screen, 'click:TEXT' clicks the last TEXT
on screen, 'key:up' / 'key:down' press Alt+arrow, 'label:TEXT' names the next
step; anything else is sent as is (python escapes). With CAST set, it writes the
output as an asciicast and, next to it, each step with its time and place."""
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
    now = round(time.time()-T0, 3)
    if act.startswith('label:'): marks.append(dict(t=now, kind='label', text=act[6:])); continue
    if act.startswith('show'): show(act)
    elif act.startswith('click:'):
        want = act[6:]; hit = [(y, l.find(want)) for y, l in enumerate(screen.display) if want in l]
        if not hit: show('screen'); sys.exit(f'{want!r} not on screen')
        y, x = hit[-1]; print(f'----- click {want!r} at row {y} col {x}')
        marks.append(dict(t=now, kind='click', row=y, col=x + len(want) / 2))
        os.write(fd, b'\x1b[<0;%d;%dM\x1b[<0;%d;%dm' % (x+2, y+1, x+2, y+1))
    elif act.startswith('key:'):
        marks.append(dict(t=now, kind='key', key=act[4:]))
        os.write(fd, {'up': b'\x1b[1;3A', 'down': b'\x1b[1;3B'}[act[4:]])
    else: os.write(fd, codecs.decode(act, 'unicode_escape').encode('latin1'))
pump(0.5); show('end')
if CAST:
    import json
    with open(CAST, 'w') as f:
        f.write(json.dumps({'version': 2, 'width': COLS, 'height': ROWS}) + '\n')
        for e in events: f.write(json.dumps(e) + '\n')
    with open(CAST + '.steps.json', 'w') as f: json.dump(marks, f)
