#!/usr/bin/env python3
"""Diff two introspect-*.json files (upstream vs patched). usage: diff-introspect.py <up.json> <pa.json> <out.json>"""
import json, sys, difflib
up, pa = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
ALL = {'ACL','BIND','CHECKOUT','CONNECT','COPY','HEAD','LINK','LOCK','M-SEARCH','MERGE','MKACTIVITY','MKCALENDAR','MKCOL','MOVE','NOTIFY','OPTIONS','PROPFIND','PROPPATCH','PURGE','QUERY','REBIND','REPORT','SEARCH','SOURCE','SUBSCRIBE','TRACE','UNBIND','UNLINK','UNLOCK','UNSUBSCRIBE'}
def routes(d):
    out = set(); 
    for r in d['routes']:
        m, p = r.split(' ', 1)
        out.add(('ALL-extra ' + p) if m in ALL else r)
    return out
def setdiff(a, b): return {'only_upstream': sorted(a - b), 'only_patched': sorted(b - a), 'common': len(a & b)}
res = {'routes': setdiff(routes(up), routes(pa)), 'providers': setdiff(set(up['providers']), set(pa['providers']))}
fi = {f['id']: f for f in up['inngest']}; fp = {f['id']: f for f in pa['inngest']}
res['inngest'] = {**setdiff(set(fi), set(fp)), 'trigger_changes': {k: {'upstream': fi[k]['triggers'], 'patched': fp[k]['triggers']} for k in fi if k in fp and (json.dumps(fi[k], sort_keys=True) != json.dumps(fp[k], sort_keys=True))}}
A, B = up['agentLogic'], pa['agentLogic']
al = {'toolKeys': setdiff(set(A['toolKeys']), set(B['toolKeys']))}
tu = {t['key']: t for t in A['tools']}; tp = {t['key']: t for t in B['tools']}
al['toolsCompared'] = len(set(tu) & set(tp)); al['toolDiffs'] = {}
for k in sorted(set(tu) & set(tp)):
    d = {}
    for f in ('id', 'description', 'inputSchema', 'outputSchema', 'mcp', 'hasExecute'):
        if json.dumps(tu[k][f], sort_keys=True) != json.dumps(tp[k][f], sort_keys=True):
            if f in ('inputSchema', 'outputSchema'):
                a = json.dumps(tu[k][f], indent=1, sort_keys=True).splitlines(); b = json.dumps(tp[k][f], indent=1, sort_keys=True).splitlines()
                d[f] = list(difflib.unified_diff(a, b, 'upstream', 'patched', lineterm='', n=1))
            else: d[f] = {'upstream': tu[k][f], 'patched': tp[k][f]}
    if d: al['toolDiffs'][k] = d
def agdiff(x, y):
    d = {}
    for f in ('id', 'name', 'description', 'toolKeys', 'hasModelFn', 'hasMemory'):
        if x.get(f) != y.get(f): d[f] = {'upstream': x.get(f), 'patched': y.get(f)}
    for c in x['instructions']:
        if x['instructions'][c] != y['instructions'].get(c):
            d.setdefault('instructions', {})[c] = list(difflib.unified_diff(x['instructions'][c].splitlines(), y['instructions'][c].splitlines(), 'upstream', 'patched', lineterm='', n=1))
    return d
al['top'] = agdiff(A['top'], B['top']); al['subagentKeys'] = setdiff(set(A['subagentKeys']), set(B['subagentKeys']))
al['specialists'] = {k: agdiff(A['specialists'][k], B['specialists'][k]) for k in A['specialists'] if k in B['specialists']}
al['toolNameConstants_equal'] = A['toolNameConstants'] == B['toolNameConstants']
al['supervisorToolNames_equal'] = A['supervisorToolNames'] == B['supervisorToolNames']
al['guards'] = {'gateSourceSame': A['guards'].get('gateSourceSha256') == B['guards'].get('gateSourceSha256'), 'firewallSourceSame': A['guards'].get('firewallSourceSha256') == B['guards'].get('firewallSourceSha256'),
  'outwardTools_equal': A['guards'].get('outwardTools') == B['guards'].get('outwardTools'), 'readOnlyTools_equal': A['guards'].get('readOnlyTools') == B['guards'].get('readOnlyTools'), 'firewallDefaults_equal': A['guards'].get('firewallDefaults') == B['guards'].get('firewallDefaults')}
al['mcp_exposed_equal'] = up['mcp'] == pa['mcp']
al['toolMapIdentical'] = (A['tools'] == B['tools']) and A['toolKeys'] == B['toolKeys']
res['agentLogic'] = al
json.dump(res, open(sys.argv[3], 'w'), indent=1)
print(json.dumps({k: (v if k != 'agentLogic' else {kk: (vv if not isinstance(vv, (dict, list)) else '...') for kk, vv in v.items()}) for k, v in res.items() if k in ('agentLogic',)}, indent=1)[:900])
print('routes only up/pa', len(res['routes']['only_upstream']), len(res['routes']['only_patched']), 'providers', len(res['providers']['only_upstream']), len(res['providers']['only_patched']), 'inngest', res['inngest']['only_upstream'], res['inngest']['only_patched'], list(res['inngest']['trigger_changes']))
