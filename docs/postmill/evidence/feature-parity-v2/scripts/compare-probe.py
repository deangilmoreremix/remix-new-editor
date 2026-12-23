#!/usr/bin/env python3
"""Compare live probe results. usage: compare-probe.py <outDir> <upLabel> <paLabel> <out.json>"""
import json, sys, collections
d, ul, pl, out = sys.argv[1:5]
U = json.load(open(f'{d}/probe-{ul}.json')); P = json.load(open(f'{d}/probe-{pl}.json'))
def norm(r):
    if r is None or 'skipped' in (r or {}): return None
    return {k: {'status': v.get('status'), 'shape': v.get('shape')} for k, v in r.items()}
res = {'routes_up': len(U), 'routes_pa': len(P), 'only_up': sorted(set(U) - set(P)), 'only_pa': sorted(set(P) - set(U)), 'skipped_up': sum(1 for v in U.values() if 'skipped' in v), 'probed_up': sum(1 for v in U.values() if 'skipped' not in v)}
same = 0; status_diff = []; shape_diff = []
for k in sorted(set(U) & set(P)):
    a, b = norm(U[k]), norm(P[k])
    if a is None or b is None: continue
    sd = {w: (a[w]['status'], b[w]['status']) for w in a if a[w]['status'] != b[w]['status']}
    hd = {w: (a[w]['shape'], b[w]['shape']) for w in a if a[w]['status'] == b[w]['status'] and a[w]['shape'] != b[w]['shape']}
    if sd: status_diff.append({'route': k, 'status': sd})
    elif hd: shape_diff.append({'route': k, 'shape': {w: [json.dumps(x)[:300] for x in v] for w, v in hd.items()}})
    else: same += 1
res.update({'identical': same, 'status_diffs': status_diff, 'shape_diffs': shape_diff})
json.dump(res, open(out, 'w'), indent=1)
print({k: (v if not isinstance(v, list) else len(v)) for k, v in res.items()})
