#!/usr/bin/env python3 -I
"""Mask model names / counts in the repo's guide screenshots and write 2x PNG textures.
In:  public/guides/<dir>/<file>.webp (1440x900) + OCR hits (see ocr_guides.py, /tmp/claude-0/gm/ocr.json)
Out: video/project/public/studio/<id>/<file>.png (2880x1800)
Masks whole OCR text lines that contain a hit (row-wise gradient fill between the neighbouring pixels).
"""
import json,re,os,sys,subprocess,csv,io
from PIL import Image
import numpy as np
ROOT='/home/user/remix-new-editor'
OCR=json.load(open('/tmp/claude-0/gm/ocr.json'))
ts=open(f'{ROOT}/video/project/src/sc/studio/data.ts').read()+open(f'{ROOT}/video/project/src/sc/studio/data2.ts').read()
ONLY=[x for x in os.environ.get('ONLY','').split(',') if x]
studios=re.findall(r"id: '([a-z]+)', dir: '([a-z-]+)'.*?steps: \[(.*?)\]\s*\},",ts,re.S)
RX=re.compile(r"seedance|banana|ltx|flux|pulid|gpt|kling|veo\d?|minimax|hailuo|sora|runway|wan\d|kontext|pika|midjourney|ideogram|krea|imagen|gemini|claude|openai|hunyuan|nano|reasoning|models?\b|\d+\+|^free$|open[- ]source|\$\d|credits?|pricing|price|videodb|openal|openai|kontext|\\(\\d+\\)",re.I)
XTRA=re.compile(r'^examples?$|^agents$')
CNT=re.compile(r'\b\d+\+?\s*(models?|agents?|tools?|effects?|templates?|examples?|apps?)\b',re.I)
def lines(path):
    im=Image.open(path).convert('RGB').resize((2880,1800),Image.LANCZOS); im.save('/tmp/claude-0/gm/_m.png')
    r=subprocess.run(['tesseract','/tmp/claude-0/gm/_m.png','-','--psm','11','tsv'],capture_output=True,text=True,env={**os.environ,'OMP_THREAD_LIMIT':'1'}).stdout
    L={}
    for row in csv.DictReader(io.StringIO(r),delimiter='\t',quoting=csv.QUOTE_NONE):
        w=(row.get('text') or '').strip()
        if not w or float(row['conf'])<30: continue
        k=(row['block_num'],row['par_num'],row['line_num']); x,y,ww,h=[int(row[a])//2 for a in('left','top','width','height')]
        e=L.setdefault(k,{'w':[], 'x0':x,'y0':y,'x1':x+ww,'y1':y+h}); e['w'].append(w); e['x0']=min(e['x0'],x);e['y0']=min(e['y0'],y);e['x1']=max(e['x1'],x+ww);e['y1']=max(e['y1'],y+h)
    return L
def fill(a,x0,y0,x1,y1):
    H,W=a.shape[:2]; x0=max(1,x0);x1=min(W-2,x1);y0=max(0,y0);y1=min(H,y1)
    for y in range(y0,y1):
        l=a[y,x0-1].astype(float); r=a[y,x1+1].astype(float); n=x1-x0+1
        t=np.linspace(0,1,n)[:,None]; a[y,x0:x1+1]=(l*(1-t)+r*t).astype(np.uint8)
n=0
for sid,d,body in studios:
    if ONLY and sid not in ONLY: continue
    os.makedirs(f'{ROOT}/video/project/public/studio/{sid}',exist_ok=True)
    for f in re.findall(r"S\('([a-z0-9-]+)'",body):
        key=f'{d}/{f}.webp'; p=f'{ROOT}/public/guides/{key}'
        im=Image.open(p).convert('RGB'); hits=OCR.get(key,{}).get('hits',[]) or (sid in os.environ.get('FORCE','').split(','))
        a=np.array(im.resize((2880,1800),Image.LANCZOS))
        if hits:
            for e in lines(p).values():
                if any(RX.search(w) or XTRA.search(w) for w in e['w']) or CNT.search(' '.join(e['w'])):
                    pad=3; fill(a,(e['x0']-pad)*2,(e['y0']-pad)*2,(e['x1']+pad)*2,(e['y1']+pad)*2); n+=1
        Image.fromarray(a).save(f'{ROOT}/video/project/public/studio/{sid}/{f}.png')
print('masked lines',n)
