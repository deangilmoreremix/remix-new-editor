"""Usage: python3 -I final15-verify.py <dir> (from final15check.mjs). Per case: whole-frame and text-region MAD (blurred, preview vs export), limit 6 for the region."""
import json, sys
import numpy as np
from PIL import Image, ImageFilter
d = sys.argv[1]
rep = json.load(open(f'{d}/report.json'))
def load(p): return np.asarray(Image.open(p).convert('RGB')).astype(int)
blur = lambda a: np.asarray(Image.fromarray(a.astype('uint8')).filter(ImageFilter.GaussianBlur(2))).astype(int)
bad = 0
for r in rep:
    p = load(f"{d}/{r['id']}-preview.png"); e = load(f"{d}/{r['id']}-export.png")
    ed = np.asarray(Image.fromarray(e.astype('uint8')).resize((p.shape[1], p.shape[0]), Image.LANCZOS)).astype(int)
    diff = np.abs(blur(ed) - blur(p)); mad = diff.mean()
    # text region: where either image is bright (white/yellow text) or red outline
    bright = lambda a: (a.min(axis=2) > 200) | ((a[:, :, 0] > 200) & (a[:, :, 1] > 150))
    m = bright(p) | bright(ed)
    ys, xs = np.nonzero(m)
    if len(ys):
        y0, y1, x0, x1 = max(0, ys.min() - 6), min(p.shape[0], ys.max() + 7), max(0, xs.min() - 6), min(p.shape[1], xs.max() + 7)
        rmad = diff[y0:y1, x0:x1].mean()
    else: rmad = 0
    # a mirrored bracket is a small glyph: the MAD barely moves, so also count strongly different pixels after a light blur (limit 60 px)
    b1 = lambda a: np.asarray(Image.fromarray(a.astype('uint8')).filter(ImageFilter.GaussianBlur(1))).astype(int)
    hot = int((np.abs(b1(ed) - b1(p)).max(axis=2) > 90).sum())
    ok = rmad <= 6 and mad <= 1.0 and hot <= 60
    bad += not ok
    print(('PASS' if ok else 'FAIL'), r['id'].ljust(18), f'whole MAD={mad:.3f} region MAD={rmad:.2f} hot px={hot}')
print('failures', bad)
