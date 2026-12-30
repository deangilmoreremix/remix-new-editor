"""Usage: python3 -I blurmp4-verify.py <dir> (from blurmp4.mjs). Per frame: whole-frame MAD (limit 1.5, H.264 adds a little), text-region MAD (limit 6) between the
live preview and the frame decoded from the exported MP4, and for outlined text the red-mask IoU of the two (limit 0.6 where either has >= 400 red pixels)."""
import json, sys
import numpy as np
from PIL import Image, ImageFilter
d = sys.argv[1]
rep = json.load(open(f'{d}/report.json'))
load = lambda p: np.asarray(Image.open(p).convert('RGB')).astype(int)
blur = lambda a, r=2: np.asarray(Image.fromarray(a.astype('uint8')).filter(ImageFilter.GaussianBlur(r))).astype(int)
bad = 0
worst = {}
for r in rep:
    p = load(f"{d}/{r['id']}-preview.png"); e = load(f"{d}/{r['id']}-export.png")
    diff = np.abs(blur(e) - blur(p)); mad = diff.mean()
    lit = lambda a: (a.max(axis=2) > 90) & ((a.max(axis=2) - a.min(axis=2) > 60) | (a.min(axis=2) > 90))
    bgish = lambda a: a.max(axis=2) > 60
    m = (np.abs(e - p).max(axis=2) > 40) | (lit(p) & ~lit(np.zeros_like(p))) 
    # text region: where either frame is clearly brighter than the background
    bg = np.median(p.reshape(-1, 3), axis=0)
    away = lambda a: np.abs(a - bg).max(axis=2) > 40
    mm = away(p) | away(e)
    ys, xs = np.nonzero(mm)
    if len(ys):
        y0, y1, x0, x1 = max(0, ys.min() - 6), min(p.shape[0], ys.max() + 7), max(0, xs.min() - 6), min(p.shape[1], xs.max() + 7)
        rmad = diff[y0:y1, x0:x1].mean()
    else: rmad = 0.0
    iou = None
    if r['outline']:
        red = lambda a: (a[:, :, 0] > 150) & (a[:, :, 1] < 90) & (a[:, :, 2] < 90)
        rp, re_ = red(p), red(e)
        if max(rp.sum(), re_.sum()) >= 400: iou = (rp & re_).sum() / max(1, (rp | re_).sum())
    ok = mad <= 1.5 and rmad <= 6 and (iou is None or iou >= 0.6)
    bad += not ok
    w = worst.setdefault(r['base'], [0, 0, 1.0]); w[0] = max(w[0], mad); w[1] = max(w[1], rmad); w[2] = min(w[2], iou if iou is not None else 1.0)
    print(('PASS' if ok else 'FAIL'), r['id'].ljust(28), f'whole MAD={mad:.3f} region MAD={rmad:.2f}', '' if iou is None else f'red IoU={iou:.3f}')
print('--- worst per case (whole MAD, region MAD, min red IoU)')
for k, v in worst.items(): print(k.ljust(24), f'{v[0]:.3f} {v[1]:.2f} {v[2]:.3f}')
print('failures', bad, 'of', len(rep))
