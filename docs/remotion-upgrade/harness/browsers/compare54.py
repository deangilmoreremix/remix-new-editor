"""Usage: python3 -I compare54.py <chromiumDir> <firefoxDir>  (frames written by final54-export.mjs).
Firefox writes its MP4 in a different colour range / tag than Chromium (see BROWSER_COMPATIBILITY_MATRIX.md), so raw hot-pixel counts are not meaningful. Per case this prints:
  colour: mean (Firefox - Chromium) per channel, and the per-channel linear map  chromium ~= a * firefox + b  (least squares over the whole frame);
  after-map hot px: pixels whose channel difference is still > 90 after that map and a 1 px blur (same threshold as the product gate, but colour-corrected);
  edge: a Sobel edge map (luma, threshold 48) of each frame, edges of one that have NO edge of the other within 1 px (count) and the share of all Chromium edge pixels."""
import sys, json, os
import numpy as np
from PIL import Image, ImageFilter
c_dir, f_dir = sys.argv[1:3]
def load(p): return np.asarray(Image.open(p).convert('RGB')).astype(float)
def sobel(a):
    g = a @ np.array([0.299, 0.587, 0.114])
    p = np.pad(g, 1, mode='edge')
    gx = (p[:-2, 2:] + 2 * p[1:-1, 2:] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[1:-1, :-2] + p[2:, :-2])
    gy = (p[2:, :-2] + 2 * p[2:, 1:-1] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[:-2, 1:-1] + p[:-2, 2:])
    return np.hypot(gx, gy)
def dil(m):
    p = np.pad(m, 1); o = np.zeros_like(m)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1): o |= p[1 + dy:1 + dy + m.shape[0], 1 + dx:1 + dx + m.shape[1]]
    return o
def comps(a, minarea=30):
    m = a.min(axis=2) > 200; seen = np.zeros(m.shape, bool); res = []; H, W = m.shape
    for y0, x0 in zip(*np.nonzero(m)):
        if seen[y0, x0]: continue
        st = [(y0, x0)]; seen[y0, x0] = True; ys = []; xs = []
        while st:
            y, x = st.pop(); ys.append(y); xs.append(x)
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                yy, xx = y + dy, x + dx
                if 0 <= yy < H and 0 <= xx < W and m[yy, xx] and not seen[yy, xx]: seen[yy, xx] = True; st.append((yy, xx))
        if len(ys) >= minarea: res.append((float(np.mean(xs)), float(np.mean(ys)), len(ys)))
    return res
def glyphs(a, b):
    """White fill components (colour tolerant: white stays > 200 in both ranges), matched by nearest centroid: (n_chromium, n_firefox, mean |dx|, mean |dy|, max px)."""
    A, B = comps(a), comps(b)
    if not A or not B: return None
    free = list(range(len(B))); offs = []
    for ax, ay, _ in A:
        if not free: break
        j = min(free, key=lambda k: (B[k][0] - ax) ** 2 + (B[k][1] - ay) ** 2); free.remove(j); offs.append((B[j][0] - ax, B[j][1] - ay))
    o = np.array(offs); d = np.hypot(o[:, 0], o[:, 1])
    return (len(A), len(B), round(float(np.abs(o[:, 0]).mean()), 2), round(float(np.abs(o[:, 1]).mean()), 2), round(float(d.max()), 2))
def shift(m, dy, dx):
    return np.roll(np.roll(m, dy, 0), dx, 1)
out = {}
for fn in sorted(os.listdir(c_dir)):
    if not fn.endswith('.png'): continue
    if not os.path.exists(f'{f_dir}/{fn}'): print(fn[:-4].ljust(34), 'MISSING in firefox'); continue
    c, f = load(f'{c_dir}/{fn}'), load(f'{f_dir}/{fn}')
    if c.shape != f.shape: print(fn[:-4].ljust(34), 'SIZE', c.shape, f.shape); continue
    off = (f - c).mean(axis=(0, 1))
    mad_raw = np.abs(f - c).mean()
    coef = []; fm = np.empty_like(f)
    for k in range(3):
        a, b = np.polyfit(f[:, :, k].ravel(), c[:, :, k].ravel(), 1); coef.append((round(float(a), 3), round(float(b), 1))); fm[:, :, k] = np.clip(a * f[:, :, k] + b, 0, 255)
    bl = lambda x: np.asarray(Image.fromarray(x.astype('uint8')).filter(ImageFilter.GaussianBlur(1))).astype(int)
    hot = int((np.abs(bl(fm) - bl(c)).max(axis=2) > 90).sum())
    hot_raw = int((np.abs(bl(f) - bl(c)).max(axis=2) > 90).sum())
    ec, ef = sobel(c) > 48, sobel(fm) > 48
    miss_f = int((ec & ~dil(ef)).sum()); miss_c = int((ef & ~dil(ec)).sum())
    share = (miss_f + miss_c) / max(1, ec.sum() + ef.sum())
    # Edge agreement allowing 3 px (dilate three times) and after the best whole-frame shift within +-3 px (1 px tolerance).
    d3 = lambda m: dil(dil(dil(m)))
    share3 = (int((ec & ~d3(ef)).sum()) + int((ef & ~d3(ec)).sum())) / max(1, ec.sum() + ef.sum())
    best = min(((int((ec & ~dil(shift(ef, dy, dx))).sum()) + int((shift(ef, dy, dx) & ~dil(ec)).sum()), dy, dx) for dy in range(-3, 4) for dx in range(-3, 4)))
    share_sh = best[0] / max(1, ec.sum() + ef.sum())
    gl = glyphs(c, f)
    mad_fit = np.abs(fm - c).mean()
    out[fn[:-4]] = dict(off=[round(float(x), 2) for x in off], mad_raw=round(float(mad_raw), 2), mad_fit=round(float(mad_fit), 2), hot_raw=hot_raw, hot_fit=hot, edges=int(ec.sum()), edge_miss_ff=miss_f, edge_miss_cr=miss_c, edge_share=round(float(share), 4), edge_share_tol3=round(float(share3), 4), best_shift=[best[2], best[1]], edge_share_after_shift=round(float(share_sh), 4), glyphs=gl)
    print(fn[:-4].ljust(34), f'offRGB={out[fn[:-4]]["off"]} madRaw={mad_raw:.2f} madFit={mad_fit:.2f} hotRaw={hot_raw} hotFit={hot} edges={int(ec.sum())} edgeMiss1px={share*100:.2f}% tol3px={share3*100:.2f}% bestShift(dx,dy)=({best[2]},{best[1]}) afterShift={share_sh*100:.2f}% glyphs(nC,nF,|dx|,|dy|,max)={gl}')
json.dump(out, open(f'{f_dir}/compare.json', 'w'), indent=1)
