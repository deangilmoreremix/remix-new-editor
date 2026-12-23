#!/usr/bin/env python3
import json, re, collections, sys
import os
R='/tmp/claude-0/s/590833020237/scratchpad/v2parity/out/'+os.environ.get('UIDIR','ui')+'/'
C=json.load(open(R+'compare.json')); CAT=json.load(open('catalog-diff.json'))
NOISE=3e-5
def frag_re(txt):
    parts=re.split(r'\{\{[^}]+\}\}',txt)
    return [p.strip() for p in parts if p.strip()]
def brandnorm(s): return re.sub('smartsocial','postmill',s,flags=re.I)
ENT=[]  # (cat,key,up_fragments,pa_fragments)
for k,v in CAT.items():
    ENT.append((v['cat'],k,frag_re(v['up'] or ''),frag_re(v['pa'] or ''),v['up'] or '',v['pa'] or ''))
def N(s):
    s=re.sub('smartsocial','postmill',s,flags=re.I); s=re.sub(r'localhost:(4100|4200)','localhost:PORT',s); return s
XRULE=re.compile(r'^(x|Parity X|X\t0\tOpen details for X|· Connected as Parity X|Connected|PLATFORM|All platforms|Not reported by Bluesky(, X)?|Open details for X|X · Parity X|Unavailable platform|Bluesky)$',re.I)
def explain(line,side):
    if XRULE.match(line.strip()): return ('bluesky-only (0009)','x')
    line=N(line)
    # side 'up' or 'pa': is this line covered by a changed catalog value on that side?
    best=None
    for cat,k,uf,pf,ut,pt in ENT:
        fr = [N(f) for f in (uf if side=='up' else pf)]
        txt = N(ut if side=='up' else pt)
        if not fr: continue
        # whole-line fragment containment (innerText lines can hold a full value or part)
        if all(f in line for f in fr) or (len(line)>6 and line in txt):
            best=(cat,k); break
    return best
BRAND_ONLY=lambda l: re.fullmatch(r'(?i).*(postmill|smartsocial).*',l) is not None
BSKY=re.compile(r'bluesky',re.I)
rows=[]
for k,r in sorted(C.items()):
    row={'key':k,'id':r['id'],'vp':r['vp'],'mode':r['mode'],'group':r['group'],'url':r['url'],'final':r.get('up_final'),'final_pa':r.get('pa_final')}
    if not (r['up_rendered'] and r['pa_rendered']):
        row['class']='NOT_RENDERED_UP' if not r['up_rendered'] and r['pa_rendered'] else ('NOT_RENDERED_PA' if r['up_rendered'] else 'NOT_RENDERED_BOTH'); row['reason']=r.get('up_error') or r.get('pa_error'); rows.append(row); continue
    px=r['pixel']; pn=r['pixelN']; row['px_raw']=px['diff_ratio']; row['px_neutral']=pn['diff_ratio']; row['size_up']=px['size_up']; row['size_pa']=px['size_pa']
    row['regions']=pn.get('regions',[])[:3]
    cats=collections.Counter(); unexplained=[]
    for l in r['text_only_up']:
        e=explain(l,'up')
        if not e and N(l) in [N(x) for x in r['text_only_pa']]: continue
        if e: cats[e[0]]+=1
        else: unexplained.append(('up',l))
    for l in r['text_only_pa']:
        e=explain(l,'pa')
        if e: cats[e[0]]+=1
        elif l in ('SmartSocial','XX','Postmill','SM','PO'): cats['brand']+=1
        else: unexplained.append(('pa',l))
    # drop brand-only unexplained: lines differing only by the product name
    un2=[]
    for s,l in unexplained:
        un2.append((s,l))
    ctl_un=[]
    for c in r['ctl_only_up']:
        if explain(c['name'],'up') or 'postmill' in c['name'].lower(): continue
        ctl_un.append(('up',c['name']))
    for c in r['ctl_only_pa']:
        if explain(c['name'],'pa') or 'smartsocial' in c['name'].lower() or c['name'] in ('XX','SmartSocial'): continue
        ctl_un.append(('pa',c['name']))
    row['text_cats']=dict(cats); row['text_unexplained']=un2[:12]; row['ctl_unexplained']=ctl_un[:12]
    row['ctl_moved']=len(r['ctl_moved']); row['doc_up']=r['doc_up']; row['doc_pa']=r['doc_pa']
    row['errs_up']=r['errs_up']; row['errs_pa']=r['errs_pa']
    rows.append(row)
json.dump(rows,open(R+'classified-raw.json','w'))
cnt=collections.Counter()
for row in rows:
    if row['class' ] if 'class' in row else False: cnt[row['class']]+=1; continue
    if row['px_raw']==0 and not row['text_unexplained'] and not row['ctl_unexplained'] and not row['text_cats']: row['class']='IDENTICAL'
    elif row['px_neutral']<=NOISE and not row['text_unexplained'] and not row['ctl_unexplained']:
        row['class']='INTENDED-or-noise'
    else: row['class']='REVIEW'
    cnt[row['class']]+=1
print(cnt)
json.dump(rows,open(R+'classified-raw.json','w'))
