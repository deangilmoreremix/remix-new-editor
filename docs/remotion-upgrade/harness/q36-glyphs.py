"""Usage: python3 -I q36-glyphs.py <dir> <id>...  Glyph (fill component) centroid offsets, export (downscaled) vs preview, in preview px (the picture is 960 wide, export 1920)."""
import sys, numpy as np
from PIL import Image
exec(open('final27-verify.py').read().split('bad = 0')[0].split("d = sys.argv[1]")[0])
def load(p): return np.asarray(Image.open(p).convert('RGB')).astype(int)
def comps(a):
    m = a.min(axis=2) > 200; seen = np.zeros(m.shape, bool); out = []; H, W = m.shape
    for y0, x0 in zip(*np.nonzero(m)):
        if seen[y0, x0]: continue
        st = [(y0, x0)]; seen[y0, x0] = True; ys = []; xs = []
        while st:
            y, x = st.pop(); ys.append(y); xs.append(x)
            for dy, dx in ((1,0),(-1,0),(0,1),(0,-1)):
                yy, xx = y+dy, x+dx
                if 0 <= yy < H and 0 <= xx < W and m[yy, xx] and not seen[yy, xx]: seen[yy, xx] = True; st.append((yy, xx))
        if len(ys) >= 6: out.append((float(np.mean(xs)), float(np.mean(ys)), len(ys)))
    return out
d = sys.argv[1]
for i in [x for x in sys.argv[2:] if x != "-v"]:
    p = load(f'{d}/{i}-preview.png'); e = load(f'{d}/{i}-export.png')
    ed = np.asarray(Image.fromarray(e.astype('uint8')).resize((p.shape[1], p.shape[0]), Image.LANCZOS)).astype(int)
    A, B = comps(p), comps(ed); free = list(range(len(B))); offs = []
    for ax, ay, aa in A:
        if not free: break
        j = min(free, key=lambda k: (B[k][0]-ax)**2 + (B[k][1]-ay)**2); free.remove(j)
        offs.append((B[j][0]-ax, B[j][1]-ay, ax, ay))
    if "-v" in sys.argv: print([(round(o[2]),round(o[0],2),round(o[1],2)) for o in sorted(offs)])
    mx = max(offs, key=lambda o: abs(o[0])+abs(o[1])) if offs else None
    print(i, 'glyphs', len(A), len(B), 'max |dx| %.2f |dy| %.2f' % (max(abs(o[0]) for o in offs), max(abs(o[1]) for o in offs)), 'worst at x=%.0f y=%.0f (dx %.2f dy %.2f)' % (mx[2], mx[3], mx[0], mx[1]))
