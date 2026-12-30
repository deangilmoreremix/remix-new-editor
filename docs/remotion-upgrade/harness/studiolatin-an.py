"""Usage: python3 -I studiolatin-an.py <dir>: per studio-caption word, the hot pixels (preview vs export after a light blur) and the best integer-pixel shift of the export ink onto the preview ink."""
import json, sys, numpy as np
from PIL import Image, ImageFilter
d = sys.argv[1]
rep = json.load(open(f'{d}/report.json'))
def L(p): return Image.open(p).convert('RGB')
b1 = lambda im: np.asarray(im.filter(ImageFilter.GaussianBlur(1))).astype(int)
for r in rep:
    p = L(f"{d}/{r['id']}-preview.png"); e = L(f"{d}/{r['id']}-export.png").resize(p.size, Image.LANCZOS)
    hot = np.abs(b1(e) - b1(p)).max(axis=2) > 90
    pa = np.asarray(p).astype(int); ea = np.asarray(e).astype(int)
    ink = lambda a: ((a.min(axis=2) > 200) | ((a[:, :, 0] > 200) & (a[:, :, 1] > 150) & (a[:, :, 2] < 140))).astype(float)
    print(r['id'], 'hot', int(hot.sum()))
    sc = p.size[0] / r['w']
    for w in r['words']:
        x0, x1, y0, y1 = max(0, int((w['left'] - 4) * sc)), int((w['right'] + 5) * sc), max(0, int((w['top'] - 4) * sc)), int((w['bottom'] + 5) * sc)
        h = int(hot[y0:y1, x0:x1].sum())
        # best shift of export ink onto preview ink (sub-pixel via 0.25 px steps on the 2x upscaled ink)
        A = ink(pa)[y0:y1, x0:x1]; B = ink(ea)[y0:y1, x0:x1]
        best = None
        for dx in np.arange(-2, 2.01, 0.25):
            for dy in np.arange(-1.5, 1.51, 0.25):
                Bi = np.asarray(Image.fromarray((B * 255).astype('uint8')).transform((B.shape[1], B.shape[0]), Image.AFFINE, (1, 0, -dx, 0, 1, -dy), resample=Image.BILINEAR)).astype(float) / 255
                err = np.abs(A - Bi).sum()
                if best is None or err < best[0]: best = (err, dx, dy)
        print('  ', repr(w['t'].strip()).ljust(14), 'x', round(w['left'], 2), 'w', round(w['right'] - w['left'], 2), 'hot', h, 'best shift (dx,dy)', best[1], best[2], 'err0/errBest', round(np.abs(A - B).sum()), round(best[0]))
