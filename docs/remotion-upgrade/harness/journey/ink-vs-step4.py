# Usage: ink-vs-step4.py <outdir> <words...>   Reads <outdir>/rows.json (step4After rows) and <outdir>/export.mp4,
# decodes the frame at 1.5 s and measures the near-white ink inside the layer's Step 4 box (+30 px) against that box and the 2% safe margin.
import json, subprocess, sys, numpy as np
from PIL import Image
out = sys.argv[1]; words = set(' '.join(sys.argv[2:]).split()); which = 'step4After' if len(sys.argv) > 1 else 'step4'
R = json.load(open(f'{out}/rows.json'))
rows = [o for o in R[which]['out'] if o['text'] in words][:int(len(words)*0+10**6)]
# the editor stage's rows follow the Step 4 rows in the same list (whole-line text nodes); Step 4 rows are per word and come first
first_whole = next((i for i,o in enumerate(R[which]['out']) if ' ' in o['text'] and o['text'].split()[0] in words), len(R[which]['out']))
rows = [o for o in R[which]['out'][:first_whole] if o['text'] in words]
fs = rows[0]['fs']
box = dict(l=min(o['l'] for o in rows), r=max(o['r'] for o in rows), t=min(o['t'] for o in rows), b=max(o['b'] for o in rows))
subprocess.run(['ffmpeg','-v','error','-y','-ss','1.5','-i',f'{out}/export.mp4','-frames:v','1',f'{out}/frame.png'],check=True)
im = np.asarray(Image.open(f'{out}/frame.png').convert('RGB')).astype(int); H, W, _ = im.shape
pad = 4; pady = 24; x0, x1 = max(0,int(box["l"]-pad)), min(W,int(box["r"]+pad)); y0, y1 = max(0,int(box["t"]-pady)), min(H,int(box["b"]+pady))
reg = im[y0:y1, x0:x1]; m = (reg.min(axis=2) >= 225)
ys, xs = np.where(m)
res = dict(frame=[W, H], step4_box=box, region=[x0, y0, x1, y1], ink_px=int(m.sum()))
if m.sum():
    ink = dict(l=x0+int(xs.min()), r=x0+int(xs.max())+1, t=y0+int(ys.min()), b=y0+int(ys.max())+1)
    mx, my = 0.02*W, 0.02*H
    res.update(ink=ink, ink_inside_step4_box=bool(ink['l']>=box['l']-0.12*fs and ink['r']<=box['r']+0.12*fs and ink['t']>=box['t']-2 and ink['b']<=box['b']+2),
      safe_margin_px=[mx, my], ink_inside_safe=bool(ink['l']>=mx and ink['r']<=W-mx and ink['t']>=my and ink['b']<=H-my),
      box_inside_safe=bool(box['l']>=mx and box['r']<=W-mx and box['t']>=my and box['b']<=H-my),
      ink_minus_box=dict(l=ink['l']-box['l'], r=ink['r']-box['r'], t=ink['t']-box['t'], b=ink['b']-box['b']),
      bottom_gap_px=H-ink['b'], right_gap_px=W-ink['r'])
# the same white-ink measure on the Step 4 live-preview screenshot (scaled to export size): the real like-for-like comparison, since the DOM box is a line box, not the ink
try:
    sh = Image.open(f'{out}/step4-after-fix-player.png').convert('RGB'); sh = sh.resize((W, H), Image.LANCZOS)
    a = np.asarray(sh).astype(int)[y0:y1, x0:x1]; m2 = a.min(axis=2) >= 225; ys2, xs2 = np.where(m2)
    if m2.sum():
        p = dict(l=x0+int(xs2.min()), r=x0+int(xs2.max())+1, t=y0+int(ys2.min()), b=y0+int(ys2.max())+1)
        res['step4_screenshot_ink'] = p
        res['export_minus_step4_ink'] = {k: res['ink'][k] - p[k] for k in p} if 'ink' in res else None
except Exception as e: res['step4_screenshot_error'] = str(e)
print(json.dumps(res, indent=1)); json.dump(res, open(f'{out}/ink.json','w'), indent=1)
