"""Usage: python3 -I final49-edge.py <dir> id...  Separates edge anti-aliasing noise from real differences: hot px (final27 metric), hot px with a 5x5 box blur and best +-1 px shift (libverify metric, gate >120), and the area of the drawn colour in each picture."""
import sys, numpy as np
from PIL import Image, ImageFilter
d = sys.argv[1]
def blur5(a):
    p = np.pad(a, ((2,2),(2,2),(0,0)), mode='edge'); c = np.cumsum(np.cumsum(p,0),1); c = np.pad(c, ((1,0),(1,0),(0,0)))
    return (c[5:,5:]-c[:-5,5:]-c[5:,:-5]+c[:-5,:-5])/25.0
for i in sys.argv[2:]:
    p = Image.open(f'{d}/{i}-preview.png').convert('RGB'); e = Image.open(f'{d}/{i}-export.png').convert('RGB').resize(p.size, Image.LANCZOS)
    P = np.asarray(p).astype(float); E = np.asarray(e).astype(float)
    g = lambda im: np.asarray(im.filter(ImageFilter.GaussianBlur(1))).astype(int)
    hot = int((np.abs(g(p)-g(e)).max(axis=2) > 90).sum())
    A, B = blur5(P), blur5(E); h, w = A.shape[:2]; best = None
    for dy in (-1,0,1):
        for dx in (-1,0,1):
            ys,ye,xs,xe = max(0,-dy),h-max(0,dy),max(0,-dx),w-max(0,dx)
            c = int((np.abs(A[ys:ye,xs:xe]-B[ys+dy:ye+dy,xs+dx:xe+dx]).sum(2) > 90).sum()); best = c if best is None or c < best else best
    red = lambda a: int(((a[:,:,0]>180)&(a[:,:,1]<80)&(a[:,:,2]<80)).sum())
    print(f'{i.ljust(18)} hot={hot} libverify-mismatch={best} red-area preview={red(P)} export={red(E)}')
