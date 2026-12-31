import json,subprocess,re,numpy as np,soundfile as sf
from PIL import Image,ImageDraw,ImageFont
exec(open('/home/user/remix-new-editor/docs/vsl/downsell-pipeline/final.py').read().split("KEEP={")[0].split("R='")[0])
src=open('/home/user/remix-new-editor/docs/vsl/downsell-pipeline/final.py').read()
exec(src[src.index("R='"):src.index('for key in (sys.argv')])
MAIN=[('front-end',[1,2,3,4,5,6,7]),('oto1',[1,2,3,4,5,6]),('oto2',[1,2,3,4,5,6]),('oto3',[1,2,3,4]),('oto4',[1,2,3,4,5,6])]
body=[('b1-hook.mp4','b1-hook'),('b1-agenda.mp4','b1-agenda')]
for pi,(proj,keep) in enumerate(MAIN,1):
    base=f'{R}/smartvid-vsl-{proj}/full'
    titles=eval(re.search(r'TITLES=(\{.*\})',open(base+'/plan.py').read())[1])
    body.append((f'b1-p{pi}.mp4',f'b1-p{pi}'))
    for num,n in enumerate(keep,1):
        s=f'{base}/sec{n:02d}'
        im=Image.new('RGB',(1920,1080),(10,10,14)); g=ImageDraw.Draw(im)
        g.text((960,440),f'PART {pi}  ·  {num}',font=ImageFont.truetype(FONT,54),fill=(217,255,63),anchor='mm')
        g.text((960,560),titles[n],font=ImageFont.truetype(FONT,100),fill=(255,255,255),anchor='mm')
        im.save(f't{pi}-{num}.png'); out=f's{pi}-{num}.mp4'
        subprocess.run(['ffmpeg','-v','error','-y','-i',s+'.mp4','-i',f't{pi}-{num}.png','-filter_complex',"[0:v][1:v]overlay=enable='lt(t,1.45)',format=yuv420p",'-an','-r','30','-c:v','libx264','-preset','veryfast','-crf','18',out],check=True)
        body.append((out,s))
body.append(('b1-one.mp4','b1-one'))
def build(parts,name):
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
        y=v+m+fx; mix.append((y/max(1,np.abs(y).max()/0.97)).astype(np.float32))
    sf.write(name+'.wav',np.concatenate(mix),SR); del mix
    open(name+'.txt','w').write(''.join(f"file '{p}'\n" for p,_ in parts))
    out=f'renders/{name}.mp4'
    subprocess.run(f'ffmpeg -v error -y -f concat -safe 0 -i {name}.txt -i {name}.wav -map 0:v -map 1:a -c:v libx264 -preset fast -crf 23 -maxrate 2500k -bufsize 5000k -pix_fmt yuv420p -r 30 -af loudnorm=I=-15:TP=-2.5:LRA=11 -ar 48000 -c:a aac -b:a 128k -movflags +faststart {out}',shell=True,check=True)
    subprocess.run(['ffmpeg','-v','error','-y','-i',out,'-vf','scale=1280:720','-c:v','libx264','-crf','28','-preset','fast','-c:a','copy','-movflags','+faststart',out.replace('.mp4','-720p.mp4')],check=True)
    print('FINAL',name,round(t0,1),flush=True)
build(body+[(f'b1-{x}.mp4',f'b1-{x}') for x in ['offer','qa','close']],'smartvid-bundle-webinar')
build(body+[('b1-qa.mp4','b1-qa'),('b1-monthly.mp4','b1-monthly')],'smartvid-bundle-webinar-monthly')
