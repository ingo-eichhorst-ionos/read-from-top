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
assistant('An index is a sorted copy of one or more columns, with a pointer back to each row. '
          'It lets the database find rows without reading the whole table.', 2)
user('Explain how a B-tree index finds a row, step by step.', 3)
sections = [
 ('The structure', 'A B-tree is a balanced tree of pages. Each page holds sorted keys and pointers. The root page sits on top, leaf pages at the bottom, and every leaf is the same distance from the root.'),
 ('Step 1: start at the root', 'The search reads the root page and compares the key it looks for with the keys stored there. Each key marks a boundary between two child pages.'),
 ('Step 2: pick a child', 'Between two boundaries lies exactly one child pointer. The search follows it one level down. A binary search inside the page keeps this fast even with hundreds of keys per page.'),
 ('Step 3: repeat down the levels', 'Every inner page works the same way. With 500 keys per page, three levels cover 125 million rows, so a lookup reads three or four pages.'),
 ('Step 4: read the leaf', 'The leaf page holds the key itself and the row\'s address. The database reads the row from the table, or answers from the index alone when it holds every column the query needs.'),
 ('Ranges', 'Leaf pages are linked left to right. For a range such as BETWEEN 10 AND 20 the search finds 10 once and then walks along the leaves until it passes 20.'),
 ('Writes', 'An insert puts the key into its leaf. A full leaf splits in two and pushes one key up to its parent, which can split in turn. That keeps the tree balanced.'),
 ('Costs', 'Every index makes writes slower and takes space. Index the columns you filter, join or sort on, and check with EXPLAIN that the planner uses them.'),
]
body = 'Here is how a lookup walks a B-tree, from the root down to the row.\n\n'
for title, text in sections:
    body += '## %s\n\n%s\n\n' % (title, text)
    body += '\n'.join('- %s' % s for s in ['Reads: one page per level', 'Compares: a binary search inside the page', 'Result: a pointer one level down']) + '\n\n'
body += 'In short: an index lookup costs a few page reads, while a full scan reads every page of the table.'
assistant(body, 4)
d = os.path.expanduser('~/.claude/projects/' + cwd.replace('/', '-'))
os.makedirs(d, exist_ok=True)
with open(os.path.join(d, sid + '.jsonl'), 'w') as f:
    for r in rows: f.write(json.dumps(r) + '\n')
print(d)
