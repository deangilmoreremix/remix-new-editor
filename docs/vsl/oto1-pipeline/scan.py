# find, per tour, the moments where a highlighted panel can be zoomed into and read
import subprocess,numpy as np,json
S='/tmp/claude-0/s/884952915608/scratchpad/t1/'
SKIP={'zack-d-studio':[(0,999)],'product-shot-studio':[(87,101)],'brand-studio':[(12,28),(72,92)]}
out={}
for n in 'image-studio video-studio cinema-studio product-shot-studio photo-studio character-studio ai-influencer avatar-studio lip-sync-studio audio-studio animate-studio ai-vfx-studio effects-studio edit-studio upscale-suite video-tools brand-studio storyboard-studio cinema-templates zack-d-studio'.split():
    raw=subprocess.check_output(['ffmpeg','-v','error','-i',S+n+'.mp4','-vf','fps=1','-pix_fmt','rgb24','-f','rawvideo','-'])
    F=np.frombuffer(raw,np.uint8).reshape(-1,900,1440,3); good=[]
    for t,f in enumerate(F[:-3]):
        if any(a<=t<b for a,b in SKIP.get(n,[])): continue
        r,g,b=(f[...,i].astype(int) for i in range(3))
        m=(g>150)&(r>110)&(b<110)&(g-b>80); m[:,:70]=False; m[:90]=False; m[740:]=False
        rows=np.where(m.sum(1)>150)[0]
        if len(rows)<2: continue
        cols=np.where(m[rows[0]:rows[-1]+1].sum(0)>0)[0]
        x0,x1,y0,y1=cols[0],cols[-1],rows[0],rows[-1]
        if x1-x0<330 or y1-y0<50: continue
        # next second must look the same, so the zoom doesn't drift off the panel
        if np.abs(F[t+1].astype(int)-f).mean()>6: continue
        good.append((t,int(x0),int(y0),int(x1),int(y1)))
    pick=[]; 
    for g_ in good:
        if not pick or g_[0]-pick[-1][0]>=5: pick.append(g_)
    out[n]=pick; print(n,len(pick),[p[0] for p in pick],flush=True)
json.dump(out,open('scan.json','w'))
