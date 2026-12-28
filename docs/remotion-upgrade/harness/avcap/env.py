import sys, math
from analyze import pcm
def tone_amp(x, sr, f, t0, t1):
    a,b=int(t0*sr),int(t1*sr); seg=x[a:b]; n=len(seg)
    if n==0: return 0
    c=sum(v*math.cos(2*math.pi*f*(a+i)/sr) for i,v in enumerate(seg)); s=sum(v*math.sin(2*math.pi*f*(a+i)/sr) for i,v in enumerate(seg))
    return 2*math.hypot(c,s)/n
if __name__=='__main__':
    p=sys.argv[1]; freqs=[float(f) for f in sys.argv[2].split(',')]; step=float(sys.argv[3]) if len(sys.argv)>3 else 0.5
    x,sr=pcm(p)
    print(p.split('/')[-1], 'dur', round(len(x)/sr,3), 'freqs', freqs)
    t=0
    while t<len(x)/sr-1e-6:
        print(f'{t:5.2f}', ' '.join(f'{tone_amp(x,sr,f,t,t+step):.3f}' for f in freqs))
        t+=step
