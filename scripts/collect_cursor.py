"""Collect Cursor usage from this Mac's local Cursor databases.

Usage: python3 -I scripts/collect_cursor.py data/raw/<machine-name>

Copies Cursor's global state.vscdb (it may be in use) and reads the chat
("composer") messages, then writes cursor_daily.csv: one row per day with
chats active, prompts typed, AI messages, and active minutes (gaps of 5
minutes or less between messages added up). Also prints a summary of
~/.cursor/ai-tracking, which scores git commits by who wrote the lines.

Cursor does not store token counts or the real model locally ("default" is
Auto), so neither is reported.
"""
import collections, csv, datetime, json, os, shutil, sqlite3, sys, tempfile

out = sys.argv[1]
home = os.path.expanduser('~')
src = os.path.join(home, 'Library/Application Support/Cursor/User/globalStorage/state.vscdb')
if not os.path.exists(src):
    sys.exit('No Cursor history on this Mac; skipping.')
tmp = tempfile.mkdtemp()
db_path = os.path.join(tmp, 'state.vscdb')
shutil.copy(src, db_path)
db = sqlite3.connect(db_path)


def ts(c):
    if isinstance(c, str):
        return datetime.datetime.fromisoformat(c.replace('Z', '+00:00')).astimezone()
    return datetime.datetime.fromtimestamp(c / 1000).astimezone()


events = []
for key, value in db.execute("select key, value from cursorDiskKV where key like 'bubbleId:%'"):
    try:
        d = json.loads(value)
    except (TypeError, ValueError):
        continue
    if not d.get('createdAt'):
        continue
    events.append((ts(d['createdAt']), key.split(':')[1], d.get('type')))
events.sort()

count = collections.defaultdict(collections.Counter)
chats = collections.defaultdict(set)
first, last = {}, {}
active = collections.Counter()
prev = None
for t, chat, kind in events:
    day = t.date().isoformat()
    count[day]['prompts' if kind == 1 else 'ai_messages'] += 1
    chats[day].add(chat)
    first.setdefault(day, t)
    last[day] = t
    if prev and prev.date() == t.date() and (t - prev).total_seconds() <= 300:
        active[day] += (t - prev).total_seconds() / 60
    prev = t

os.makedirs(out, exist_ok=True)
with open(os.path.join(out, 'cursor_daily.csv'), 'w', newline='') as f:
    w = csv.writer(f)
    w.writerow(['date', 'weekday', 'chats_active', 'prompts', 'ai_messages',
                'active_minutes', 'first_activity', 'last_activity'])
    for day in sorted(count):
        w.writerow([day, datetime.date.fromisoformat(day).strftime('%a'), len(chats[day]),
                    count[day]['prompts'], count[day]['ai_messages'], round(active[day]),
                    first[day].strftime('%H:%M'), last[day].strftime('%H:%M')])

print('days', len(count), 'prompts', sum(c['prompts'] for c in count.values()),
      'active hours', round(sum(active.values()) / 60, 1))

tracking = os.path.join(home, '.cursor/ai-tracking/ai-code-tracking.db')
if os.path.exists(tracking):
    t = sqlite3.connect(tracking)
    n, agent, hand, tab = t.execute('select count(*), sum(composerLinesAdded), sum(humanLinesAdded), '
                                    'sum(tabLinesAdded) from scored_commits').fetchone()
    print('scored commits, lines by agent, by hand, by tab:', n, agent, hand, tab)
    with open(os.path.join(out, 'cursor_lines.json'), 'w') as f:      # the lines card: who wrote the committed lines
        json.dump({'commits': n or 0, 'agent': agent or 0, 'hand': hand or 0, 'tab': tab or 0}, f)
shutil.rmtree(tmp)
