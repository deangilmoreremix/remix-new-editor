#!/usr/bin/env python3
"""For every inventory entry compare its upstreamPath (file or directory, recursive) between the pristine and the patched tree.
usage: inv-vs-patched.py <upstreamTree> <patchedTree> <inventory.json> <out.json>  -> [[id, path, kind, 'identical'|'modified'|'missing', [changed files]]...]  plus the global changed-file list"""
import os, sys, json, filecmp
U, P, INV, OUT = sys.argv[1:5]
SKIP = {'node_modules', 'dist', '.next', '.next-local', '.next-sso', '.turbo', '.env', 'coverage'}
def files(root, rel):
    base = os.path.join(root, rel)
    if os.path.isfile(base): return {rel}
    out = set()
    for d, ds, fs in os.walk(base):
        ds[:] = [x for x in ds if x not in SKIP]
        for f in fs:
            if f in SKIP: continue
            out.add(os.path.relpath(os.path.join(d, f), root))
    return out
res = []
for e in json.load(open(INV))['entries']:
    p = e['upstreamPath']; a = files(U, p); b = files(P, p) if (os.path.exists(os.path.join(P, p))) else set()
    if not os.path.exists(os.path.join(U, p)): res.append([e['id'], p, e['category'], 'missing', []]); continue
    ch = sorted(f for f in a | b if f not in a or f not in b or not filecmp.cmp(os.path.join(U, f), os.path.join(P, f), shallow=False))
    res.append([e['id'], p, e['category'], 'modified' if ch else 'identical', ch[:40]])
allch = []
for root in (U,):
    for d, ds, fs in os.walk(root):
        ds[:] = [x for x in ds if x not in SKIP and x != '.git']
        for f in fs:
            if f in SKIP: continue
            r = os.path.relpath(os.path.join(d, f), root); q = os.path.join(P, r)
            if not os.path.exists(q): allch.append(['deleted', r])
            elif not filecmp.cmp(os.path.join(d, f), q, shallow=False): allch.append(['modified', r])
for d, ds, fs in os.walk(P):
    ds[:] = [x for x in ds if x not in SKIP and x != '.git']
    for f in fs:
        if f in SKIP: continue
        r = os.path.relpath(os.path.join(d, f), P)
        if not os.path.exists(os.path.join(U, r)): allch.append(['added', r])
json.dump({'entries': res, 'changedFiles': sorted(allch)}, open(OUT, 'w'), indent=1)
import collections; print(collections.Counter(r[3] for r in res), collections.Counter(c[0] for c in allch))
