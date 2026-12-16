import json, sys
from PIL import Image
import numpy as np
d=sys.argv[1]
rep=json.load(open(f'{d}/capstyles.json'))
none=np.asarray(Image.open(f'{d}/capstyles-none-export.png').convert('RGB')).astype(int)
rows=[]
bad=0
for r in rep:
    if 'error' in r: print(r['id'],'ERROR',r['error']); bad+=1; continue
    img=np.asarray(Image.open(f"{d}/capstyles-{r['id']}-export.png").convert('RGB')).astype(int)
    diff=np.abs(img-none).max(axis=2)
    s=r['scale']; R=r['rect']
    rect=[R['left']*s,R['top']*s,R['right']*s,R['bottom']*s]
    fs0=float(r['fontSize'][:-2])*s
    # only pixels near the preview's caption box (a margin of one font height for glow and shadow): the harness's grey placeholder text
    # elsewhere in the frame differs by a few anti-aliased pixels between any two captures and is not caption ink
    win=np.zeros_like(diff,dtype=bool)
    y0,y1=max(0,int(rect[1]-fs0)),min(diff.shape[0],int(rect[3]+fs0)); x0,x1=max(0,int(rect[0]-fs0)),min(diff.shape[1],int(rect[2]+fs0))
    win[y0:y1,x0:x1]=True
    ys,xs=np.where((diff>24)&win)
    if len(xs)==0: print(r['id'],'NO CAPTION PIXELS IN EXPORT'); bad+=1; continue
    ink=[int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())]
    # horizontal extent of ink vs DOM line box; vertical containment
    fs=float(r['fontSize'][:-2])*s
    dl=ink[0]-rect[0]; dr=ink[2]-rect[2]; dt=ink[1]-rect[1]; db=ink[3]-rect[3]
    # ink centre vs rect centre
    cx=(ink[0]+ink[2])/2-(rect[0]+rect[2])/2; cy=(ink[1]+ink[3])/2-(rect[1]+rect[3])/2
    rows.append((r['id'],round(fs),[round(v) for v in rect],ink,round(cx,1),round(cy,1),len(xs)))
    ok = abs(cx)<=0.06*fs*3 and abs(cy)<=0.5*fs
    if not ok: bad+=1
    print(f"{r['id']:26} fs={round(fs):4} rect={[round(v) for v in rect]} ink={ink} dcx={cx:6.1f} dcy={cy:6.1f} px={len(xs):6} {'OK' if ok else 'CHECK'}")
print('flagged',bad,'of',len(rep))
