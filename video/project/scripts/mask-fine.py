#!/usr/bin/env python3 -I
"""Second pass on the masked guide textures: OCR a brightened 1.5x copy (catches faint grey UI text) and mask whole text lines that contain
a leftover claim (model names, '20+', 'models', 'NN examples', 'open source', tool names).
usage: mask-fine.py studio[,studio...]  (edits public/studio/<id>/*.png in place; idempotent)"""
import sys,os,re,glob,subprocess,csv,io
from PIL import Image,ImageFilter
import numpy as np
ROOT='/home/user/remix-new-editor/video/project/public/studio'
RX=re.compile(r"nano|pulid|kontext|minimax|hailuo|seedance|\bveo|kling|sora|flux|banana|ltx|gpt|openai|openal|videodb|ffmpeg|open[- ]?source|opensour|^sour|^examples?$|^models?\.*$|^\d+\+$|^28$|^h3$|^max$|qwen|sdxl|hunyuan|tencent|runway|topaz|\bluma\b|heygen|vadoo|llama|google|\bfree\b|^free$|wan[ -]?2",re.I)
def lines(a):
    big=Image.fromarray(np.clip(a.astype(np.float32)*4.0,0,255).astype(np.uint8)).resize((a.shape[1]*3//2,a.shape[0]*3//2),Image.LANCZOS); big.save('/tmp/claude-0/gm/_f.png')
    r=subprocess.run(['tesseract','/tmp/claude-0/gm/_f.png','-','--psm','11','tsv'],capture_output=True,text=True,env={**os.environ,'OMP_THREAD_LIMIT':'1'}).stdout
    L={}
    for row in csv.DictReader(io.StringIO(r),delimiter='\t',quoting=csv.QUOTE_NONE):
        w=(row.get('text') or '').strip()
        if not w or float(row['conf'])<20: continue
        x,y,ww,h=[int(row[k])*2//3 for k in('left','top','width','height')]
        e=L.setdefault((row['block_num'],row['par_num'],row['line_num']),{'w':[],'b':[x,y,x+ww,y+h]}); e['w'].append(w); b=e['b']; e['b']=[min(b[0],x),min(b[1],y),max(b[2],x+ww),max(b[3],y+h)]
    return [e for e in L.values() if any(RX.search(w) for w in e['w'])]
for sid in sys.argv[1].split(','):
    for f in sorted(glob.glob(f'{ROOT}/{sid}/*.png')):
        a=np.array(Image.open(f).convert('RGB')); n=0
        for e in lines(a):
            x0,y0,x1,y1=e['b']; x0=max(2,x0-5);y0=max(0,y0-4);x1=min(a.shape[1]-3,x1+5);y1=min(a.shape[0],y1+4)
            if x1-x0>1500: continue  # a mis-grouped row, skip rather than wipe the page
            ring=np.concatenate([a[y0:y1,x0-2].reshape(-1,3),a[y0:y1,x1+2].reshape(-1,3)]).astype(float)
            if ring.std(axis=0).mean()<22:
                for yy in range(y0,y1):
                    l=a[yy,x0-1].astype(float); rr=a[yy,x1+1].astype(float); t=np.linspace(0,1,x1-x0+1)[:,None]; a[yy,x0:x1+1]=(l*(1-t)+rr*t).astype(np.uint8)
            else:
                reg=Image.fromarray(a[y0:y1,x0:x1+1]).filter(ImageFilter.GaussianBlur(6)); a[y0:y1,x0:x1+1]=(np.array(reg)*0.3).astype(np.uint8)
            n+=1
        if n: Image.fromarray(a).save(f)
        print(sid,os.path.basename(f),n,flush=True)
