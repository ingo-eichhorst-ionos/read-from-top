"""Runs a command on a pseudo terminal and answers its prompts, for testing
install.sh where no person types.

  pty-drive.py COMMAND [PATTERN ANSWER]...

Each PATTERN is a regular expression to wait for in the output; ANSWER is
then typed, with Python escapes (\\x1b[1;3A is Alt+Up, \\n is Enter).
ANSWER '<wait>' types nothing. Prints the whole output and exits with the
command's exit code (99 when a pattern never shows up, 98 when the command
still waits for input at the end)."""
import codecs, fcntl, os, pty, re, select, signal, struct, sys, termios, time

command, steps = sys.argv[1], sys.argv[2:]
pid, fd = pty.fork()
if pid == 0:
    os.environ.setdefault('TERM', 'xterm-256color')
    os.execvp('bash', ['bash', '-c', command])  # NOSONAR: a test driver; running the given command is its job
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', 40, 120, 0, 0))

output = b''


def pump(seconds):
    """Reads output for a while; False once the command has closed the terminal."""
    global output
    end = time.time() + seconds
    while time.time() < end:
        ready, _, _ = select.select([fd], [], [], 0.1)
        if ready:
            try:
                data = os.read(fd, 4096)
            except OSError:
                return False
            if not data:
                return False
            # Answer cursor position queries, as a real terminal does.
            for _ in range(data.count(b'\x1b[6n')):
                os.write(fd, b'\x1b[24;1R')
            output += data.replace(b'\x1b[6n', b'')
    return True


def text():
    return re.sub(r'\x1b\[[0-9;?]*[A-Za-z]', '', output.decode('utf8', 'replace')).replace('\r', '')


position = 0
for pattern, answer in zip(steps[0::2], steps[1::2]):
    deadline = time.time() + 30
    while True:
        match = re.compile(pattern).search(text(), position)
        if match:
            position = match.end()
            break
        if time.time() > deadline or not pump(0.3):
            print(text())
            print(f'### TIMEOUT waiting for {pattern!r}')
            sys.exit(99)
    time.sleep(0.3)
    if answer != '<wait>':
        os.write(fd, codecs.decode(answer, 'unicode_escape').encode('latin1'))

end = time.time() + 40
while time.time() < end and pump(1):
    pass
if time.time() >= end:
    os.kill(pid, signal.SIGKILL)
    os.waitpid(pid, 0)
    print(text())
    print('### STILL WAITING FOR INPUT')
    sys.exit(98)
_, status = os.waitpid(pid, 0)
print(text())
code = os.waitstatus_to_exitcode(status)
print(f'### EXIT {code}')
sys.exit(code)
