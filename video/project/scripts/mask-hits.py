#!/usr/bin/env python3 -I
"""Apply word-box masks from the verify OCR json (/tmp/claude-0/gm/v2_<id>.json: word + box in texture px) to public/studio/<id>/<file>.png."""
import json,glob,re,sys
import numpy as np
from PIL import Image,ImageFilter
STRONG=re.compile(r"seedance|banana|nane|nano|ltx|flux|pulid|gpt|kling|veo\d|minimax|hailuo|sora|runway|kontext|midjourney|qwen|sdxl|hunyuan|tencent|llama|google|heygen|\bluma\b|topaz|openai|openal|videodb|^free$|open-source|^models?\.*$|^model\b|shotcraft|ink press",re.I)
R='/home/user/remix-new-editor/video/project/public/studio/'
n=0
for jf in sorted(glob.glob('/tmp/claude-0/gm/v2_*.json')):
    sid=jf.split('v2_')[1][:-5]; d=json.load(open(jf))
    for fn,hits in d.items():
        hs=[h for h in hits if STRONG.search(h[0])]
        if not hs: continue
        im=Image.open(R+sid+'/'+fn).convert('RGB'); a=np.array(im)
        for w,x,y,ww,hh in hs:
            x0,y0,x1,y1=max(4,x-8),max(0,y-6),min(a.shape[1]-5,x+ww+8),min(a.shape[0],y+hh+6)
            ring=np.concatenate([a[y0:y1,x0-3].reshape(-1,3),a[y0:y1,x1+3].reshape(-1,3)]).astype(float)
            if ring.std(axis=0).mean()<24:
                for yy in range(y0,y1):
                    l=a[yy,x0-1].astype(float); r=a[yy,x1+1].astype(float); t=np.linspace(0,1,x1-x0+1)[:,None]; a[yy,x0:x1+1]=(l*(1-t)+r*t).astype(np.uint8)
            else:
                reg=Image.fromarray(a[y0:y1,x0:x1+1]).filter(ImageFilter.GaussianBlur(6)); a[y0:y1,x0:x1+1]=(np.array(reg)*0.3).astype(np.uint8)
            n+=1
        Image.fromarray(a).save(R+sid+'/'+fn)
print('masked words',n)
