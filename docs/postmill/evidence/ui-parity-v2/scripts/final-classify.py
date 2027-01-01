#!/usr/bin/env python3
import json,re,collections,os
R='/tmp/claude-0/s/590833020237/scratchpad/v2parity/out/ui2/'
rows=json.load(open(R+'classified-raw.json'))
PD=json.load(open(R+'patched/data.json'))
UD=json.load(open(R+'upstream/data.json'))
NOISE=3e-5
BENIGN=[ (re.compile(r'localhost:(4100|4200)'),'port in a URL (A/B on different ports)','noise'),
 (re.compile(r'^(PO|SM)$'),'provider initials follow the product name (D4)','brand'),
 (re.compile(r'^Parity check post text #'),'typed fixture text, brand-normalised by the comparer','noise'),
 (re.compile(r'Connect your social media accounts so you can plan posts|If you are building a product that plans posts|Save RSS feed rules for planning|Auto Post Save RSS|Channels Connect your social media'),'planning wording (0011)','planning'),
 (re.compile(r'Connect with your Bluesky handle'),'Bluesky provider description (0009)','bluesky'),
 (re.compile(r'^(video|png)$'),'Bulk Create Output radios (0002)','bulk'),
 (re.compile(r'Not collected yet|Refresh analytics|View Parity X|Parity X'),'X channel not listed on patched (0009 Bluesky-only)','bluesky'),
 (re.compile(r'Too many requests'),'API rate-limit toast (429) hit in one run only','noise'),
 (re.compile(r'^Parity Bluesky$'),'channel list order/visibility with X hidden (0009)','bluesky'),
]
SHARE=re.compile(r'^(i-cal-share-with-client|r-share-calendar|x-share-calendar)')
def adjudicate(r):
    c=[]; unexpected=[]; noise=[]
    k=r['key']; i=r['id']
    if r['class'].startswith('NOT_RENDERED'): return 'NOT_RENDERED', [], [], []
    cats=dict(r.get('text_cats',{}))
    if cats.get('planning'): c.append('planning-only labels (0011)')
    if cats.get('bluesky-only (0009)'): c.append('Bluesky-only: X fixture channel not listed (0009)')
    if cats.get('bulk') : c.append('Bulk Create Output choice (0002)')
    if cats.get('brand') or r['px_raw']>0: c.append('brand: logo/wordmark/name (0007 + brand script)')
    if cats.get('sso'): c.append('SSO strings (0012)')
    if i.startswith('i-designer-bulk-create') : c.append('Bulk Create Output choice (0002)')
    if SHARE.match(i): c.append('calendar share hidden: backend 404 (0010)')
    for side,l in r.get('text_unexplained',[])+r.get('ctl_unexplained',[]):
        if 'Fixture agent thread' in l: unexpected.append('U1: agent thread list empty on patched (GET /copilot/list 500, Mastra storage init denied)'); continue
        if SHARE.match(i): continue
        hit=False
        for rx,why,kind in BENIGN:
            if rx.search(l):
                hit=True
                if kind=='noise': noise.append(why)
                elif kind=='planning': c.append('planning-only labels (0011)')
                elif kind=='bluesky': c.append('Bluesky-only (0009)')
                elif kind=='bulk': c.append('Bulk Create Output choice (0002)')
                elif kind=='brand': c.append('brand: logo/wordmark/name (0007 + brand script)')
                break
        if not hit: unexpected.append(f'unclassified {side}: {l[:80]}')
    if i in ('r-media-ai-designer','i-designer-canvas') and r['px_neutral']>NOISE and not r.get('text_cats'): noise.append('toast/canvas timing (differs between two runs of the SAME tree)')
    if k.startswith('r-posts__desktop') : pass
    if r['px_neutral']>NOISE and not (c or noise or unexpected): unexpected.append('pixel diff with no explanation')
    # 'U3' composer repeat label: composer states at 1440
    if (i.startswith('i-composer') or i.startswith('r-posts-post')) and k.split('__')[1]=='desktop' and not i.endswith('hashtags'): unexpected.append('U3: composer bottom bar, Repeat label wraps to 3 lines at 1440 (upstream: 2)')
    if any('copilot/list' in x for x in PD[k]['errs']['http']) and not any('copilot/list' in x for x in UD[k]['errs']['http']): unexpected.append('U1: agent thread list empty on patched (GET /copilot/list 500, Mastra storage init denied)')
    if i=='i-cal-share-with-client': unexpected.append('U2: Share with client button/modal still shown on patched; modal says unavailable for plan or role (backend 404)')
    cls='IDENTICAL' if r['px_raw']==0 and not c and not noise and not unexpected else ('UNEXPECTED' if unexpected else ('INTENDED' if c else ('NOISE' if noise else 'IDENTICAL-WITHIN-NOISE')))
    return cls,sorted(set(c)),sorted(set(noise)),sorted(set(unexpected))
out=[]; cnt=collections.Counter(); ucnt=collections.Counter()
for r in rows:
    cls,c,n,u=adjudicate(r)
    r2={k:r.get(k) for k in ('key','id','vp','mode','group','url','final','px_raw','px_neutral','size_up','size_pa','ctl_moved','errs_up','errs_pa')}
    r2.update({'class':cls,'causes':c,'noise':n,'unexpected':u}); out.append(r2); cnt[cls]+=1
    for x in u: ucnt[x]+=1
print(cnt); print(ucnt)
json.dump(out,open(R+'final-classified.json','w'),indent=0)
print('composer states desktop:',sum(1 for r in out if r['id'].startswith('i-composer') and r['vp']=='desktop'))
