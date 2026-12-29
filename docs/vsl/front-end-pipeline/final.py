import json,glob,subprocess,numpy as np,soundfile as sf
SR=48000
M='/home/user/deangilmoreremix/openhiggsbolt/video/personalized-gallery/public/music/'
def read(p,ch=1):
    return np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',p,'-f','f32le','-ac','1','-ar',str(SR),'-']),dtype=np.float32).astype(float)
def dur(p): return float(subprocess.check_output(['ffprobe','-v','error','-select_streams','v','-show_entries','stream=duration','-of','csv=p=0',p]).decode().strip().strip(','))
parts=['../renders/raw4.mp4']+sorted(glob.glob('sec*.mp4'))
mix=[read('../hf4/media/mix.wav')]
n=int(dur(parts[0])*SR); mix[0]=np.pad(mix[0][:n],(0,max(0,n-len(mix[0]))))
tracks=['cyberpunk-moonlight-sonata','etirwer','coffee-house-bump','a-small-fire-will-do-calming-loop']
beds={t:read(M+t+'.mp3') for t in tracks}
rng=np.random.default_rng(2)
def whoosh():
    n=int(.35*SR); x=rng.standard_normal(n); x=np.convolve(x,np.ones(24)/24,'same'); return x*np.sin(np.linspace(0,np.pi,n))**3*2.5
def hit():
    t=np.arange(int(.5*SR))/SR; return np.sin(2*np.pi*(90*t-60*t*t))*np.exp(-t*9)+rng.standard_normal(len(t))*np.exp(-t*60)*.3
starts=[0]; t0=dur(parts[0])
for k,p in enumerate(parts[1:]):
    d=p[:-4]; T=json.load(open(d+'/t.json')); D=dur(p); N=int(round(D*SR)); starts.append(t0); t0+=D
    v=read(d+'/vo.wav'); v=np.pad(v[:N],(0,max(0,N-len(v)))); v*=0.8/np.abs(v).max()
    b=beds[tracks[k%4]]; xf=SR; loop=b.copy()
    while len(loop)<N:
        r=np.linspace(0,1,xf); loop=np.concatenate([loop[:-xf],loop[-xf:]*(1-r)+b[:xf]*r,b[xf:]])
    m=loop[:N].copy(); m*=0.1/max(np.sqrt(np.mean(m**2)),1e-6)
    env=(lambda c:(np.pad(c,(4800,4800),'edge')[9600:]-np.pad(c,(4800,4800),'edge')[:-9600])/9600)(np.cumsum((np.abs(v)>.02).astype(float))); m*=1.6-1.0*np.clip(env*2,0,1)
    m[:SR//2]*=np.linspace(0,1,SR//2); m[-SR//2:]*=np.linspace(1,0,SR//2)
    fx=np.zeros(N)
    def put(a,x,g):
        i=max(int(a*SR),0); x=x[:N-i]; fx[i:i+len(x)]+=x*g
    put(0,hit(),.3)
    for h in T['heads']: put(h-.15,whoosh(),.1)
    y=v+m+fx; mix.append(y/max(1,np.abs(y).max()/0.97))
sf.write('mix.wav',np.concatenate(mix),SR)
open('list.txt','w').write(''.join(f"file '{p}'\n" for p in parts))
subprocess.run('ffmpeg -v error -y -f concat -safe 0 -i list.txt -i mix.wav -map 0:v -map 1:a -c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -r 30 -af loudnorm=I=-15:TP=-1.5:LRA=11 -ar 48000 -c:a aac -b:a 160k -movflags +faststart ../renders/smartvid-front-end-vsl.mp4',shell=True,check=True)
print([round(s,1) for s in starts],round(t0,1))
