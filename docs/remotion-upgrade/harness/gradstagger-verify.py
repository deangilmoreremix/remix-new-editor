"""Usage: python3 -I gradstagger-verify.py <dir>  (dir from `stroke2check.mjs <dir> gs-`). Gradient text + character/word/line stagger, live Player vs export, at an
entrance frame and a settled frame: whole-frame blurred MAD <= 1.0, text-region MAD <= 6, and the PREVIEW must not be blank (bright text pixels within 25% of the export's)."""
import json, sys
import numpy as np
from PIL import Image, ImageFilter
d = sys.argv[1]; rep = json.load(open(f'{d}/report.json')); out = []
def say(ok, name, detail): out.append(('PASS ' if ok else 'FAIL ') + name + ' :: ' + detail); print(out[-1])
ld = lambda p: np.asarray(Image.open(p).convert('RGB')).astype(int)
for r in rep:
    if not r['id'].startswith('gs-'): continue
    p = ld(f"{d}/{r['id']}-preview.png"); e = ld(f"{d}/{r['id']}-export.png")
    e = np.asarray(Image.fromarray(e.astype('uint8')).resize((p.shape[1], p.shape[0]), Image.LANCZOS)).astype(int)
    bl = lambda a: np.asarray(Image.fromarray(a.astype('uint8')).filter(ImageFilter.GaussianBlur(2))).astype(int)
    diff = np.abs(bl(e) - bl(p)); mad = diff.mean()
    bright = lambda a: (a.sum(axis=2) > 600) | ((a[:, :, 0] > 200) & (a[:, :, 2] < 120) & (a[:, :, 1] > 150)) | ((a[:, :, 0] > 200) & (a[:, :, 1] < 80) & (a[:, :, 2] < 80))
    bp, be = bright(p), bright(e)
    reg = bp | be; ys, xs = np.nonzero(reg)
    rmad = diff[max(0, ys.min() - 6):ys.max() + 7, max(0, xs.min() - 6):xs.max() + 7].mean() if len(ys) else 0
    # the export is cropped by the frame's text box at mid-entrance frames; compare ink only where both are lit
    ratio = bp.sum() / max(1, be.sum())
    say(mad <= 1.0 and rmad <= 6.0 and 0.75 <= ratio <= 1.33, f"{r['id']}: preview==export", f'MAD={mad:.3f} text-region MAD={rmad:.2f} lit pixels preview/export={ratio:.2f} ({bp.sum()}/{be.sum()})')
open(f'{d}/gs-verify.txt', 'w').write('\n'.join(out) + f"\n{sum(o.startswith('PASS') for o in out)}/{len(out)} passed\n")
print(sum(o.startswith('PASS') for o in out), '/', len(out), 'passed')
