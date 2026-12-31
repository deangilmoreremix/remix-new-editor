# rebuild only the audio: music and effects drop out under the muddy lines, peaks limited, video copied
import json,subprocess,re,os,numpy as np,soundfile as sf
B=open('final.py').read()
exec(B.split('MAIN=[')[0])
MAIN=eval(re.search(r'^MAIN=(.*)$',B,re.M)[1])
body=B[B.index('def build(parts,name):'):B.index("    sf.write(name+'.wav'")]
body=body.replace("y=v+m+fx;","for a,b in DUCK.get(d.split('smartvid-vsl-')[-1],[]):\n            r=np.ones(N); i,j=int((a-.15)*SR),int((b+.1)*SR); r[i:j]=0.08; r=np.convolve(r,np.ones(2400)/2400,'same'); m*=r; fx*=r\n        y=v+m+fx;")
exec(body.replace('def build(parts,name):','def mixdown(parts):')+"    return np.concatenate(mix)\n")
DUCK={'bundle/b1-hook':[(8.68,9.45)],'oto2/full/sec03':[(15.37,21.5)],'oto3/full/sec04':[(71.35,75.5)]}
keys={'b1-hook':'bundle/b1-hook'}
DUCK={'b1-hook':DUCK['bundle/b1-hook'],'oto2/full/sec03':DUCK['oto2/full/sec03'],'oto3/full/sec04':DUCK['oto3/full/sec04']}
for name in ['smartvid-bundle-webinar','smartvid-bundle-webinar-monthly']:
    parts=[]
    for l in open(name+'.txt'):
        p=l.split("'")[1]; m=re.match(r's(\d)-(\d)\.mp4',p)
        if m:
            proj,keep=MAIN[int(m[1])-1]; d=f'{R}/smartvid-vsl-{proj}/full/sec{keep[int(m[2])-1]:02d}'
        else: d=p[:-4]
        parts.append((p,d))
    sf.write(name+'.wav',mixdown(parts),SR)
    for f in [f'renders/{name}.mp4',f'renders/{name}-720p.mp4']:
        subprocess.run(['ffmpeg','-v','error','-y','-i',f,'-i',name+'.wav','-map','0:v','-map','1:a','-c:v','copy','-af','loudnorm=I=-15:TP=-3.5:LRA=11,aresample=192000,alimiter=limit=0.66:level=false,aresample=48000','-c:a','aac','-b:a','128k','-movflags','+faststart',f+'.new.mp4'],check=True)
        os.replace(f+'.new.mp4',f); print('done',f,flush=True)
