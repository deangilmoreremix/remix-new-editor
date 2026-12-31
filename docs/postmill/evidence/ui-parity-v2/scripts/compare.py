#!/usr/bin/env python3
"""Compare upstream vs patched captures. Output: out/compare.json"""
import json, sys, os, re, collections
import numpy as np
from PIL import Image
ROOT = '/tmp/claude-0/s/590833020237/scratchpad/v2parity'
UIDIR = os.environ.get('UIDIR','ui')
TA = sys.argv[1] if len(sys.argv) > 1 else 'upstream'
TB = sys.argv[2] if len(sys.argv) > 2 else 'patched'
OUTF = sys.argv[3] if len(sys.argv) > 3 else 'compare.json'
U = json.load(open(f'{ROOT}/out/{UIDIR}/{TA}/data.json'))
P = json.load(open(f'{ROOT}/out/{UIDIR}/{TB}/data.json'))
THRESH = 12  # per-channel abs diff considered a changed pixel
CELL = 24

def norm_p(s):
    return s.replace('SmartSocial', 'Postmill').replace('SMARTSOCIAL', 'POSTMILL').replace('Smartsocial', 'Postmill').replace('smartsocial', 'postmill')

def text_diff(u, p):
    ut = collections.Counter(u['text']); pt = collections.Counter([norm_p(x) for x in p['text']])
    only_u = list((ut - pt).elements()); only_p = list((pt - ut).elements())
    # also raw (un-normalised) lines containing SmartSocial in patched
    return only_u, only_p

def ctl_key(c):
    return (c['tag'], c['role'], norm_p(c['name'])[:100])

def ctl_diff(u, p):
    ug = collections.defaultdict(list); pg = collections.defaultdict(list)
    for c in u['controls']: ug[ctl_key(c)].append(c)
    for c in p['controls']: pg[ctl_key(c)].append(c)
    moved = []; only_u = []; only_p = []
    for k in set(ug) | set(pg):
        a, b = ug.get(k, []), pg.get(k, [])
        for x, y in zip(a, b):
            d = {n: round(y[n] - x[n], 1) for n in ('x', 'y', 'w', 'h')}
            if any(abs(v) > 2 for v in d.values()):
                moved.append({'name': k[2], 'tag': k[0], 'up': [x['x'], x['y'], x['w'], x['h']], 'pa': [y['x'], y['y'], y['w'], y['h']], 'delta': d, 'href_changed': x.get('href') != y.get('href')})
        if len(a) > len(b): only_u += [{'name': k[2], 'tag': k[0], 'n': len(a) - len(b)}]
        if len(b) > len(a): only_p += [{'name': k[2], 'tag': k[0], 'n': len(b) - len(a)}]
    return moved, only_u, only_p

def regions(mask):
    h, w = mask.shape
    gh, gw = (h + CELL - 1) // CELL, (w + CELL - 1) // CELL
    pad = np.zeros((gh * CELL, gw * CELL), bool); pad[:h, :w] = mask
    cells = pad.reshape(gh, CELL, gw, CELL).any(axis=(1, 3))
    seen = np.zeros_like(cells); out = []
    for i in range(gh):
        for j in range(gw):
            if cells[i, j] and not seen[i, j]:
                st = [(i, j)]; seen[i, j] = True; mi, ma, mj, mb = i, i, j, j
                while st:
                    a, b = st.pop()
                    mi, ma, mj, mb = min(mi, a), max(ma, a), min(mj, b), max(mb, b)
                    for da in (-2, -1, 0, 1, 2):
                        for db in (-2, -1, 0, 1, 2):
                            na, nb = a + da, b + db
                            if 0 <= na < gh and 0 <= nb < gw and cells[na, nb] and not seen[na, nb]:
                                seen[na, nb] = True; st.append((na, nb))
                x0, y0, x1, y1 = mj * CELL, mi * CELL, min((mb + 1) * CELL, w), min((ma + 1) * CELL, h)
                px = int(mask[y0:y1, x0:x1].sum())
                out.append({'x': x0, 'y': y0, 'w': x1 - x0, 'h': y1 - y0, 'px': px})
    out.sort(key=lambda r: -r['px'])
    return out

def pix(ku, kp, pu, pp, sub='png'):
    fu = f'{ROOT}/out/{UIDIR}/{TA}/{sub}/{pu}'; fp = f'{ROOT}/out/{UIDIR}/{TB}/{sub}/{pp}'
    if not (os.path.exists(fu) and os.path.exists(fp)): return None
    a = Image.open(fu).convert('RGB'); b = Image.open(fp).convert('RGB')
    r = {'size_up': list(a.size), 'size_pa': list(b.size)}
    w, h = min(a.size[0], b.size[0]), min(a.size[1], b.size[1])
    A = np.asarray(a)[:h, :w].astype(int); B = np.asarray(b)[:h, :w].astype(int)
    mask = (np.abs(A - B).max(axis=2) > THRESH)
    r['diff_ratio'] = round(float(mask.sum()) / (w * h), 6)
    r['diff_px'] = int(mask.sum())
    r['same_size'] = a.size == b.size
    if mask.any(): r['regions'] = regions(mask)[:6]
    return r

res = {}
for k in sorted(set(U) | set(P)):
    u, p = U.get(k), P.get(k)
    row = {'key': k, 'id': (u or p)['id'], 'vp': (u or p)['vp'], 'mode': (u or p)['mode'], 'group': (u or p)['group'], 'url': (u or p)['url']}
    row['up_rendered'] = bool(u and u.get('rendered')); row['pa_rendered'] = bool(p and p.get('rendered'))
    if u: row['up_final'] = u.get('finalUrl'); row['up_status'] = u.get('status'); row['up_error'] = u.get('error')
    if p: row['pa_final'] = p.get('finalUrl'); row['pa_status'] = p.get('status'); row['pa_error'] = p.get('error')
    if u and p and u.get('rendered') and p.get('rendered'):
        row['title_up'] = u['title']; row['title_pa'] = p['title']
        row['title_diff'] = (u['title'] != norm_p(p['title']))
        row['title_brand_only'] = (u['title'] != p['title'])
        tu, tp = text_diff(u, p); row['text_only_up'] = tu; row['text_only_pa'] = tp
        mv, ou, op = ctl_diff(u, p); row['ctl_moved'] = mv; row['ctl_only_up'] = ou; row['ctl_only_pa'] = op
        row['doc_up'] = [u['docW'], u['docH']]; row['doc_pa'] = [p['docW'], p['docH']]
        row['pixel'] = pix(k, k, u['png'], p['png'])
        if u.get('pngN') and p.get('pngN'): row['pixelN'] = pix(k, k, u['pngN'], p['pngN'], 'png-n')
        row['n_text_up'] = len(u['text']); row['n_ctl_up'] = len(u['controls'])
        row['errs_up'] = {n: len(v) for n, v in u['errs'].items()}; row['errs_pa'] = {n: len(v) for n, v in p['errs'].items()}
        row['http_up'] = u['errs']['http'][:6]; row['http_pa'] = p['errs']['http'][:6]
    res[k] = row
json.dump(res, open(f'{ROOT}/out/{UIDIR}/{OUTF}', 'w'))
print(len(res))
