"""Usage: python3 -I stroke2-verify.py <dir> (dir from stroke2check.mjs). For each case: kind of outline drawn, preview-vs-export blurred mean abs difference over the
whole frame AND over the text region, and (settled frames, white/yellow text) the thickness of the red outline around the glyphs in the EXPORT frame
(distance of every red pixel to the nearest glyph pixel, p95 vs the requested radius), pixels beyond r+3 (spikes/misplaced stroke) and ring holes."""
import json, sys
import numpy as np
from PIL import Image, ImageFilter
d = sys.argv[1]
rep = json.load(open(f'{d}/report.json'))
out = []
def say(ok, name, detail): out.append(('PASS ' if ok else 'FAIL ') + name + ' :: ' + detail); print(out[-1])
def load(p): return np.asarray(Image.open(p).convert('RGB')).astype(int)
def dist_map(glyph, rmax):
    dist = np.full(glyph.shape, np.inf); dist[glyph] = 0
    shifts = sorted(((dx, dy) for dx in range(-rmax, rmax + 1) for dy in range(-rmax, rmax + 1) if 0 < dx * dx + dy * dy <= rmax * rmax), key=lambda s: s[0] ** 2 + s[1] ** 2)
    p = np.pad(glyph, rmax); H, W = glyph.shape
    for dx, dy in shifts:
        cov = p[rmax + dy:rmax + dy + H, rmax + dx:rmax + dx + W]
        new = cov & np.isinf(dist); dist[new] = (dx * dx + dy * dy) ** 0.5
    return dist
for r in rep:
    cid = r['id']
    e = load(f'{d}/{cid}-export.png'); p = load(f'{d}/{cid}-preview.png')
    H, W = e.shape[:2]
    ed = np.asarray(Image.fromarray(e.astype('uint8')).resize((p.shape[1], p.shape[0]), Image.LANCZOS)).astype(int)
    blur = lambda a: np.asarray(Image.fromarray(a.astype('uint8')).filter(ImageFilter.GaussianBlur(2))).astype(int)
    diff = np.abs(blur(ed) - blur(p))
    mad = diff.mean()
    # region = rows/cols where either image has red (outline) pixels
    redp = (p[:, :, 0] > 150) & (p[:, :, 1] < 80) & (p[:, :, 2] < 80)
    rede = (ed[:, :, 0] > 150) & (ed[:, :, 1] < 80) & (ed[:, :, 2] < 80)
    reg = redp | rede
    ys, xs = np.nonzero(reg)
    if len(ys):
        y0, y1, x0, x1 = max(0, ys.min() - 6), min(p.shape[0], ys.max() + 7), max(0, xs.min() - 6), min(p.shape[1], xs.max() + 7)
        rmad = diff[y0:y1, x0:x1].mean()
        # red-pixel mask IoU between preview and (downscaled) export
        iou = (redp & rede).sum() / max(1, (redp | rede).sum())
    else:
        rmad, iou = diff.mean(), 0
    kind_ok = r['underlay'] in ('svg-stroke', 'svg-stroke-units')
    say(kind_ok, f'{cid}: true SVG stroke (not the ring)', str(r['underlay']))
    say(mad <= 1.0 and rmad <= 6.0, f'{cid}: preview==export (whole-frame MAD <= 1.0; text-region MAD <= 6)', f'MAD={mad:.3f} text-region MAD={rmad:.2f} red IoU={iou:.3f} entranceOpacity={r.get("opMin")}..{r.get("opMax")}')
    # final10: region-specific check for blur entrances: the outline's own pixels (red), not just the frame. The red mask of the preview and the export must overlap.
    if 'blur' in r['base'] and r['outline'] and r['frame'] < 60:
        say(iou >= 0.6 and rmad <= 4.5, f'{cid}: blur entrance outline region (red IoU >= 0.6, region MAD <= 4.5)', f'red IoU={iou:.3f} region MAD={rmad:.2f}')
    if r['frame'] >= 60 and not r['base'].startswith('cta') and r['outline'] and r['fontPx']:
        rpx = r['outline']['width'] * r['fontPx']
        red = (e[:, :, 0] > 200) & (e[:, :, 1] < 70) & (e[:, :, 2] < 70)
        glyph = ((e[:, :, 0] > 200) & (e[:, :, 1] > 200)) & ~red
        ys, xs = np.nonzero(red | glyph)
        yy0, yy1, xx0, xx1 = max(0, ys.min() - 4), min(H, ys.max() + 5), max(0, xs.min() - 4), min(W, xs.max() + 5)
        gm, rm = glyph[yy0:yy1, xx0:xx1], red[yy0:yy1, xx0:xx1]
        dist = dist_map(gm, int(rpx) + 6)
        dr = dist[rm]
        spikes = int((dr > rpx + 3.0).sum())
        near = (dist > 0.9) & (dist <= rpx - 1.5)
        bgc = e[yy0:yy1, xx0:xx1].sum(axis=2) < 200
        holes = (near & bgc).sum() / max(1, near.sum())
        say(abs(np.percentile(dr, 95) - rpx) <= 1.5 and spikes <= 12 and holes < 0.02, f'{cid}: stroke {r["outline"]["width"]}em x {r["fontPx"]:.0f}px = {rpx:.1f}px thick, no spikes, no holes (export)', f'p95 distance {np.percentile(dr, 95):.2f}px, pixels beyond r+3: {spikes}, uncovered {holes:.4f}')
open(f'{d}/verify.txt', 'w').write('\n'.join(out) + f"\n{sum(o.startswith('PASS') for o in out)}/{len(out)} passed\n")
print(sum(o.startswith('PASS') for o in out), '/', len(out), 'passed')
