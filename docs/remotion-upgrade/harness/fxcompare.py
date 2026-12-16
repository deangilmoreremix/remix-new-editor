"""Usage: python3 fxcompare.py <dir> probes|product -> <dir>/<mode>-metrics.json
For each case: parity = mean abs RGB diff between the live preview and the export (0..255);
effect_preview / effect_export = mean abs diff of that output vs the neutral/baseline output (did the effect visibly change anything);
Verdict: export-verified when the export visibly changed AND the export tracks the preview (parity <= noise floor + tol)."""
import json, sys, os
import numpy as np
from PIL import Image
d, mode = sys.argv[1], sys.argv[2]
def load(p, size):
    im = Image.open(p).convert('RGB')
    if im.size != size: im = im.resize(size, Image.LANCZOS)
    return np.asarray(im, dtype=np.float32)
def mad(a, b): return float(np.abs(a - b).mean())
rep = json.load(open(f'{d}/{mode}.json'))
base_key = sys.argv[3] if len(sys.argv) > 3 else ('neutral' if mode == 'probes' else 'look-neutral')
first = Image.open(f'{d}/{base_key}-preview.png'); size = first.size
cache = {}
def get(i, kind):
    k = (i, kind)
    if k not in cache: cache[k] = load(f'{d}/{i}-{kind}.png', size)
    return cache[k]
noise = mad(get(base_key, 'preview'), get(base_key, 'export'))
out = []
for r in rep:
    i = r['id']
    if 'exportError' in r: out.append({**r, 'verdict': 'export-failed'}); continue
    base = r.get('baseline', base_key) if mode == 'probes' else ('layer-neutral' if i.startswith('layer-') else 'imgstyle-neutral' if i.startswith('imgstyle-') else 'look-neutral-f30' if 'light-leak' in i else 'shapes-none' if i.startswith(('shapes-','lottie-')) and 'shapes-none' in [x['id'] for x in rep] else base_key)
    if base not in [x['id'] for x in rep]: base = base_key
    p, e = get(i, 'preview'), get(i, 'export')
    bp, be = get(base, 'preview'), get(base, 'export')
    parity = mad(p, e)
    eff_p, eff_e = mad(p, bp), mad(e, be)
    out.append({'id': i, 'label': r.get('label'), 'group': r.get('group'), 'baseline': base,
                'parity': round(parity, 2), 'noise_floor': round(mad(bp, be), 2), 'effect_preview': round(eff_p, 2), 'effect_export': round(eff_e, 2)})
json.dump({'noise': round(noise, 2), 'rows': out}, open(f'{d}/{mode}-metrics.json', 'w'), indent=1)
print(f"{'id':26} {'parity':>7} {'floor':>6} {'fx_prev':>8} {'fx_exp':>8}")
for o in out:
    if 'parity' in o: print(f"{o['id']:26} {o['parity']:7.2f} {o['noise_floor']:6.2f} {o['effect_preview']:8.2f} {o['effect_export']:8.2f}")
    else: print(o['id'], o['verdict'])
