import sys, numpy as np
from PIL import Image
a=np.asarray(Image.open(sys.argv[1]).convert("L")).astype(float); b=np.asarray(Image.open(sys.argv[2]).convert("L")).astype(float)
x0,y0,x1,y1=map(int,sys.argv[3:7]); step=float(sys.argv[7]) if len(sys.argv)>7 else 0.1; R=float(sys.argv[8]) if len(sys.argv)>8 else 1.5
def sh(B,dy,dx):
    iy=int(np.floor(dy)); fy=dy-iy; ix=int(np.floor(dx)); fx=dx-ix
    Rr=np.roll(np.roll(B,iy,0),ix,1); Ry=np.roll(Rr,1,0); Rx=np.roll(Rr,1,1); Rxy=np.roll(Ry,1,1)
    return Rr*(1-fy)*(1-fx)+Ry*fy*(1-fx)+Rx*(1-fy)*fx+Rxy*fy*fx
A=a[y0:y1,x0:x1]; B=b[y0:y1,x0:x1]; best=None
for dy in np.arange(-R,R+.01,step):
    for dx in np.arange(-R,R+.01,step):
        e=np.abs(A-sh(B,dy,dx))[8:-8,8:-8].mean()
        if best is None or e<best[0]: best=(e,dy,dx)
print("err0 %.3f best %.3f dy %.2f dx %.2f"%(np.abs(A-B)[8:-8,8:-8].mean(),*best))
