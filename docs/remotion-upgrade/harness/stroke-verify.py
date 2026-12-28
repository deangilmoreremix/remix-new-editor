"""Usage: python3 -I stroke-verify.py <dir> (dir from strokecheck.mjs). For each case: preview-vs-export difference, and on the EXPORT frame the outline
thickness around the glyphs (Euclidean distance of every outline pixel to the nearest glyph pixel), holes in the ring, and spikes."""
import json, sys
import numpy as np
from PIL import Image, ImageFilter
d = sys.argv[1]
rep = {r['id']: r for r in json.load(open(f'{d}/report.json'))}
out = []
def say(ok, name, detail): out.append(('PASS ' if ok else 'FAIL ') + name + ' :: ' + detail); print(out[-1])
def load(p): return np.asarray(Image.open(p).convert('RGB')).astype(int)
def dist_map(glyph, rmax):
    dist = np.full(glyph.shape, np.inf)
    dist[glyph] = 0
    shifts = sorted(((dx, dy) for dx in range(-rmax, rmax + 1) for dy in range(-rmax, rmax + 1) if 0 < dx * dx + dy * dy <= rmax * rmax), key=lambda s: s[0] ** 2 + s[1] ** 2)
    p = np.pad(glyph, rmax)
    H, W = glyph.shape
    for dx, dy in shifts:
        cov = p[rmax + dy:rmax + dy + H, rmax + dx:rmax + dx + W]
        new = cov & np.isinf(dist)
        dist[new] = (dx * dx + dy * dy) ** 0.5
    return dist
OPAQUE = ['solid-svg', 'solid-thick', 'grad-svg', 'grad-thick', 'grad-multi-left', 'solid-multi-center', 'solid-rot', 'solid-spacing', 'solid-upper-lower']
for cid, r in rep.items():
    e = load(f'{d}/{cid}-export.png'); p = load(f'{d}/{cid}-preview.png')
    H, W = e.shape[:2]
    # preview screenshot is the player size (960 wide); compare downscaled export
    ed = np.asarray(Image.fromarray(e.astype('uint8')).resize((p.shape[1], p.shape[0]), Image.LANCZOS)).astype(int)
    blur = lambda a: np.asarray(Image.fromarray(a.astype('uint8')).filter(ImageFilter.GaussianBlur(2))).astype(int)
    mad = np.abs(blur(ed) - blur(p)).mean()
    say(mad <= 1.0, f'{cid}: preview==export (blurred mean abs diff over the frame <= 1.0)', f'MAD={mad:.3f}')
    if cid not in OPAQUE: continue
    rpx = r['outline']['width'] * r['fontPx']
    red = (e[:, :, 0] > 200) & (e[:, :, 1] < 70) & (e[:, :, 2] < 70)
    glyph = ((e[:, :, 0] > 200) & (e[:, :, 1] > 200)) & ~red
    ys, xs = np.nonzero(red | glyph)
    y0, y1, x0, x1 = max(0, ys.min() - 4), min(H, ys.max() + 5), max(0, xs.min() - 4), min(W, xs.max() + 5)
    gm, rm = glyph[y0:y1, x0:x1], red[y0:y1, x0:x1]
    dist = dist_map(gm, int(rpx) + 6)
    dr = dist[rm]
    near = (dist > 0.9) & (dist <= rpx - 1.5)
    bgc = (cropped_e := e[y0:y1, x0:x1]).sum(axis=2) < 200  # background-dark pixels only (anti-aliased edge pixels are neither red nor glyph)
    holes = (near & bgc).sum() / max(1, near.sum())
    spikes = int((dr > rpx + 3.0).sum())
    say(abs(np.percentile(dr, 95) - rpx) <= 1.5 and spikes == 0, f'{cid}: stroke width = {r["outline"]["width"]}em x {r["fontPx"]:.0f}px = {rpx:.1f}px, no spikes', f'p95 distance {np.percentile(dr, 95):.2f}px, max {dr.max():.2f}px, pixels beyond r+3: {spikes}')
    say(holes < 0.02, f'{cid}: ring has no holes next to the glyphs', f'uncovered fraction {holes:.4f}')
    # the round stroke touches the glyph extremes, so the red bounding box must stick out by r on all four sides if the SVG copy sits exactly on the text
    ry, rx = np.nonzero(rm); gy, gx = np.nonzero(gm)
    L, R, T, B = gx.min() - rx.min(), rx.max() - gx.max(), gy.min() - ry.min(), ry.max() - gy.max()
    if 'rot' not in cid:
        say(all(abs(v - rpx) <= 3.5 for v in (L, R, T, B)), f'{cid}: outline equally thick on all four sides (red bbox vs glyph bbox, each within 3.5 px of r; thin glyph tips are anti-aliased out of the glyph mask)', f'left {L} right {R} top {T} bottom {B} px (r={rpx:.1f})')
    # underlay kind
    say(r['underlay'] == 'svg-stroke', f'{cid}: drawn by the SVG stroke underlay', str(r['underlay']))
for cid in ['solid-wordmode-ring']:
    if cid in rep: say(rep[cid]['underlay'] is None, f'{cid}: word-by-word entrance keeps the ring (no SVG underlay)', str(rep[cid]['underlay']))
open(f'{d}/verify.txt', 'w').write('\n'.join(out) + f"\n{sum(o.startswith('PASS') for o in out)}/{len(out)} passed\n")
print(sum(o.startswith('PASS') for o in out), '/', len(out), 'passed')
