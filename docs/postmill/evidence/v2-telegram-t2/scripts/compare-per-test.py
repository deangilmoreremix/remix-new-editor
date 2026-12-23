import json,sys,collections
old,new=sys.argv[1],sys.argv[2]
out={}
tot=collections.OrderedDict()
for k in ['nl','be','fe','kernel','tg']:
    def load(d):
        j=json.load(open(f'{d}/{k}.json')); m={}
        for f in j['testResults']:
            n=f['name'].split('/'+('base21' if 'base21' in f['name'] else 'work21')+'/')[1]
            for a in f['assertionResults']: m[(n,a['fullName'])]=a['status']
            if not f['assertionResults']: m[(n,'<file>')]=f['status']
        return m,j
    mo,jo=load(old); mn,jn=load(new)
    reg=[x for x in mo if mo[x]=='passed' and mn.get(x)!='passed']
    fixed=[x for x in mn if mn[x]=='passed' and mo.get(x)!='passed' and x in mo]
    added=[x for x in mn if x not in mo]; removed=[x for x in mo if x not in mn]
    badnew=[x for x in added if mn[x]!='passed']
    tot[k]=dict(old_total=len(mo),old_pass=sum(v=='passed' for v in mo.values()),old_fail=sum(v=='failed' for v in mo.values()),new_total=len(mn),new_pass=sum(v=='passed' for v in mn.values()),new_fail=sum(v=='failed' for v in mn.values()),
      passed_before_not_now=reg,failed_in_both=[x for x in mo if mo[x]=='failed' and mn.get(x)=='failed'],fixed_now_pass=fixed,added=len(added),added_not_passing=badnew,removed=removed)
json.dump(tot,open(sys.argv[3],'w'),indent=1)
for k,v in tot.items():
    print(k,{a:(len(b) if isinstance(b,list) else b) for a,b in v.items()})
    for x in v['passed_before_not_now']: print('   REGRESS?',x)
    for x in v['removed'][:50]: print('   REMOVED',x)
    for x in v['added_not_passing']: print('   NEW-NOT-PASSING',x)
