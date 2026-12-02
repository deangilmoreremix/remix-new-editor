#!/usr/bin/env python3 -I
"""Second pass on the masked guide textures: OCR at 3x and mask tiny leftovers (thumbnail watermarks, tool names, example counts).
usage: mask-fine.py studio[,studio...]  (edits public/studio/<id>/*.png in place; idempotent)"""
import sys,os,re,glob,subprocess,csv,io
from PIL import Image,ImageFilter
import numpy as np
ROOT='/home/user/remix-new-editor/video/project/public/studio'
RX=re.compile(r"minimax|hailuo|seedance|veo|kling|sora|flux|banana|ltx|gpt|openai|openal|videodb|ffmpeg|open[- ]?source|^opensource|^examples?$|^\d+examples?$|^models?$|^28$|^h3$",re.I)
for sid in sys.argv[1].split(','):
    for f in sorted(glob.glob(f'{ROOT}/{sid}/*.png')):
        im=Image.open(f).convert('RGB'); big=im.resize((im.width*3//2,im.height*3//2),Image.LANCZOS); big.save('/tmp/claude-0/gm/_f.png')
        r=subprocess.run(['tesseract','/tmp/claude-0/gm/_f.png','-','--psm','11','tsv'],capture_output=True,text=True,env={**os.environ,'OMP_THREAD_LIMIT':'1'}).stdout
        a=np.array(im); n=0
        for row in csv.DictReader(io.StringIO(r),delimiter='\t',quoting=csv.QUOTE_NONE):
            w=(row.get('text') or '').strip(); 
            if not w or float(row['conf'])<25 or not RX.search(w): continue
            x,y,ww,h=[int(row[k])*2//3 for k in('left','top','width','height')]
            x0,y0,x1,y1=max(2,x-4),max(0,y-3),min(a.shape[1]-3,x+ww+4),min(a.shape[0],y+h+3)
            ring=np.concatenate([a[y0:y1,x0-2].reshape(-1,3),a[y0:y1,x1+2].reshape(-1,3)]).astype(float)
            if ring.std(axis=0).mean()<22:
                for yy in range(y0,y1):
                    l=a[yy,x0-1].astype(float); rr=a[yy,x1+1].astype(float); t=np.linspace(0,1,x1-x0+1)[:,None]; a[yy,x0:x1+1]=(l*(1-t)+rr*t).astype(np.uint8)
            else:
                reg=Image.fromarray(a[y0:y1,x0:x1+1]).filter(ImageFilter.GaussianBlur(6)); a[y0:y1,x0:x1+1]=(np.array(reg)*0.35).astype(np.uint8)
            n+=1
        if n: Image.fromarray(a).save(f)
        print(sid,os.path.basename(f),n,flush=True)
