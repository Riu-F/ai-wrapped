"""Collect Claude Code and Cowork usage from this Mac's local transcripts.

Usage: python3 -I scripts/collect_claude.py data/raw/<machine-name>

Reads ~/.claude/projects (Claude Code) and, if present, the Claude desktop app's Cowork sessions, and writes:
  claude_daily.csv        one row per day: minutes Claude was active (gaps over 5 minutes left out), first and last activity
  claude_sessions.csv     one row per session: start, prompts typed, API calls, output tokens
  claude_month_model.csv  one row per month and model: input, output, cache-read and cache-write tokens (5-minute and 1-hour)
  claude_hours.csv        API calls by hour of the day

Only counts and times are written: no prompt text, no file paths, no project names.
Times are in this Mac's timezone.
"""
import collections, csv, glob, json, os, sys
from datetime import datetime

OUT = sys.argv[1] if len(sys.argv) > 1 else 'data/raw/this-mac'
HOME = os.path.expanduser('~')
ROOTS = [os.path.join(HOME, '.claude', 'projects'),
         os.path.join(HOME, 'Library', 'Application Support', 'Claude', 'local-agent-mode-sessions')]
GAP = 5 * 60
SKIP = ('<local-command', '<command-', '<system-reminder', '<task-notification', 'Caveat:')

def when(d):
    ts = d.get('timestamp') or d.get('_audit_timestamp')
    if not isinstance(ts, str): return None
    try: return datetime.fromisoformat(ts.replace('Z', '+00:00')).astimezone()
    except ValueError: return None

def session_of(path):
    parts = path.split(os.sep)
    for p in parts:
        if p.startswith('local_'): return p                      # a Cowork session
    if 'subagents' in parts: return parts[parts.index('subagents') - 1]
    return os.path.basename(path)[:-6]

seen, times = set(), collections.defaultdict(list)
sessions = collections.defaultdict(lambda: {'prompts': 0, 'calls': 0, 'out': 0, 'start': None})
mm = collections.defaultdict(collections.Counter)
hours = collections.Counter()

for root in ROOTS:
    for f in glob.glob(os.path.join(root, '**', '*.jsonl'), recursive=True):
        sid, sub = session_of(f), (os.sep + 'subagents' + os.sep) in f
        s = sessions[sid]
        for line in open(f, errors='ignore'):
            try: d = json.loads(line)
            except ValueError: continue
            if not isinstance(d, dict): continue
            t = when(d)
            if not t: continue
            times[t.date()].append(t)
            if s['start'] is None or t < s['start']: s['start'] = t
            msg = d.get('message') if isinstance(d.get('message'), dict) else {}
            if d.get('type') == 'user' and not sub and not d.get('isSidechain') and not d.get('isMeta') and msg.get('role') == 'user':
                c = msg.get('content')
                text = c if isinstance(c, str) else ' '.join(b.get('text', '') for b in c if isinstance(b, dict) and b.get('type') == 'text') if isinstance(c, list) else ''
                if text.strip() and not text.lstrip().startswith(SKIP): s['prompts'] += 1
            u = msg.get('usage')
            if d.get('type') != 'assistant' or not isinstance(u, dict): continue
            key = (msg.get('id'), d.get('requestId'))
            if key in seen: continue                             # streamed responses repeat; count each once
            seen.add(key)
            model = msg.get('model') or '?'
            if model == '<synthetic>': continue
            cc = u.get('cache_creation') or {}
            w5, w1 = cc.get('ephemeral_5m_input_tokens', 0), cc.get('ephemeral_1h_input_tokens', 0)
            w1 += max(0, (u.get('cache_creation_input_tokens') or 0) - w5 - w1)   # unlabelled writes: Claude Code's default is 1 hour
            m = mm[(t.strftime('%Y-%m'), model)]
            m['calls'] += 1; m['input'] += u.get('input_tokens') or 0; m['output'] += u.get('output_tokens') or 0
            m['cache_read'] += u.get('cache_read_input_tokens') or 0; m['cache_write_5m'] += w5; m['cache_write_1h'] += w1
            s['calls'] += 1; s['out'] += u.get('output_tokens') or 0
            hours[t.hour] += 1

def active(ts):
    ts = sorted(ts); return sum(g for g in ((b - a).total_seconds() for a, b in zip(ts, ts[1:])) if 0 < g <= GAP)

os.makedirs(OUT, exist_ok=True)
with open(os.path.join(OUT, 'claude_daily.csv'), 'w', newline='') as fh:
    w = csv.writer(fh); w.writerow(['date', 'minutes', 'first_activity', 'last_activity'])
    for day in sorted(times):
        ts = times[day]; w.writerow([day.isoformat(), round(active(ts) / 60), min(ts).strftime('%H:%M'), max(ts).strftime('%H:%M')])
with open(os.path.join(OUT, 'claude_sessions.csv'), 'w', newline='') as fh:
    w = csv.writer(fh); w.writerow(['start', 'prompts', 'api_calls', 'output_tokens'])
    for s in sorted((s for s in sessions.values() if s['start'] and s['prompts']), key=lambda s: s['start']):
        w.writerow([s['start'].isoformat(timespec='minutes'), s['prompts'], s['calls'], s['out']])
with open(os.path.join(OUT, 'claude_month_model.csv'), 'w', newline='') as fh:
    w = csv.writer(fh); w.writerow(['month', 'model', 'api_calls', 'input', 'output', 'cache_read', 'cache_write_5m', 'cache_write_1h'])
    for (month, model), m in sorted(mm.items()):
        w.writerow([month, model, m['calls'], m['input'], m['output'], m['cache_read'], m['cache_write_5m'], m['cache_write_1h']])
with open(os.path.join(OUT, 'claude_hours.csv'), 'w', newline='') as fh:
    w = csv.writer(fh); w.writerow(['hour', 'api_calls'])
    for h in range(24): w.writerow([h, hours[h]])

print(f'Claude: {len(times)} days, {sum(1 for s in sessions.values() if s["prompts"])} sessions, '
      f'{sum(m["output"] for m in mm.values()):,} output tokens -> {OUT}')
