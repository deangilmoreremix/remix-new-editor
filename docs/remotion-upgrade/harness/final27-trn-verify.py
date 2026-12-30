"""Usage: python3 -I final27-trn-verify.py <trnDir> <id>. Decodes the real-UI MP4 export at each preview frame (ffmpeg, exact frame index) and compares it with the live-Player screenshot taken in the same modal run."""
import json, subprocess, sys, os
import numpy as np
from PIL import Image
d, tid = sys.argv[1:3]
j = json.load(open(f'{d}/trn-{tid}.json')); mp4 = f'{d}/final-{tid}.mp4'
fps = j['fps']; ok = True
pr = json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,nb_frames','-of','json',mp4]))['streams'][0]
print(tid, 'mp4', pr['width'], 'x', pr['height'], 'frames', pr.get('nb_frames'), 'introLen', j['introLen'], 'transition frames', j['D'])
def hotmask(a, b): return (np.abs(a-b).max(axis=2) > 60)
for k, s in j['shots'].items():
    f = s['frame']; png = f'{d}/mp4-{tid}-{k}.png'
    subprocess.check_call(['ffmpeg','-v','error','-y','-i',mp4,'-vf',f'select=eq(n\\,{f})','-vframes','1',png])
    pv = Image.open(f'{d}/preview-{tid}-{k}.png').convert('RGB'); C = 8; pv = pv.crop((C, C, pv.width - C, pv.height - C)); W,H = pv.size  # 8 px off: the stage's rounded corner / outline are editor chrome
    mm = Image.open(png).convert('RGB'); sx = mm.width / (W + 2*C); m = mm.crop((round(C*sx), round(C*sx), mm.width - round(C*sx), mm.height - round(C*sx))).resize((W,H), Image.LANCZOS)
    a = np.asarray(pv).astype(int); b = np.asarray(m).astype(int)
    from PIL import ImageFilter
    a2 = np.asarray(pv.filter(ImageFilter.GaussianBlur(1.5))).astype(int); b2 = np.asarray(m.filter(ImageFilter.GaussianBlur(1.5))).astype(int)
    # the selected-layer toolbar of the editor floats over the bottom-left of the stage (editor chrome, not composition): masked in both pictures
    tb = (slice(int(H*0.78), H), slice(0, int(W*0.17)))
    for arr in (a, b, a2, b2): arr[tb] = 0
    hot = hotmask(a2, b2); pct = 100 * hot.mean()
    reg = {'left-third': hot[:, :W//3].mean()*100, 'centre': hot[:, W//3:2*W//3].mean()*100, 'right-third': hot[:, 2*W//3:].mean()*100}
    # explicit geometry: left / right edge of the lit picture (columns whose mean brightness is above the dark background), in px of the 880-wide stage
    def edges(x):
        x = x[:, 24:-24]  # skip the editor's dashed safe-area outline, which only the live preview has
        col = (x.max(axis=2) > 60).mean(axis=0); lit = np.nonzero(col > 0.25)[0]  # columns where a quarter of the rows hold picture (not the near-black stage)
        return (int(lit.min()) + 24, int(lit.max()) + 24) if len(lit) else None
    ea, eb = edges(a), edges(b)
    edev = max(abs(p - q) for p, q in zip(ea, eb)) if ea and eb else (0 if ea is None and eb is None else 999)
    # explicit colour of the three things that must be shaded together: the logo, the headline text, a video stripe (mean RGB, % deviation)
    probes = {'logo': (0.30, 0.22, 0.37, 0.29), 'text': (0.29, 0.69, 0.38, 0.75), 'stripe': (0.29, 0.50, 0.33, 0.58)}
    cdev = {}
    for n, (x0, y0, x1, y1) in probes.items():
        sl = (slice(int(H*y0), int(H*y1)), slice(int(W*x0), int(W*x1)))
        ma, mb = a[sl].mean(axis=(0, 1)), b[sl].mean(axis=(0, 1))
        cdev[n] = float(np.abs(ma - mb).max() / max(1.0, ma.max()) * 100) if max(ma.max(), mb.max()) > 40 else 0.0  # dark = nothing to compare
    good = pct < 1.0 and max(reg.values()) < 1.5 and edev <= 3 and max(cdev.values()) < 15
    ok = ok and good
    print(f'  {k:6s} frame {f:3d} whole-frame hot={pct:.3f}%  regions ' + ' '.join(f'{n}={v:.2f}%' for n,v in reg.items()) + f'  picture edges preview={ea} mp4={eb} dev={edev}px  colour dev% ' + ' '.join(f'{n}={v:.1f}' for n,v in cdev.items()) + f'  {"OK" if good else "OUT"}')
print('RESULT', tid, 'PASS' if ok else 'FAIL')
