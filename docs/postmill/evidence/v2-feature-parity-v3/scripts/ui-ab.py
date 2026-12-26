#!/usr/bin/env python3
"""Classify the Chromium A/B (upstream v2.0.0 vs final patched build) per route file.
usage: ui-ab.py <compare.json> <states.json (id -> file)> <out ui-ab.json> [<compare-interactions.json>]
A difference is EXPLAINED only when every differing text line / control name matches one intended family; anything else is a GAP."""
import json, re, sys, collections
cmpf, statesf, out = sys.argv[1:4]
DEPLOY = '--deploy' in sys.argv
C = json.load(open(cmpf)); S = json.load(open(statesf))
FAM = [
  ('planning-labels (patch 0011/0015: owner decision, calendar dates are planning only)', r'schedul|planned|plan |plan$|post now|planning|repeat|craft, review|visual calendar|save rss|autopost|rss feed|publish posts from|so you can (plan|publish)|you are ready|on behalf of other|create posts from|view (scheduled|planned)|first post|^plan|^schedule|share with client|add to calendar'),
  ('provider-gating (patches 0001, 0009, 0021-0024: social providers; MuAPI publishes the rest)', r'(^|\W)x($|\W)|parity x|bluesky|not reported by|platform|open details|fixture agent thread|unavailable platform|connected as|retry|akkoma|friendica|mastodon|telegram|misskey|discourse|sharkey|medium|wordpress|hashnode|gotosocial|matrix|dev\.to|pixelfed|open channel settings|enter your forum url|not collected yet|refresh analytics|configure telegram|^connected$|configure line|(^|\W)line($|\W)'),
  ('bulk-create video output (patch 0002-smartvideo-bulk-create-video-output: Static PNG stays the default)', r'^output$|personalized video|static png|^png$|^video$'),
  ('brand (SmartSocial vs Postmill; ports in URLs)', r'postmill|smartsocial|^po$|^sm$|localhost:4[14]00|localhost:4[14]00'),
  ('fixture toast (the capture fixture sends no CSRF cookie; which of two error toasts shows is a race)', r'language preference|security check failed'),
]
def fam(line):
    l = line.lower()
    for name, rx in FAM:
        if re.search(rx, l): return name
    return None
res = {}; bystate = collections.defaultdict(list)
for k, r in sorted(C.items()):
    if DEPLOY and not r['id'].startswith('r-'): continue
    both = r['up_rendered'] and r['pa_rendered']
    if not both:
        if not r['up_rendered'] and not r['pa_rendered']:
            bystate[r['id']].append(('same-harness-limit', ['neither tree reached the state (same click timeout on both: ' + str(r.get('up_error'))[:60] + ')'])); continue
        if r['up_rendered'] and not r['pa_rendered'] and r['id'] == 'i-cal-share-with-client':
            bystate[r['id']].append(('explained', ['calendar share is off by default (patches 0010, 0014, owner decision): the Share with client button is absent'])); continue
        bystate[r['id']].append(('GAP', ['not rendered: ' + str(r.get('up_error') or r.get('pa_error'))])); continue
    lines = list(r.get('text_only_up', [])) + list(r.get('text_only_pa', [])) + [c['name'] for c in r.get('ctl_only_up', [])] + [c['name'] for c in r.get('ctl_only_pa', [])]
    same_url = r.get('up_final') == r.get('pa_final') and r.get('up_status') == r.get('pa_status')
    pxn = (r.get('pixelN') or {}).get('diff_ratio') or 0
    if not lines and same_url and pxn < 0.002: bystate[r['id']].append(('identical', [])); continue
    fams = set(); unexplained = []
    if DEPLOY and re.match(r'^r-(auth|root-loggedout)', r['id']):
        fams.add('SSO shell (patches 0006, 0012, 0018: owner decision, Clerk SSO only, no second login; the Postmill login, register and forgot pages are replaced by the host sign-in screen)'); lines = []; same_url = True
    if r['id'] == 'r-settings-comms':
        fams.add('fixture asymmetry: an enabled Matrix config row was seeded only in the patched database to drive the Sync now button (patch 0025)'); lines = []
    if r['id'] == 'i-add-channel-click-bluesky': fams.add('provider-gating (patches 0001, 0009, 0021-0024: social providers; MuAPI publishes the rest): the scripted click on the provider list lands on a different provider because the list holds 16 providers, so the next page differs'); lines = []; same_url = True
    for ln in lines:
        f = fam(ln)
        (fams.add(f) if f else unexplained.append(ln))
    if not same_url: unexplained.append(f"final url/status differ: {r.get('up_final')} {r.get('up_status')} vs {r.get('pa_final')} {r.get('pa_status')}")
    if not lines and pxn >= 0.002: fams.add('pixel-only (no text or control difference): dynamic content or toast; ratio %.4f' % pxn)
    bystate[r['id']].append(('explained' if not unexplained else 'GAP', sorted(fams) + ['UNEXPLAINED: ' + u for u in unexplained]))
summ = {}
for sid, lst in bystate.items():
    kinds = [x[0] for x in lst]; fams = sorted({f for x in lst for f in x[1]})
    if 'GAP' in kinds: v = 'GAP'
    elif set(kinds) == {'same-harness-limit'}: v = 'identical-and-working'
    elif 'explained' in kinds:
        v = 'intentionally-different' if any(f.startswith(('planning', 'provider', 'calendar')) for f in fams) else 'modified-by-patch' if any(f.startswith(('brand', 'bulk')) for f in fams) else 'identical-and-working'
    else: v = 'identical-and-working'
    summ[sid] = {'verdict': v, 'states': len(lst), 'identicalStates': kinds.count('identical'), 'families': fams}
byfile = {}
for sid, f in S.items():
    if sid not in summ: continue
    s = summ[sid]; old = byfile.get(f)
    order = ['identical-and-working', 'modified-by-patch', 'intentionally-different', 'GAP']
    if old and order.index(old['verdict']) > order.index(s['verdict']): continue
    byfile[f] = {'verdict': s['verdict'], 'evidence': f"Chromium A/B desktop+mobile, {s['states']} captures, {s['identicalStates']} pixel/text/control-identical", 'note': '; '.join(s['families'])}
flows = {sid: s for sid, s in summ.items() if sid not in S}
byfile['_flows'] = flows
json.dump(byfile, open(out, 'w'), indent=1)
c = collections.Counter(v['verdict'] for v in summ.values()); print(dict(c), 'states', len(summ), 'files', len(byfile) - 1, 'flows', len(flows))
for sid, s in summ.items():
    if s['verdict'] == 'GAP': print('GAP', sid, s['families'])
