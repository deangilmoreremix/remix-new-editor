# Usage: python3 codec-roundtrip.py <libverifyOutDir> <id_safe> [bitrate_kbps]
# Separates codec noise from real preview/export differences. For each sampled time of an id kept by libverify.mjs (<safe>-preview-<t>.png, <safe>-export-<t>.png, _base<i>.png):
# the PREVIEW frame itself is encoded with x264 the way the exporter's MP4 is tagged (yuvj420p, bt709, full range, same bitrate class) and decoded the way libverify decodes
# (scale=960:540 area), then libverify's two judgements are computed for: preview vs export, preview vs H264(preview), H264(preview) vs export:
#   parity  = min(coverage of one changed-pixel mask by the other, mask = |frame - background| summed over RGB > 40, dilated 4 px)  (the gate is parity < 0.6)
#   mismatch = pixels still differing after a 5x5 box blur (summed RGB difference > 90, best of +-1 px shifts)  (the gate is > 120 px and > 3 % of the drawn area)
import subprocess, sys, numpy as np
from PIL import Image
D, n = sys.argv[1].rstrip('/') + '/', sys.argv[2]
kbps = sys.argv[3] if len(sys.argv) > 3 else '2000'
load = lambda p: np.array(Image.open(p).convert('RGB')).astype(float)
def blur(a):
    p = np.pad(a, ((2, 2), (2, 2), (0, 0)), mode='edge'); c = np.cumsum(np.cumsum(p, 0), 1); c = np.pad(c, ((1, 0), (1, 0), (0, 0)))
    return (c[5:, 5:] - c[:-5, 5:] - c[5:, :-5] + c[:-5, :-5]) / 25.0
def mm(a, b):
    A, B = blur(a), blur(b); h, w = A.shape[:2]; best = None
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            ys, ye, xs, xe = max(0, -dy), h - max(0, dy), max(0, -dx), w - max(0, dx)
            c = int((np.abs(A[ys:ye, xs:xe] - B[ys + dy:ye + dy, xs + dx:xe + dx]).sum(2) > 90).sum()); best = c if best is None or c < best else best
    return best
def dil(m, r=4):
    h, w = m.shape; t = np.zeros_like(m)
    for dx in range(-r, r + 1):
        a = np.zeros_like(m)
        if dx >= 0: a[:, dx:] = m[:, :w - dx]
        else: a[:, :w + dx] = m[:, -dx:]
        t |= a
    o = np.zeros_like(m)
    for dy in range(-r, r + 1):
        a = np.zeros_like(m)
        if dy >= 0: a[dy:, :] = t[:h - dy, :]
        else: a[:h + dy, :] = t[-dy:, :]
        o |= a
    return o
def parity(a, b, base):
    ma, mb = np.abs(a - base).sum(2) > 40, np.abs(b - base).sum(2) > 40
    cov = lambda x, y: float((x & y).sum()) / max(1, int(x.sum()))
    return round(min(cov(ma, dil(mb)), cov(mb, dil(ma))), 3), int(ma.sum()), int(mb.sum())
def roundtrip(src, out, t, tag):
    mp4 = f'{D}rt_{tag}.mp4'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-loop', '1', '-i', src, '-vf', 'scale=1920:1080:flags=bicubic,format=yuvj420p', '-t', '3.5', '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuvj420p',
                    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-color_range', 'pc', '-b:v', f'{kbps}k', mp4], check=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', str(t), '-i', mp4, '-frames:v', '1', '-vf', 'scale=960:540:flags=area', out], check=True)
    r = load(out)
    import os; os.remove(mp4)
    return r
for i, t in enumerate(['0.8', '1.6', '2.4']):
    base, prev, exp = load(f'{D}_base{i}.png'), load(f'{D}{n}-preview-{t}.png'), load(f'{D}{n}-export-{t}.png')
    rt = roundtrip(f'{D}{n}-preview-{t}.png', f'{D}_rt{i}.png', t, f'{n[:8]}{i}')
    print(f't={t}: parity preview/export {parity(prev, exp, base)} | preview/H264(preview) {parity(prev, rt, base)} | H264(preview)/export {parity(rt, exp, base)}'
          f' || blurred mismatch preview/export {mm(prev, exp)} | preview/H264(preview) {mm(prev, rt)} | H264(preview)/export {mm(rt, exp)}')
