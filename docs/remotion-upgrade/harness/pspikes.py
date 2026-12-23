"""Usage: python3 -I pspikes.py <dir> <caseId>: stray red pixels (beyond r+1.5 screen px of any white glyph pixel) in the PREVIEW image (browser text + browser SVG), to tell a browser-layout difference from an exporter one."""
import json, sys
import numpy as np
from PIL import Image
d, cid = sys.argv[1], sys.argv[2]
r = next(x for x in json.load(open(f'{d}/report.json')) if x['id'] == cid)
p = np.asarray(Image.open(f'{d}/{cid}-preview.png').convert('RGB')).astype(int)
rpx = r['outline']['width'] * r['fontPx'] * p.shape[1] / 1920
def dist_map(glyph, rmax):
    dist = np.full(glyph.shape, np.inf); dist[glyph] = 0
    shifts = sorted(((dx, dy) for dx in range(-rmax, rmax + 1) for dy in range(-rmax, rmax + 1) if 0 < dx * dx + dy * dy <= rmax * rmax), key=lambda s: s[0] ** 2 + s[1] ** 2)
    pp = np.pad(glyph, rmax); H, W = glyph.shape
    for dx, dy in shifts:
        cov = pp[rmax + dy:rmax + dy + H, rmax + dx:rmax + dx + W]
        new = cov & np.isinf(dist); dist[new] = (dx * dx + dy * dy) ** 0.5
    return dist
red = (p[:, :, 0] > 200) & (p[:, :, 1] < 90) & (p[:, :, 2] < 90)
gl = ((p[:, :, 0] > 200) & (p[:, :, 1] > 200)) & ~red
dist = dist_map(gl, int(rpx) + 6)
sp = red & (dist > rpx + 1.5)
ys, xs = np.nonzero(sp)
print(cid, 'preview stray px', int(sp.sum()), 'r(screen)=%.2f' % rpx, 'at', sorted(set((int(x // 40) * 40, int(y // 40) * 40) for x, y in zip(xs, ys)))[:8])
