#!/usr/bin/env python3 -I
"""Hand-placed texture-pixel rects (2880x1800) for claim text that OCR could not find. Row-wise gradient fill from the neighbouring pixels."""
import numpy as np
from PIL import Image
R='/home/user/remix-new-editor/video/project/public/studio/'
M={
'texttoimage/overview':[(520,372,1180,34),(528,404,258,64),(1060,978,170,44),(290,1236,2290,564)],
'texttoimage/why-choose-our-text-to-image-cards':[(520,372,1180,34),(528,404,258,64),(290,1236,2290,564)],
'texttoimage/example-prompts':[(290,100,2290,290),(560,950,130,56)],
'texttoimage/overview#nano':[(1360,1680,100,32)],
}
for k,rs in M.items():
    f=k.split('#')[0]; im=Image.open(R+f+'.png').convert('RGB'); a=np.array(im)
    for x,y,w,h in rs:
        x0,y0,x1,y1=max(4,x),max(0,y),min(a.shape[1]-5,x+w),min(a.shape[0],y+h)
        for yy in range(y0,y1):
            l=a[yy,x0-3].astype(float); r=a[yy,x1+3].astype(float); t=np.linspace(0,1,x1-x0)[:,None]; a[yy,x0:x1]=(l*(1-t)+r*t).astype(np.uint8)
    Image.fromarray(a).save(R+f+'.png'); print(f)
