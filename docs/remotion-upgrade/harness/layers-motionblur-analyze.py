import sys, numpy as np, json
from PIL import Image
d=sys.argv[1]
def L(n): return np.asarray(Image.open(f'{d}/mb-{n}.png').convert('RGB')).astype(float)
out={}
for g in ['shape','lottie','text']:
    off=L(f'{g}-off-mp4f15')
    for v in ['blur','trail']:
        try: on=L(f'{g}-{v}-mp4f15')
        except Exception: continue
        diff=np.abs(on-off).mean()
        # horizontal extent of non-background pixels
        def ext(a):
            bg=a[2,2]; m=(np.abs(a-bg).sum(2)>40); xs=np.where(m.any(0))[0]
            return [int(xs.min()),int(xs.max()),int(m.sum())] if len(xs) else None
        out[f'{g}-{v}']={'mean_abs_diff_vs_off':round(float(diff),3),'extent_off':ext(off),'extent_on':ext(on)}
    for c in ['off']+[v for v in ['blur','trail'] if f'{g}-{v}-mp4f15'] :
        pass
    for v in ['off','blur','trail']:
        try:
            m=L(f'{g}-{v}-mp4f15'); p=L(f'{g}-{v}-preview'); 
            if m.shape!=p.shape: p=np.asarray(Image.fromarray(p.astype('uint8')).resize((m.shape[1],m.shape[0])).convert('RGB')).astype(float)
            out[f'{g}-{v}-mp4_vs_preview']=round(float(np.abs(m-p).mean()),3)
            s=L(f'{g}-{v}-still'); out[f'{g}-{v}-mp4_vs_still']=round(float(np.abs(m-s).mean()),3)
        except Exception as e: out[f'{g}-{v}-err']=str(e)
print(json.dumps(out,indent=1)); json.dump(out,open(f'{d}/mb-analysis.json','w'),indent=1)
