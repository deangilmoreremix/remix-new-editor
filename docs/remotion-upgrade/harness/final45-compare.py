# Usage: python3 final45-compare.py <outDir>  -> compare.json: decoded exported MP4 frame vs the still export (full size) and vs the live Player screenshot (downscaled).
import sys, json, glob, os
import numpy as np
from PIL import Image
d = sys.argv[1]
out = []
for mp in sorted(glob.glob(f'{d}/*-mp4f*.png')):
    cid = os.path.basename(mp).split('-mp4f')[0]
    m = Image.open(mp).convert('RGB')
    row = {'id': cid, 'size': list(m.size)}
    for kind in ('still', 'preview'):
        p = f'{d}/{cid}-{kind}.png'
        if not os.path.exists(p): continue
        o = Image.open(p).convert('RGB')
        a = m if o.size == m.size else m.resize(o.size, Image.LANCZOS)
        x = np.asarray(a).astype(int); y = np.asarray(o).astype(int)
        diff = np.abs(x - y).max(axis=2)
        row[kind] = {'compared_at': list(o.size), 'mean_abs': round(float(np.abs(x - y).mean()), 3), 'pct_px_over_40': round(float((diff > 40).mean() * 100), 3)}
    out.append(row)
json.dump(out, open(f'{d}/compare.json', 'w'), indent=1)
for r in out: print(r)
