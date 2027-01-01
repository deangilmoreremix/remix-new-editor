#!/usr/bin/env python3
"""Classify every compared state as identical / INTENDED (brand, bulk-create output, sso login) / noise / UNEXPECTED. Writes out/results.json."""
import json, collections, re
ROOT = '/tmp/claude-0/s/590833020237/scratchpad/parity'
C = json.load(open(f'{ROOT}/out/compare.json'))
S = json.load(open(f'{ROOT}/out/compare-sso.json'))
NOISE_PX = 3e-5  # measured noise floor between two runs of the same upstream build: max 2.1e-5
BRAND_TEXT = {'Postmill', 'WELCOME TO POSTMILL', 'PO', 'SM', 'XX'}
BLUESKY_TEXT_PREFIX = 'Connect with your Bluesky handle and an app password'
BULK_TEXT = {'Output', 'Static PNG (original)', 'Personalized video (SmartVideo)'}
rows = []
for k, r in sorted(C.items()):
    row = {'key': k, 'id': r['id'], 'group': r['group'], 'vp': r['vp'], 'mode': r['mode'], 'url': r['url'], 'final_url': r.get('up_final'), 'rendered_upstream': r['up_rendered'], 'rendered_patched': r['pa_rendered']}
    if not (r['up_rendered'] and r['pa_rendered']):
        row['class'] = 'NOT_RENDERED'; row['reason'] = r.get('up_error') or r.get('pa_error'); rows.append(row); continue
    row['title_upstream'] = r['title_up']; row['title_patched'] = r['title_pa']
    row['http_status'] = r['up_status']
    px = r['pixel']; pn = r['pixelN']
    row['pixel_diff_raw'] = px['diff_ratio']; row['pixel_diff_brand_neutralised'] = pn['diff_ratio']
    row['size_upstream'] = px['size_up']; row['size_patched'] = px['size_pa']
    row['top_regions_raw'] = px.get('regions', [])[:3]; row['top_regions_neutralised'] = pn.get('regions', [])[:3]
    tu = [t for t in r['text_only_up'] if t not in BRAND_TEXT]; tp = [t for t in r['text_only_pa'] if t not in BRAND_TEXT and t not in BULK_TEXT and not t.startswith(BLUESKY_TEXT_PREFIX)]
    bsky = any(t.startswith(BLUESKY_TEXT_PREFIX) for t in r['text_only_pa'])
    row['text_only_upstream'] = tu; row['text_only_patched'] = tp
    row['controls_only_upstream'] = len(r['ctl_only_up']); row['controls_only_patched'] = len(r['ctl_only_pa']); row['controls_moved_gt2px'] = len(r['ctl_moved'])
    cause = []
    if px['diff_px'] > 0 and pn['diff_ratio'] <= NOISE_PX: cause.append('brand (item 1)') if px['diff_px'] > 0 else None
    bulk = r['id'].startswith('i-designer-bulk-create')
    if bulk: cause = ['bulk-create output choice (item 3)']
    if bsky: cause = ['Bluesky provider description string, not visible in the pixels (item 4, patch 0009)']
    unexpected = []
    if pn['diff_ratio'] > NOISE_PX and not bulk: unexpected.append(f"pixel diff {pn['diff_ratio']} after brand neutralising")
    if tu or tp: unexpected.append('visible text differs: ' + '; '.join((tu + tp)[:3]))
    if r['ctl_only_up'] or r['ctl_only_pa']:
        # settings cards are matched by name+description, brand wording changes the name: accept only when brand words are involved
        names = [c['name'] for c in r['ctl_only_up'] + r['ctl_only_pa']]
        if not all(('postmill' in n.lower() or 'smartsocial' in n.lower() or n in ('png', 'video')) for n in names): unexpected.append('controls only on one side: ' + '; '.join(names[:3]))
    mv = [c for c in r['ctl_moved'] if not bulk]
    row['_moved'] = mv
    if px['diff_px'] == 0 and pn['diff_px'] == 0 and not tu and not tp and not r['ctl_moved']: row['class'] = 'IDENTICAL'
    elif unexpected: row['class'] = 'UNEXPECTED?'; row['review'] = unexpected
    elif bulk or bsky: row['class'] = 'INTENDED'; row['cause'] = cause
    else:
        row['class'] = 'INTENDED' if (px['diff_px'] > pn['diff_px'] or r['text_only_pa'] or r['ctl_moved']) else 'IDENTICAL_WITHIN_NOISE'
        row['cause'] = cause or ['brand (item 1)']
    if pn['diff_px'] > 0 and pn['diff_ratio'] <= NOISE_PX and row['class'] == 'IDENTICAL': row['class'] = 'IDENTICAL_WITHIN_NOISE'
    rows.append(row)
# SSO-mode login states (patched started with SMARTVIDEO_SSO=1)
sso = []
for k, r in sorted(S.items()):
    if r['up_rendered'] and r['pa_rendered']:
        sso.append({'key': k, 'class': 'INTENDED', 'cause': 'seamless login (item 2)', 'text_only_upstream': r['text_only_up'], 'text_only_patched': r['text_only_pa'], 'pixel_diff_raw': r['pixel']['diff_ratio']})
cnt = collections.Counter(x['class'] for x in rows)
print(cnt)
for x in rows:
    if x['class'] == 'UNEXPECTED?': print('REVIEW', x['key'], x['review'])
json.dump({'noise_floor_px_ratio': NOISE_PX, 'counts': cnt, 'states': rows, 'sso_mode_states': sso}, open(f'{ROOT}/out/results.json', 'w'), default=lambda o: None)
