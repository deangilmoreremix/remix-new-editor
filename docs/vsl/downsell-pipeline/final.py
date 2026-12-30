import json,subprocess,sys,re,numpy as np,soundfile as sf
from PIL import Image,ImageDraw,ImageFont
R='/home/user/remix-new-editor/projects'
SR=48000
M='/home/user/deangilmoreremix/openhiggsbolt/video/personalized-gallery/public/music/'
def read(p): return np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',p,'-f','f32le','-ac','1','-ar',str(SR),'-']),dtype=np.float32).astype(float)
def dur(p): return float(subprocess.check_output(['ffprobe','-v','error','-select_streams','v','-show_entries','stream=duration','-of','csv=p=0',p]).decode().strip().strip(','))
beds={t:read(M+t+'.mp3') for t in ['cyberpunk-moonlight-sonata','etirwer','coffee-house-bump','a-small-fire-will-do-calming-loop']}
KEEP={'d1':(1,[2,3,4,5,6]),'d2':(2,[2,3,4,5,6]),'d3':(3,[2,3,4,5]),'d4':(4,[2,3,4,5,6])}
FONT=subprocess.check_output(['fc-match','-f','%{file}','Inter:weight=black']).decode()
rng=np.random.default_rng(2)
def whoosh():
    n=int(.35*SR); x=rng.standard_normal(n); x=np.convolve(x,np.ones(24)/24,'same'); return x*np.sin(np.linspace(0,np.pi,n))**3*2.5
def hit():
    t=np.arange(int(.5*SR))/SR; return np.sin(2*np.pi*(90*t-60*t*t))*np.exp(-t*9)+rng.standard_normal(len(t))*np.exp(-t*60)*.3
for key in (sys.argv[1:] or KEEP):
    main,keep=KEEP[key]
    titles=eval(re.search(r'TITLES=(\{.*\})',open(f'{R}/smartvid-vsl-oto{main}/full/plan.py').read())[1])
    parts=[(f'{key}-open.mp4',f'{key}-open')]
    for num,n in enumerate(keep,1):
        src=f'{R}/smartvid-vsl-oto{main}/full/sec{n:02d}'
        # renumber the section title card
        im=Image.new('RGB',(1920,1080),(10,10,14)); g=ImageDraw.Draw(im)
        g.text((960,440),f'{num:02d}',font=ImageFont.truetype(FONT,54),fill=(217,255,63),anchor='mm')
        g.text((960,560),titles[n],font=ImageFont.truetype(FONT,110),fill=(255,255,255),anchor='mm',stroke_width=2,stroke_fill=(255,255,255))
        im.save(f'{key}-t{num}.png')
        out=f'{key}-s{num}.mp4'
        subprocess.run(['ffmpeg','-v','error','-y','-i',src+'.mp4','-i',f'{key}-t{num}.png','-filter_complex',"[0:v][1:v]overlay=enable='lt(t,1.45)',format=yuv420p",'-an','-r','30','-c:v','libx264','-preset','veryfast','-crf','18',out],check=True)
        parts.append((out,src))
    parts+=[(f'{key}-{x}.mp4',f'{key}-{x}') for x in ['offer','qa','close']]
    mix=[]; t0=0
    for k,(p,d) in enumerate(parts):
        T=json.load(open(d+'/t.json')); Dd=dur(p); N=int(round(Dd*SR)); t0+=Dd
        v=read(d+'/vo.wav'); v=np.pad(v[:N],(0,max(0,N-len(v)))); v*=0.8/np.abs(v).max()
        b=beds[list(beds)[k%4]]; loop=b.copy()
        while len(loop)<N:
            r=np.linspace(0,1,SR); loop=np.concatenate([loop[:-SR],loop[-SR:]*(1-r)+b[:SR]*r,b[SR:]])
        m=loop[:N].copy(); m*=0.1/max(np.sqrt(np.mean(m**2)),1e-6)
        c=np.cumsum((np.abs(v)>.02).astype(float)); pad=np.pad(c,(4800,4800),'edge'); env=(pad[9600:]-pad[:-9600])/9600; m*=1.6-1.0*np.clip(env*2,0,1)
        m[:SR//2]*=np.linspace(0,1,SR//2); m[-SR//2:]*=np.linspace(1,0,SR//2)
        fx=np.zeros(N)
        def put(a,x,g):
            i=max(int(a*SR),0); x=x[:N-i]; fx[i:i+len(x)]+=x*g
        put(0,hit(),.3)
        for h in T['heads']: put(h-.15,whoosh(),.1)
        y=v+m+fx; mix.append(y/max(1,np.abs(y).max()/0.97))
    sf.write(f'{key}-mix.wav',np.concatenate(mix),SR)
    open(f'{key}-list.txt','w').write(''.join(f"file '{p}'\n" for p,_ in parts))
    out=f'renders/smartvid-oto{main}-downsell-vsl.mp4'
    subprocess.run(f'ffmpeg -v error -y -f concat -safe 0 -i {key}-list.txt -i {key}-mix.wav -map 0:v -map 1:a -c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -r 30 -af loudnorm=I=-15:TP=-1.5:LRA=11 -ar 48000 -c:a aac -b:a 160k -movflags +faststart {out}',shell=True,check=True)
    subprocess.run(['ffmpeg','-v','error','-y','-i',out,'-vf','scale=1280:720','-c:v','libx264','-crf','27','-preset','medium','-c:a','aac','-b:a','128k','-movflags','+faststart',out.replace('.mp4','-720p.mp4')],check=True)
    print('FINAL',key,round(t0,1),flush=True)
