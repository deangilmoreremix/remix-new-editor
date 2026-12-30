# Usage: compare-dsf.py <baseDir> <dsfDir> id_safe ... : mismatch (5x5 blur, sum diff > 90, best +-1 px shift, as libverify.mjs) of export vs preview@1x and export vs preview@DSF2 (downscaled with area)
import sys, numpy as np
from PIL import Image
def load(p): return np.array(Image.open(p).convert('RGB')).astype(float)
def blur(a):
    p = np.pad(a, ((2, 2), (2, 2), (0, 0)), mode='edge'); c = np.cumsum(np.cumsum(p, 0), 1); c = np.pad(c, ((1, 0), (1, 0), (0, 0)))
    return (c[5:, 5:] - c[:-5, 5:] - c[5:, :-5] + c[:-5, :-5]) / 25.0
def mm(a, b, shift=1):
    A, B = blur(a), blur(b); h, w = A.shape[:2]; best = None
    for dy in range(-shift, shift + 1):
        for dx in range(-shift, shift + 1):
            ys, ye, xs, xe = max(0, -dy), h - max(0, dy), max(0, -dx), w - max(0, dx)
            c = int((np.abs(A[ys:ye, xs:xe] - B[ys + dy:ye + dy, xs + dx:xe + dx]).sum(2) > 90).sum())
            best = c if best is None or c < best else best
    return best
def down(p):
    im = Image.open(p).convert('RGB'); return np.array(im.resize((960, 540), Image.BOX)).astype(float)
base, dsf = sys.argv[1], sys.argv[2]
for n in sys.argv[3:]:
    for t in ('0.8', '1.6', '2.4'):
        e = load(f'{base}/{n}-export-{t}.png'); p1 = load(f'{base}/{n}-preview-{t}.png'); p2 = down(f'{dsf}/{n}-previewdsf-{t}.png')
        print(n[:12], t, 'export-vs-preview@1x', mm(e, p1), 'export-vs-preview@dsf2', mm(e, p2), ' (strict no-shift:', mm(e, p1, 0), mm(e, p2, 0), ')')
