#!/usr/bin/env python3
import json,re,collections,sys
R='/tmp/claude-0/s/590833020237/scratchpad/v2parity/out/'
D=sys.argv[1] if len(sys.argv)>1 else 'ui2'
U=json.load(open(R+D+'/upstream/data.json')); P=json.load(open(R+D+'/patched/data.json'))
def norm(s):
    s=re.sub(r'localhost:(3100|3200|4100|4200)','localhost:PORT',s)
    s=re.sub(r'(sid|t)=[A-Za-z0-9_\-]+','\\1=X',s)
    s=re.sub(r'/_next/static/chunks/[^ :)\n]+','/_next/static/chunks/CHUNK',s)
    s=re.sub(r'startDate=[^&]+&endDate=[^& ]+','RANGE',s)
    return s.strip()[:170]
out=[]; tot=collections.Counter(); newp=collections.Counter(); newu=collections.Counter(); kinds=collections.Counter()
for k in sorted(set(U)&set(P)):
    u,p=U[k],P[k]
    if not (u.get('rendered') and p.get('rendered')): continue
    for kind in ('console','failed','http'):
        cu=collections.Counter(norm(x) for x in u['errs'][kind]); cp=collections.Counter(norm(x) for x in p['errs'][kind])
        for x,n in cu.items(): tot[('up',kind,x)]+=n
        for x,n in cp.items(): tot[('pa',kind,x)]+=n
        for x in set(cp)-set(cu): newp[(kind,x)]+=1; out.append((k,'PATCHED-ONLY',kind,x))
        for x in set(cu)-set(cp): newu[(kind,x)]+=1; out.append((k,'UPSTREAM-ONLY',kind,x))
print('states compared',len(set(U)&set(P)))
print('--- patched-only error kinds (distinct text, #states)')
for (kind,x),n in sorted(newp.items(),key=lambda a:-a[1]): print(n,kind,x)
print('--- upstream-only')
for (kind,x),n in sorted(newu.items(),key=lambda a:-a[1]): print(n,kind,x)
print('--- common (both trees, distinct)')
c=collections.Counter()
for (side,kind,x),n in tot.items():
    if side=='pa' and ('up',kind,x) in tot: c[(kind,x)]+=1
for (kind,x),n in c.most_common(25): print(n,kind,x)
json.dump(out,open(R+D+'/errs-diff.json','w'))
