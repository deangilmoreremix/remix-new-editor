#!/usr/bin/env python3
"""F5 check. usage: check-instructions.py <before.json> <after.json> [upstream.json] -> prints a table, exit 1 on any violation.
For every agent (supervisor/flat top agent + 4 specialists) and every request context: after == before + RULES (byte exact, appended at the end),
tool keys/descriptions/schemas/guards identical, subagent and tool name constants identical."""
import json, sys
RULES = open(__file__.replace('check-instructions.py', 'publishing-rules.txt'), encoding='utf-8').read()
b, a = (json.load(open(p))['agentLogic'] for p in sys.argv[1:3])
bad = []; rows = []
def cmp(label, x, y):
    for ctx in x:
        ok = y.get(ctx) == x[ctx] + RULES
        rows.append((label, ctx, ok, len(x[ctx]), len(y.get(ctx, ''))))
        if not ok: bad.append(f'{label}/{ctx}')
cmp('top', b['top']['instructions'], a['top']['instructions'])
for k in b['specialists']:
    cmp(k, b['specialists'][k]['instructions'], a['specialists'][k]['instructions'])
for f in ('toolKeys', 'tools', 'supervisorEnabled', 'subagentKeys', 'toolNameConstants', 'supervisorToolNames', 'guards'):
    if json.dumps(b[f], sort_keys=True) != json.dumps(a[f], sort_keys=True): bad.append('unchanged field differs: ' + f)
for k in b['specialists']:
    for f in b['specialists'][k]:
        if f != 'instructions' and json.dumps(b['specialists'][k][f], sort_keys=True) != json.dumps(a['specialists'][k][f], sort_keys=True): bad.append(f'specialist {k}.{f} differs')
for f in b['top']:
    if f != 'instructions' and json.dumps(b['top'][f], sort_keys=True) != json.dumps(a['top'][f], sort_keys=True): bad.append(f'top.{f} differs')
if len(sys.argv) > 3:
    u = json.load(open(sys.argv[3]))['agentLogic']
    for ctx in u['top']['instructions']:
        if a['top']['instructions'][ctx] != u['top']['instructions'][ctx] + RULES and not a['top']['instructions'][ctx].startswith(u['top']['instructions'][ctx]): bad.append('upstream prefix lost: top/' + ctx)
for r in rows: print('%-10s %-14s appended-exactly=%s  before=%d after=%d' % r)
print('VIOLATIONS:', bad or 'none'); sys.exit(1 if bad else 0)
