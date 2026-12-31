import sys,numpy as np
from PIL import Image
import os
R='/tmp/claude-0/s/590833020237/scratchpad/v2parity/out/'+os.environ.get('UIDIR','ui2')+'/'
def tri(key,out,maxw=1500,crop=None):
    a=Image.open(R+'upstream/png/'+key+'.png').convert('RGB'); b=Image.open(R+'patched/png/'+key+'.png').convert('RGB')
    w,h=min(a.width,b.width),min(a.height,b.height)
    A=np.asarray(a)[:h,:w].astype(int);B=np.asarray(b)[:h,:w].astype(int)
    m=np.abs(A-B).max(axis=2)>12
    d=(np.asarray(b)[:h,:w]*0.35).astype(np.uint8); d[m]=[255,0,0]
    ims=[Image.fromarray(np.asarray(a)[:h,:w]),Image.fromarray(np.asarray(b)[:h,:w]),Image.fromarray(d)]
    if crop: ims=[i.crop(crop) for i in ims]
    W=sum(i.width for i in ims)+8; H=max(i.height for i in ims)
    im=Image.new('RGB',(W,H),'white'); x=0
    for i in ims: im.paste(i,(x,0)); x+=i.width+4
    if im.width>maxw: im=im.resize((maxw,int(im.height*maxw/im.width)))
    im.save(out)
if __name__=='__main__':
    key=sys.argv[1]; out=sys.argv[2]; crop=tuple(map(int,sys.argv[3].split(','))) if len(sys.argv)>3 else None
    tri(key,out,crop=crop)
