"""Usage: python3 -I final27-verify.py <dir> [prefix]. Per case: preview vs export (hot px, limit 60); for a case with a `ref`: its preview vs the ref's preview (word / unit entrance mode must draw what the plain text draws)."""
import json, sys
import numpy as np
from PIL import Image, ImageFilter
d = sys.argv[1]; pre = sys.argv[2] if len(sys.argv) > 2 else ''
rep = [r for r in json.load(open(f'{d}/report.json'))]
def load(p): return np.asarray(Image.open(p).convert('RGB')).astype(int)
b1 = lambda a: np.asarray(Image.fromarray(a.astype('uint8')).filter(ImageFilter.GaussianBlur(1))).astype(int)
hotpx = lambda x, y: int((np.abs(b1(x) - b1(y)).max(axis=2) > 90).sum())
def comps(a):
    """Connected components of the white text fill (min channel > 200): (cx, cy, area), sorted by x then y."""
    m = a.min(axis=2) > 200
    seen = np.zeros(m.shape, bool); out = []
    H, W = m.shape
    for y0, x0 in zip(*np.nonzero(m)):
        if seen[y0, x0]: continue
        st = [(y0, x0)]; seen[y0, x0] = True; ys = []; xs = []
        while st:
            y, x = st.pop(); ys.append(y); xs.append(x)
            for dy, dx in ((1,0),(-1,0),(0,1),(0,-1)):
                yy, xx = y + dy, x + dx
                if 0 <= yy < H and 0 <= xx < W and m[yy, xx] and not seen[yy, xx]: seen[yy, xx] = True; st.append((yy, xx))
        if len(ys) >= 6: out.append((float(np.mean(xs)), float(np.mean(ys)), len(ys)))
    return sorted(out)
def tol(p, q):
    """Glyph-by-glyph agreement of two pictures: number of fill components whose nearest counterpart in the other picture is more than 2 px away or whose area differs by more than 15%, or that exist in one picture only.
    Counterparts are matched by nearest centroid (final30: pairing by x order swapped glyphs of two wrapped rows whose x differed by a sub-pixel)."""
    A, B = comps(p), comps(q)
    if len(A) != len(B): return 1000 + abs(len(A) - len(B))
    free = list(range(len(B))); n = 0
    for ax, ay, aa in A:
        j = min(free, key=lambda k: (B[k][0] - ax) ** 2 + (B[k][1] - ay) ** 2)
        free.remove(j); bx, by, ba = B[j]
        if abs(ax - bx) > 2 or abs(ay - by) > 2 or abs(aa - ba) > 0.15 * max(aa, ba): n += 1
    return n
bad = 0
for r in rep:
    if pre and not r['id'].startswith(pre): continue
    p = load(f"{d}/{r['id']}-preview.png"); e = load(f"{d}/{r['id']}-export.png")
    ed = np.asarray(Image.fromarray(e.astype('uint8')).resize((p.shape[1], p.shape[0]), Image.LANCZOS)).astype(int)
    h1 = hotpx(ed, p); line = f"{r['id'].ljust(20)} export-vs-preview hot={h1}"
    ok = h1 <= 60
    if r.get('ref'):
        try:
            q = load(f"{d}/{r['ref']}-preview.png"); h2 = hotpx(q, p); t2 = tol(q, p); line += f"  vs-plain-preview hot={h2} glyphs-off={t2}"; ok = ok and t2 == 0
        except FileNotFoundError: line += ' (ref missing)'
    bad += not ok
    print(('PASS ' if ok else 'FAIL ') + line)
print('failures', bad)
