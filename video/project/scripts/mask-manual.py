#!/usr/bin/env python3 -I
"""Manual rects (1440x900 CSS px) on masked guide textures: gallery thumbnails whose baked artwork reads '... IS OPEN SOURCE' / MINIMAX."""
import numpy as np
from PIL import Image,ImageFilter
R='/home/user/remix-new-editor/video/project/public/studio/'
M={'video/text-to-video':[(94,522,262,192)],
   'video/result-actions':[(94,194,262,198),(358,568,262,194)],
   'video/extend-upscale-to-4k':[(94,482,190,200),(358,862,262,38)],
   'video/keyframes-start-end':[(94,884,262,16)],'video/overview':[(94,884,262,16)],'video/motion-and-style-panel':[(94,884,262,16)],'video/references':[(94,884,262,16)]}
for k,rs in M.items():
    im=Image.open(R+k+'.png').convert('RGB'); a=np.array(im)
    for x,y,w,h in rs:
        x,y,w,h=x*2,y*2,w*2,h*2; reg=Image.fromarray(a[y:y+h,x:x+w]).filter(ImageFilter.GaussianBlur(14)); a[y:y+h,x:x+w]=(np.array(reg)*0.22).astype(np.uint8)
    Image.fromarray(a).save(R+k+'.png'); print(k)
