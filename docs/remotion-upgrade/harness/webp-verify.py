"""Usage: python3 -I webp-verify.py <animated.webp> <reference.mp4> <outDir>
Decodes the animated WebP with libwebp (Pillow's WebPAnimDecoder) and checks: RIFF chunk structure (frame count, durations, loop), canvas size, and per frame time the picture
against the MP4 export of the same project (resized to the WebP's size): whole-frame MAD, and the text region (the white ink of the lettering: bounding box, within 3 px)."""
import struct, subprocess, sys, os
import numpy as np
from PIL import Image
webp, mp4, out = sys.argv[1:4]
os.makedirs(out, exist_ok=True)
b = open(webp, 'rb').read()
assert b[:4] == b'RIFF' and b[8:12] == b'WEBP' and struct.unpack('<I', b[4:8])[0] + 8 == len(b), 'RIFF size'
o = 12; durs = []; loop = None; canvas = None; flags = None
while o < len(b):
    t = b[o:o + 4]; sz = struct.unpack('<I', b[o + 4:o + 8])[0]
    if t == b'VP8X': flags = b[o + 8]; canvas = (int.from_bytes(b[o + 12:o + 15], 'little') + 1, int.from_bytes(b[o + 15:o + 18], 'little') + 1)
    if t == b'ANIM': loop = struct.unpack('<H', b[o + 12:o + 14])[0]
    if t == b'ANMF': durs.append(int.from_bytes(b[o + 8 + 12:o + 8 + 15], 'little'))
    o += 8 + sz + (sz & 1)
im = Image.open(webp)
print(f'webp: {len(b)} bytes, libwebp decode {im.size} frames={im.n_frames} (ANMF chunks {len(durs)}), animation flag={bool(flags & 2)}, canvas={canvas}, loop count={loop} (0 = forever)')
print(f'frame durations: {sorted(set(durs))} ms, total {sum(durs)} ms')
ok = im.size == canvas and im.n_frames == len(durs) and loop == 0 and bool(flags & 2)
dur = float(subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=duration', '-of', 'csv=p=0', mp4]).decode().split()[0])
print(f'reference mp4 duration {dur:.3f} s; webp total {sum(durs) / 1000:.3f} s; difference {abs(sum(durs) / 1000 - dur) * 1000:.0f} ms (one frame of the 12.5 fps grid = 80 ms)')
ok = ok and abs(sum(durs) / 1000 - dur) <= 0.08
W, H = im.size
def white(a):  # the lettering: near-white, unsaturated
    return (a.min(axis=2) > 225)
def bbox(m):
    ys, xs = np.nonzero(m)
    return (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())) if len(ys) else None
rows = []
for k in (10, 30, 50, 62):
    t = sum(durs[:k]) / 1000.0
    im.seek(k); w = np.asarray(im.convert('RGB')).astype(int)
    png = f'{out}/mp4-{k}.png'
    subprocess.check_call(['ffmpeg', '-v', 'error', '-y', '-ss', f'{t:.3f}', '-i', mp4, '-frames:v', '1', '-vf', f'scale={W}:{H}:flags=lanczos', png])
    m = np.asarray(Image.open(png).convert('RGB')).astype(int)
    Image.fromarray(w.astype('uint8')).save(f'{out}/webp-{k}.png')
    mad = float(np.abs(w - m).mean())
    bw, bm = bbox(white(w)), bbox(white(m))
    # text region = the lower-left quarter where the business name and headline sit
    sub = (slice(int(H * 0.55), H), slice(0, int(W * 0.6)))
    tw, tm = bbox(white(w[sub])), bbox(white(m[sub]))
    dev = max(abs(a - c) for a, c in zip(tw, tm)) if tw and tm else (0 if tw is None and tm is None else 999)  # no lettering in either picture counts as agreement
    hot = int((np.abs(w - m).max(axis=2) > 90).sum())
    line = f'frame {k} t={t:.2f}s whole MAD={mad:.2f} hot px(>90)={hot}/{W * H} text-region ink bbox webp={tw} mp4={tm} max deviation={dev}px'
    print(line)
    rows.append((mad, dev))
    ok = ok and mad < 12 and dev <= 3
print('RESULT', 'PASS' if ok else 'FAIL')
