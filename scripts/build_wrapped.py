"""Turn the collected counts into data/wrapped.json, the one file the cards read.

Usage: python3 -I scripts/build_wrapped.py [data/raw] [data/wrapped.json]

Reads every machine folder under data/raw (written by collect_claude.py and collect_cursor.py), adds them up, prices
the Claude tokens with scripts/pricing.json, and works out each card's numbers. Anything only you know (where you
work from, your own words for a card, the link in the footer) goes in data/answers.json, which overrides the
computed values; see data/answers.example.json.
"""
import collections, csv, glob, json, os, sys
from datetime import date, datetime, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'data', 'raw')
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, '..', 'data', 'wrapped.json')
PRICES = json.load(open(os.path.join(HERE, 'pricing.json')))
ANSWERS_PATH = os.path.join(os.path.dirname(OUT), 'answers.json')
ANSWERS = json.load(open(ANSWERS_PATH)) if os.path.exists(ANSWERS_PATH) else {}

def rows(name):
    for f in sorted(glob.glob(os.path.join(RAW, '*', name))):
        yield from csv.DictReader(open(f))

# ---- days: minutes with AI, from Claude and Cursor on every machine (a day on two machines counts both) ----
minutes, first_seen = collections.Counter(), {}
for r in rows('claude_daily.csv'):
    d = date.fromisoformat(r['date']); minutes[d] += int(r['minutes'])
    t = datetime.fromisoformat(f"{r['date']}T{r['first_activity']}")
    if d not in first_seen or t < first_seen[d][0]: first_seen[d] = (t, 'Claude')
for r in rows('cursor_daily.csv'):
    d = date.fromisoformat(r['date']); minutes[d] += int(r['active_minutes'])
    t = datetime.fromisoformat(f"{r['date']}T{r['first_activity']}")
    if d not in first_seen or t < first_seen[d][0]: first_seen[d] = (t, 'Cursor')
if not minutes: sys.exit(f'No data under {RAW}. Run the collect scripts first.')
year = max(minutes).year
days = sorted(d for d in minutes if d.year == year and minutes[d] > 0)

# ---- tokens, models and the cost ----
tok, unknown, cost = collections.Counter(), set(), 0.0
for r in rows('claude_month_model.csv'):
    if not r['month'].startswith(str(year)): continue
    model = r['model']
    for k in ('input', 'output', 'cache_read'): tok[(model, k)] += int(r[k])
    base = model.rsplit('-', 1)[0] if model.rsplit('-', 1)[-1].isdigit() and len(model.rsplit('-', 1)[-1]) == 8 else model
    p = PRICES['models'].get(base)
    if not p: unknown.add(model); continue
    cost += (int(r['input'])*p['input'] + int(r['output'])*p['output'] + int(r['cache_read'])*p['cache_read']
             + int(r['cache_write_5m'])*p['input']*PRICES['cache_write_5m_multiplier']
             + int(r['cache_write_1h'])*p['input']*PRICES['cache_write_1h_multiplier']) / 1e6
if unknown: print('No price for', ', '.join(sorted(unknown)), '- add them to scripts/pricing.json; left out of the cost.')

def pretty(model):
    parts = model.replace('claude-', '').split('-')
    parts = [p for p in parts if not (p.isdigit() and len(p) == 8)]          # drop a date suffix
    name = [p for p in parts if not p.isdigit()]; ver = [p for p in parts if p.isdigit()]
    return ' '.join(n.capitalize() for n in name) + (' ' + '.'.join(ver) if ver else '')

out_by_model = collections.Counter()
for (m, k), v in tok.items():
    if k == 'output': out_by_model[pretty(m)] += v
total_out = sum(out_by_model.values()) or 1
top_models = [{'name': n, 'output': v, 'share': round(v / total_out, 3)} for n, v in out_by_model.most_common(5)]

# ---- prompts and sessions ----
sessions = [r for r in rows('claude_sessions.csv') if r['start'].startswith(str(year))]
prompts = sum(int(s['prompts']) for s in sessions) + sum(int(r['prompts']) for r in rows('cursor_daily.csv') if r['date'].startswith(str(year)))

# ---- the first prompt of the year ----
first_day = days[0]; ft, tool = first_seen[first_day]

# ---- the top month, as a calendar ----
by_month = collections.Counter()
for d in days: by_month[d.month] += minutes[d]
top = max(by_month, key=by_month.get)
m0 = date(year, top, 1); n_days = ((m0.replace(month=top % 12 + 1, year=year + (top == 12))) - m0).days
month = {'name': m0.strftime('%B'), 'hours': round(by_month[top] / 60), 'start_weekday': m0.weekday(),
         'days': [minutes.get(m0 + timedelta(i), 0) for i in range(n_days)]}

# ---- the longest streak ----
best, run, start, best_span = 0, 0, None, (days[0], days[0])
for i, d in enumerate(days):
    if i and (d - days[i - 1]).days == 1: run += 1
    else: run, start = 1, d
    if run > best: best, best_span = run, (start, d)
fmt_day = lambda d: f'{d.day} {d.strftime("%B")}'

# ---- the busiest hour ----
hours = collections.Counter()
for r in rows('claude_hours.csv'): hours[int(r['hour'])] += int(r['api_calls'])
h = max(hours, key=hours.get) if hours else 15
h12 = f'{h % 12 or 12}{"am" if h < 12 else "pm"}'

# ---- the status: how prompts per session and output per session changed over the year ----
monthly = collections.defaultdict(lambda: [0, 0, 0])
for s in sessions:
    m = monthly[s['start'][:7]]; m[0] += 1; m[1] += int(s['prompts']); m[2] += int(s['output_tokens'])
full = [k for k in sorted(monthly) if monthly[k][0] >= 5]
status = {'title': 'Collaborator', 'line': f'I worked through <b>{len(sessions):,}</b> sessions with Claude this year.'}
if len(full) >= 4:
    a = [monthly[k] for k in full[:2]]; b = [monthly[k] for k in full[-2:]]
    pps = lambda g: sum(x[1] for x in g) / sum(x[0] for x in g); ops = lambda g: sum(x[2] for x in g) / sum(x[0] for x in g)
    dp, do = pps(b) / pps(a) - 1, ops(b) / ops(a) - 1
    if dp <= -0.2 and do >= 0.3:
        grew = 'doubled' if 1.8 <= do + 1 <= 2.3 else f'grew by {round(do * 100)}%'
        status = {'title': 'Delegator', 'line': f'I like to hand things over. My prompts per session fell by <b>{round(-dp * 100)}%</b>, while the work Claude did per session <b>{grew}</b>.'}
    elif dp >= 0.2:
        status = {'title': 'Conversationalist', 'line': f'I like to talk it through. My prompts per session rose by <b>{round(dp * 100)}%</b> over the year.'}

# ---- lines written by Cursor's agent against by hand ----
lines = collections.Counter()
for f in glob.glob(os.path.join(RAW, '*', 'cursor_lines.json')):
    for k, v in json.load(open(f)).items(): lines[k] += v

w = {
    'year': year,
    'footer': 'github.com/Riu-F/ai-wrapped',
    'minutes': sum(minutes[d] for d in days),
    'prompts': prompts,
    'tokens_output': sum(v for (m, k), v in tok.items() if k == 'output'),
    'tokens_cache_read': sum(v for (m, k), v in tok.items() if k == 'cache_read'),
    'api_cost_usd': int(round(cost, -2)) if cost >= 1000 else int(round(cost)),
    'first_prompt': {'tool': tool, 'date': fmt_day(ft), 'time': ft.strftime('%H:%M')},
    'top_models': top_models,
    'top_month': month,
    'place': {'title': f'At {h12}', 'line': f'My busiest hour with AI was <b>{h12}</b>.'},
    'status': status,
    'lines': {'tool': 'Cursor', 'agent': lines['agent'], 'hand': lines['hand']} if lines['agent'] else None,
    'streak': {'days': best, 'from': fmt_day(best_span[0]), 'to': fmt_day(best_span[1])},
}
for k, v in ANSWERS.items():                                    # your own answers win
    if k.startswith('_'): continue
    w[k] = {**w[k], **v} if isinstance(v, dict) and isinstance(w.get(k), dict) else v
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(w, open(OUT, 'w'), indent=2)
print(f"{OUT}: {w['minutes']:,} minutes, {w['prompts']:,} prompts, {w['tokens_output']/1e6:.1f}M output tokens, about ${w['api_cost_usd']:,} at API prices")
