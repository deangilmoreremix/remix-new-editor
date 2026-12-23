"""Usage: python3 -I spikes.py <dir> <caseId> [outPrefix]. Where are the stray red pixels (farther than r+3 from any white glyph pixel) in the export? Prints clusters (x, y, count) and writes zoomed crops."""
import json, sys
import numpy as np
from PIL import Image
d, cid = sys.argv[1], sys.argv[2]
r = next(x for x in json.load(open(f'{d}/report.json')) if x['id'] == cid)
e = np.asarray(Image.open(f'{d}/{cid}-export.png').convert('RGB')).astype(int)
rpx = r['outline']['width'] * r['fontPx']
red = (e[:, :, 0] > 200) & (e[:, :, 1] < 70) & (e[:, :, 2] < 70)
glyph = ((e[:, :, 0] > 200) & (e[:, :, 1] > 200)) & ~red
def dist_map(glyph, rmax):
    dist = np.full(glyph.shape, np.inf); dist[glyph] = 0
    shifts = sorted(((dx, dy) for dx in range(-rmax, rmax + 1) for dy in range(-rmax, rmax + 1) if 0 < dx * dx + dy * dy <= rmax * rmax), key=lambda s: s[0] ** 2 + s[1] ** 2)
    p = np.pad(glyph, rmax); H, W = glyph.shape
    for dx, dy in shifts:
        cov = p[rmax + dy:rmax + dy + H, rmax + dx:rmax + dx + W]
        new = cov & np.isinf(dist); dist[new] = (dx * dx + dy * dy) ** 0.5
    return dist
dist = dist_map(glyph, int(rpx) + 8)
sp = red & (dist > rpx + 3.0)
ys0, xs0 = np.nonzero(sp)
bins = {}
for y, x in zip(ys0, xs0): bins.setdefault((x // 60, y // 60), []).append((x, y))
n = len(bins)
print(cid, 'spike px', int(sp.sum()), 'clusters', n)
out = []
for pts in bins.values():
    xs = np.array([p[0] for p in pts]); ys = np.array([p[1] for p in pts])
    out.append((int(xs.mean()), int(ys.mean()), len(ys), int(min(dist[ys, xs].max(), 99))))
for k, (x, y, c, m) in enumerate(sorted(out, key=lambda t: -t[2])):
    print(f'  cluster {k}: x={x} y={y} n={c} maxdist={m}')
    if len(sys.argv) > 3:
        Image.fromarray(e[max(0, y - 50):y + 50, max(0, x - 80):x + 80].astype('uint8')).resize((640, 400), Image.NEAREST).save(f'{sys.argv[3]}-{k}.png')
if len(sys.argv) > 4:
    x0, y0, x1, y1 = [int(v) for v in sys.argv[4].split(',')]
    im = e.copy().astype('uint8'); im[sp] = [0, 255, 255]
    Image.fromarray(im[y0:y1, x0:x1]).resize(((x1 - x0) * 6, (y1 - y0) * 6), Image.NEAREST).save(f'{sys.argv[3]}-mark.png')
