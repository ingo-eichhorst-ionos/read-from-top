"""Writes a demo session with one long reply: fixture.py <cwd> <session-id>."""
import datetime, json, os, re, sys, uuid
cwd, sid = sys.argv[1], sys.argv[2]
# Both name a file under ~/.claude/projects: accept only a plain absolute path and a UUID.
if not re.fullmatch(r'(/[A-Za-z0-9._-]+)+', cwd) or '..' in cwd.split('/'):
    sys.exit('cwd must be a plain absolute path')
sid = str(uuid.UUID(sid))
now = datetime.datetime(2026, 12, 16, 12, 0, tzinfo=datetime.timezone.utc)
def stamp(i): return (now + datetime.timedelta(seconds=i)).isoformat().replace('+00:00', 'Z')
base = dict(isSidechain=False, userType='external', entrypoint='cli', cwd=cwd, sessionId=sid, version='2.1.348', gitBranch='')
rows, parent = [], None
def user(text, i):
    global parent
    u = str(uuid.uuid4()); rows.append(dict(base, parentUuid=parent, type='user', uuid=u, timestamp=stamp(i),
        message=dict(role='user', content=text))); parent = u
def assistant(text, i):
    global parent
    u = str(uuid.uuid4()); rows.append(dict(base, parentUuid=parent, type='assistant', uuid=u, timestamp=stamp(i),
        requestId='req_demo%d' % i, message=dict(model='claude-opus-5-5', id='msg_demo%d' % i, type='message', role='assistant',
        content=[dict(type='text', text=text)], stop_reason='end_turn', stop_sequence=None,
        usage=dict(input_tokens=1, output_tokens=1)))); parent = u
user('What does a database index do?', 1)
assistant('A sorted copy of some columns, with a pointer to each row, so the database skips the full scan.', 2)
user('Explain how a B-tree index finds a row, step by step.', 3)
# Short, distinct sections, so the top, the middle and the end of the reply look different.
sections = [
 ('1. Start at the root', 'Read the root page and compare the key with its boundaries.'),
 ('2. Pick a child', 'Follow the one pointer between the two boundaries around the key.'),
 ('3. Go down the levels', 'Each inner page works the same; three levels cover millions of rows.'),
 ('4. Read the leaf', 'The leaf holds the key and the address of the row.'),
 ('5. Ranges', 'Leaves are linked, so a range walks along them.'),
 ('6. Writes', 'A full leaf splits and pushes one key up, which keeps the tree balanced.'),
 ('7. Costs', 'Every index slows writes and takes space.'),
]
body = 'A lookup walks the tree from the root down to the row.\n\n'
for title, text in sections:
    body += '## %s\n\n%s\n\n' % (title, text)
body += 'In short: a few page reads instead of a full scan.'
assistant(body, 4)
d = os.path.expanduser('~/.claude/projects/' + cwd.replace('/', '-'))
os.makedirs(d, exist_ok=True)
with open(os.path.join(d, sid + '.jsonl'), 'w') as f:
    for r in rows: f.write(json.dumps(r) + '\n')
print(d)
