"""Usage: python3 final46-textbg-diff.py <outDir>. Decodes frame 45 of each exported MP4 and compares the magenta background box
(bounding box, area, mean abs diff in the box) with the Player preview scaled to the video size."""
import json, subprocess, sys
from PIL import Image
import numpy as np
out = sys.argv[1]; rows = []
for c in json.load(open(f"{out}/final46-lottie-report.json")):
    if 'error' in c: continue
    f = c['frames'][0]; png = f"{out}/textbg-{c['tag']}-f{f}-export.png"
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',f"{out}/textbg-{c['tag']}.{c['ext']}",'-vf',f"select=eq(n\\,{f})",'-vframes','1',png],check=True)
    ex = np.asarray(Image.open(png).convert('RGB')).astype(float)
    pv = np.asarray(Image.open(f"{out}/textbg-{c['tag']}-f{f}-preview-with.png").convert('RGB').resize((ex.shape[1],ex.shape[0]),Image.LANCZOS)).astype(float)
    ctl = np.asarray(Image.open(f"{out}/textbg-{c['tag']}-f{f}-preview-without.png").convert('RGB').resize((ex.shape[1],ex.shape[0]),Image.LANCZOS)).astype(float)
    def box(a):
        m = (a[:,:,0] > 150) & (a[:,:,2] > 150) & (a[:,:,1] < 90)
        ys, xs = np.where(m)
        return ([int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())], int(m.sum())) if len(xs) else (None, 0)
    be, ae = box(ex); bp, ap = box(pv)
    rows.append({'aspect': c['aspect'], 'size': f"{ex.shape[1]}x{ex.shape[0]}", 'export_box': be, 'preview_box': bp, 'export_area': ae, 'preview_area': ap,
                 'box_delta_px': [be[i]-bp[i] for i in range(4)] if be and bp else None, 'diff_with': round(float(np.abs(pv-ex).mean()),3), 'diff_control_no_bg': round(float(np.abs(ctl-ex).mean()),3)})
    print(rows[-1])
json.dump(rows, open(f"{out}/final46-textbg-metrics.json",'w'), indent=1)
