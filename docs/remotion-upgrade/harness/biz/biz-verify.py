"""Usage: python3 biz-verify.py <dir> <label>
Pixel checks on the exported stills of a biz.mjs run: each export is non-blank, has the composition's size, and agrees with the
live-preview screenshot of the same frame (mean absolute difference after resizing the export to the preview size)."""
import json, sys, os
from PIL import Image
import numpy as np
d, label = sys.argv[1], sys.argv[2]
rows = json.load(open(os.path.join(d, f'{label}-report.json')))['rows']
ok = blank = sizebad = 0; diffs = []; worst = []
for r in rows:
    ex = os.path.join(d, f"{label}-{r['id']}-export.png"); pv = os.path.join(d, f"{label}-{r['id']}-preview.png")
    if not (os.path.exists(ex) and os.path.exists(pv)): continue
    e = Image.open(ex).convert('RGB'); p = Image.open(pv).convert('RGB')
    exp_w = {'16:9': 1920, '4:3': 1440, '21:9': 2520}.get(r['aspect'], 1080)
    exp_h = {'16:9': 1080, '9:16': 1920, '1:1': 1080, '4:5': 1350, '4:3': 1080, '21:9': 1080}[r['aspect']]
    if e.size != (exp_w, exp_h): sizebad += 1
    a = np.asarray(e); 
    if a.std() < 4: blank += 1
    ee = np.asarray(e.resize(p.size, Image.LANCZOS), dtype=float); pp = np.asarray(p, dtype=float)
    m = float(np.abs(ee - pp).mean()); diffs.append(m); worst.append((m, r['id'])); ok += 1
worst.sort(reverse=True)
print(f'{label}: {ok} export/preview pairs, wrong size {sizebad}, blank {blank}, mean abs diff avg {np.mean(diffs):.2f} max {max(diffs):.2f} (0-255)')
print('largest differences:', [(f'{m:.1f}', i) for m, i in worst[:5]])
