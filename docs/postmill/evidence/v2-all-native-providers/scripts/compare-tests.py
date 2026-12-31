import json,glob,os,collections,sys
def load(d,tree):
    m={};roots={}
    for f in sorted(glob.glob(d+'/*.json')):
        k=os.path.basename(f)[:-5]
        try: j=json.load(open(f))
        except Exception as e: roots[k]={'error':str(e)}; continue
        roots[k]=dict(total=j['numTotalTests'],passed=j['numPassedTests'],failed=j['numFailedTests'],pending=j['numPendingTests'],suitesFailed=j['numFailedTestSuites'])
        for tr in j['testResults']:
            rel=tr['name'].split('/'+tree+'/',1)[1]
            if not tr['assertionResults']: m[(rel,'<file>')]=tr['status']
            for a in tr['assertionResults']: m[(rel,a['fullName'])]=a['status']
    return m,roots
B,BR=load('res-base23','base23'); P,PR=load('res-patched','patched')
both=set(B)&set(P)
c=collections.Counter((B[k],P[k]) for k in both)
out=dict(base_roots=BR,patched_roots=PR,tests_base=len(B),tests_patched=len(P),in_both=len(both),matrix={f'{a}/{b}':n for (a,b),n in sorted(c.items())},
 pass_to_notpass=sorted(f'{k[0]} :: {k[1]} [{B[k]}->{P[k]}]' for k in both if B[k]=='passed' and P[k]!='passed'),
 fail_both=sorted(f'{k[0]} :: {k[1]}' for k in both if B[k]=='failed' and P[k]=='failed'),
 fail_to_pass=sorted(f'{k[0]} :: {k[1]}' for k in both if B[k]=='failed' and P[k]=='passed'),
 only_base=sorted(f'{k[0]} :: {k[1]} [{B[k]}]' for k in set(B)-set(P)),
 only_patched_count=len(set(P)-set(B)),
 only_patched_not_passing=sorted(f'{k[0]} :: {k[1]} [{P[k]}]' for k in set(P)-set(B) if P[k] not in('passed','skipped','pending')),
 only_patched_by_pkg=dict(collections.Counter('/'.join(k[0].split('/')[:3]) for k in set(P)-set(B)).most_common(40)))
json.dump(out,open('parity/per-test-comparison.json','w'),indent=1)
print('base',len(B),'patched',len(P),'both',len(both)); print(out['matrix'])
for k in ('pass_to_notpass','fail_both','fail_to_pass','only_base','only_patched_not_passing'): print(k,len(out[k]))
for k in ('pass_to_notpass','fail_both','only_base','only_patched_not_passing'):
    for x in out[k][:40]: print('  ',k,x[:230])
for k in sorted(set(BR)|set(PR)):
    if BR.get(k)!=PR.get(k): print(k,BR.get(k),PR.get(k))
