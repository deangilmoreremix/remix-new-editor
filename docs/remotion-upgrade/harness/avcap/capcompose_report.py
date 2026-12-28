import json
from PIL import Image
import numpy as np
d='capc'
rep=json.load(open(f'{d}/capcompose.json'))
print('Preview DOM box vs export-still ink box (export px). dir = CSS direction of the caption line; lines = lines drawn in the preview.')
for r in rep:
    asp=r['aspect'].replace(':','x')
    none=np.asarray(Image.open(f'{d}/capcompose-none-{asp}.png').convert('RGB')).astype(int)
    s=r['scale']; R=r['rect']; rect=[R['left']*s,R['top']*s,R['right']*s,R['bottom']*s]
    img=np.asarray(Image.open(f"{d}/capcompose-{r['id']}.png").convert('RGB')).astype(int)
    H,W=img.shape[:2]
    df=np.abs(img-none).max(axis=2)
    fs=float(r['fontSize'][:-2])*s
    win=np.zeros_like(df,bool); win[max(0,int(rect[1]-fs)):min(H,int(rect[3]+fs)),max(0,int(rect[0]-fs)):min(W,int(rect[2]+fs))]=True
    ys,xs=np.where((df>24)&win)
    ink=[int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())]
    print(f"{r['id']:22} {r['aspect']:5} dir={r['dir']} lines={r['lines']} font={round(fs)}px DOM-y=[{rect[1]:.0f},{rect[3]:.0f}] ({(rect[1]+rect[3])/2/H:.3f} H) ink-y=[{ink[1]},{ink[3]}] DOM-x=[{rect[0]:.0f},{rect[2]:.0f}] ink-x=[{ink[0]},{ink[2]}] firstWordX={r['firstWordX']} lastWordX={r['lastWordX']}")
