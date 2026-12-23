#!/usr/bin/env python3
import json,re,sys,collections
R='/tmp/claude-0/s/590833020237/scratchpad/v2parity/'
D=sys.argv[1] if len(sys.argv)>1 else 'ui2'
P=json.load(open(R+'out/'+D+'/patched/data.json'))
cat=json.load(open(R+'patched/libraries/react-shared-libraries/src/translation/locales/en/translation.json'))
brand=open('/home/user/remix-new-editor/services/postmill/brand/apply-brand.mjs').read()
m=re.search(r'export const LEFT_AS_POSTMILL = \{(.*?)\n\}\n',brand,re.S)
leftkeys=set(re.findall(r"^\s*([A-Za-z0-9_]+):\s*'",m.group(1),re.M)) if m else set()
leftkeys={k for k in leftkeys if k in cat}
left_vals={k:cat[k] for k in leftkeys if re.search('postmill',cat[k],re.I)}
print('left keys parsed',len(left_vals))
def is_left(line):
    for k,v in left_vals.items():
        frs=[f.strip() for f in re.split(r'\{\{[^}]+\}\}',v) if f.strip()]
        if frs and (all(f in line for f in frs) or (len(line)>=60 and v.startswith(line[:60])) or (len(line)>=40 and line.startswith(frs[0][:40]))): return k
    return None
hits=collections.defaultdict(lambda:{'routes':set(),'src':set()})
for k,r in P.items():
    if not r.get('rendered'): continue
    for l in r['text']:
        if re.search('postmill',l,re.I): hits[l.strip()[:160]]['routes'].add(r['finalUrl'] or r['url']); hits[l.strip()[:160]]['src'].add('text')
    for c in r['controls']:
        if re.search('postmill',c['name'] or '',re.I) or re.search('postmill',c.get('href') or '',re.I): hits[('['+c['tag']+'] '+(c['name'] or c['href']))[:160]]['routes'].add(r['finalUrl'] or r['url']); hits[('['+c['tag']+'] '+(c['name'] or c['href']))[:160]]['src'].add('control')
    if re.search('postmill',r.get('title',''),re.I): hits['<title> '+r['title']]['routes'].add(r['finalUrl'])
rows=[]
for l,h in hits.items():
    rows.append({'text':l,'left_key':is_left(l),'n_routes':len(h['routes']),'routes':sorted(h['routes'])[:6],'src':sorted(h['src'])})
rows.sort(key=lambda x:(x['left_key'] is not None,-x['n_routes']))
json.dump(rows,open(R+'out/'+D+'/postmill-sweep.json','w'),indent=1)
print(len(rows),'distinct strings;',sum(1 for r in rows if r['left_key']),'match the intentional-left list')
for r in rows: print(('LEFT:'+r['left_key']) if r['left_key'] else 'NOT-LISTED', r['n_routes'], r['src'], r['text'][:110], r['routes'][:2])
