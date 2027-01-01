#!/usr/bin/env python3
"""Per-test comparison of vitest JSON reports. usage: compare-tests.py <outDir with vitest-<tree>-<root>.json> <upstreamTree> <patchedTree> <out.json>"""
import json, sys, glob, os, collections
d, ut, pt, out = sys.argv[1:5]
def load(tree, base):
    res = {}; fileinfo = {}; roots = {}
    for f in sorted(glob.glob(f'{d}/vitest-{tree}-*.json')):
        root = os.path.basename(f)[len(f'vitest-{tree}-'):-5]; roots[root] = {}
        try: j = json.load(open(f))
        except Exception as e: roots[root] = {'error': str(e)}; continue
        roots[root] = {'numTotalTests': j['numTotalTests'], 'passed': j['numPassedTests'], 'failed': j['numFailedTests'], 'pending': j['numPendingTests'], 'todo': j.get('numTodoTests', 0), 'suitesFailed': j['numFailedTestSuites'], 'suites': j['numTotalTestSuites']}
        for tr in j['testResults']:
            rel = os.path.relpath(tr['name'], base)
            fileinfo[rel] = {'status': tr['status'], 'message': (tr.get('message') or '')[:300], 'n': len(tr['assertionResults'])}
            for a in tr['assertionResults']:
                res[(rel, a['fullName'])] = a['status']
    return res, fileinfo, roots
U, UF, UR = load('upstream', ut); P, PF, PR = load('patched', pt)
both = set(U) & set(P); c = collections.Counter((U[k], P[k]) for k in both)
res = {'roots': {'upstream': UR, 'patched': PR}, 'tests_upstream': len(U), 'tests_patched': len(P), 'in_both': len(both), 'matrix': {f'{a}/{b}': n for (a, b), n in sorted(c.items())},
  'only_upstream': sorted(f'{k[0]} :: {k[1]} [{U[k]}]' for k in set(U) - set(P)), 'only_patched_count': len(set(P) - set(U)),
  'only_patched_by_file': dict(collections.Counter(k[0] for k in set(P) - set(U))),
  'pass_upstream_fail_patched': sorted(f'{k[0]} :: {k[1]}' for k in both if U[k] == 'passed' and P[k] == 'failed'),
  'fail_upstream_pass_patched': sorted(f'{k[0]} :: {k[1]}' for k in both if U[k] == 'failed' and P[k] == 'passed'),
  'fail_both': sorted(f'{k[0]} :: {k[1]}' for k in both if U[k] == 'failed' and P[k] == 'failed'),
  'files_failed_to_run_upstream': {k: v for k, v in UF.items() if v['status'] == 'failed' and v['n'] == 0}, 'files_failed_to_run_patched': {k: v for k, v in PF.items() if v['status'] == 'failed' and v['n'] == 0},
  'files_only_upstream': sorted(set(UF) - set(PF)), 'files_only_patched': sorted(set(PF) - set(UF))}
json.dump(res, open(out, 'w'), indent=1)
print({k: (v if not isinstance(v, (list, dict)) else len(v)) for k, v in res.items() if k != 'roots'}); print(res['matrix'])
