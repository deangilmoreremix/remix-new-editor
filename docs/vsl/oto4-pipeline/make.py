import re,json,glob,os,subprocess,sys,numpy as np,soundfile as sf
from plan import *
R='/home/user/remix-new-editor'; S='/tmp/claude-0/s/884952915608/scratchpad'; K=S+'/kk/'
from kokoro_onnx import Kokoro
k=Kokoro(K+'kokoro-v1.0.onnx',K+'voices-v1.0.bin'); SR=24000
md=open(R+'/docs/vsl/v5-oto4-script.md').read()
secs={}
for block in re.split(r'\n## ',md):
    m=re.match(r'(\d+)\. ',block)
    if not m or int(m[1])==0: continue
    paras=[]
    for chunk in re.split(r'\n\n',block.split('\n',1)[1]):
        c=chunk.strip()
        if not c or c.startswith(('Screen:','Cards:','##','|')): continue
        paras.append(' '.join(c.replace('VO: ','').split()))
    secs[int(m[1])]=paras
for n,p in secs.items():
    for i in range(len(p)): assert (n,i) in PLAN,(n,i,p[i][:40])
# feature names from the audit
aud=open(R+'/docs/superpowers/specs/2026-12-28-smartvid-vsl-feature-audit.md').read().split('## OTO 4')[1]
feats={}
for b in aud.split('\n### ')[1:]:
    name=b.split(' (')[0]; out=[]
    for l in b.split('\n'):
        if not l.startswith('- [ ] ') or '[reword]' in l: continue
        t=l[6:]
        if re.search(r'(?i)\bkeys?\b|provider|credit|muapi|openai|free|unlimited|\bpaid\b|\bcost|\bAPI\b|sign.?in|billing',t): continue
        if re.search(r'(?i)token|cookie|ElevenLabs|MiniMax|GPT',t): continue
        t=re.split(r':| - |\. |, | \(',t)[0].strip()
        out.append(t)
    feats[name]=out
looks=sorted(glob.glob(R+'/public/landing/caption-looks/*.mp4'))
designs=sorted(glob.glob(R+'/public/landing/design-clips/*.mp4'))
def path(kind,name):
    if kind=='P': return f'{R}/public/landing/personalized/{name}.mp4'
    if kind=='A':
        name={'channel':'faceless-niche-intro'}.get(name,name); return glob.glob(f'{R}/public/academy/*/videos/{name}.mp4')[0]
    if kind=='T': return f'{S}/tours/{"smart-video-academy" if name=="academy" else name}.mp4'
    if kind=='C': return looks[int(name)%len(looks)]
    if kind=='D': return designs[int(name)-1]
def dims(p):
    return tuple(map(int,subprocess.check_output(['ffprobe','-v','error','-select_streams','v','-show_entries','stream=width,height','-of','csv=p=0',p]).decode().strip().strip(',').split(',')[:2]))
MU='/tmp/claude-0/s/884952915608/scratchpad/mu.zwpZ'
MV=json.load(open(MU+'/V.json')); MI=json.load(open(MU+'/I.json'))
def fetch(kind,n):
    u=(MV if kind=='M' else MI)[n]['url']; p=f'mu/{kind}{n}.'+u.split('?')[0].rsplit('.',1)[-1]
    if not os.path.exists(p):
        os.makedirs('mu',exist_ok=True); subprocess.run(['curl','-sfL','--retry','3','-o',p,u],check=True)
    return p
TN={}
def cut(spec,dur,out):
    kind,rest=spec.split(':'); name,_,st=rest.partition('@'); st=float(st or 0)
    if kind in 'MI':
        p=fetch(kind,int(name)); w,h=dims(p); side=w/h<1.5
        if side:
            f="[0:v]split[a][b];[a]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,boxblur=34,eq=brightness=-0.32[bg];[b]scale=760:1040:force_original_aspect_ratio=decrease:flags=lanczos[fg];[bg][fg]overlay=W-w-100:(H-h)/2"
        else:
            f="[0:v]scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos,crop=1920:1080"
        pre=['-loop','1','-framerate','30'] if kind=='I' else ['-ss',str(st or 0.4)]
        subprocess.run(['ffmpeg','-v','error','-y',*pre,'-i',p,'-filter_complex',f+',fps=30,format=yuv420p,tpad=stop_mode=clone:stop_duration=6','-an','-t',str(dur),'-c:v','libx264','-preset','veryfast','-crf','18','-g','15',out],check=True)
        return side
    def enc(p,st,f,loop=False):
        pre=['-loop','1','-framerate','30'] if loop else ['-ss',str(st)]
        subprocess.run(['ffmpeg','-v','error','-y',*pre,'-i',p,'-filter_complex',f+',fps=30,format=yuv420p,tpad=stop_mode=clone:stop_duration=6','-an','-t',str(dur),'-c:v','libx264','-preset','veryfast','-crf','18','-g','15',out],check=True)
    fit='scale=1920:1080:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,unsharp=5:5:0.6,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x07070a'
    if kind=='T':
        i=TN.get(name,0); TN[name]=i+1; t,x,y,w,h=CROPS[name][i%len(CROPS[name])]
        enc(f'{S}/t3/{name}.mp4',t,f'[0:v]crop={w}:{h}:{x}:{y},'+fit); return False
    if kind=='R': enc(f'{R}/public/guide-reels/{name}.mp4',st,'[0:v]'+fit); return False
    if kind=='W':
        x,y,w,h=STILL[name]; src='stills/'+name.replace('/','_')+'.png'
        if not os.path.exists(src): src=f'{R}/public/guides/{name}.webp'
        enc(src,0,f'[0:v]crop={w}:{h}:{x}:{y},eq=gamma=1.35,'+fit,loop=True); return False
    if kind=='L':
        crop='crop=iw:ih*0.74:0:0,' if name=='p-engine-automate' else ''
        enc(f'{R}/public/landing-videos/{name}.mp4',st,'[0:v]'+crop+fit); return False
    if kind=='E':
        c='crop=iw:ih*0.86:0:0,'
        enc(f'{R}/public/timeline-demo/{name}.mp4',st,'[0:v]'+c+fit); return False
    p=path(kind,name); w,h=dims(p)
    if h>w:
        f="[0:v]split[a][b];[a]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,boxblur=34,eq=brightness=-0.3[bg];[b]scale=-2:1080[fg];[bg][fg]overlay=W-w-140:0"
    else:
        f="[0:v]scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos,crop=1920:1080"
    subprocess.run(['ffmpeg','-v','error','-y','-ss',str(st),'-i',p,'-filter_complex',f+',fps=30,format=yuv420p,tpad=stop_mode=clone:stop_duration=6','-an','-t',str(dur),'-c:v','libx264','-preset','veryfast','-crf','18','-g','15',out],check=True)
    return h>w and kind!='T'
def say(text):
    s,_=k.create(text.replace('SmartAgentSDR','Smart Agent S D R').replace('SmartWarmupAI','Smart Warmup A I').replace('SmartSales AI','Smart Sales A I').replace('SmartVideo','Smart Video'),voice='am_michael',speed=1.08,lang='en-us')
    i=np.where(np.abs(s)>.01)[0]; return s[max(i[0]-500,0):i[-1]+2000]
only=[int(x) for x in sys.argv[1:]]
for n in sorted(secs):
    if only and n not in only: continue
    d=f'sec{n:02d}'; os.makedirs(d+'/media',exist_ok=True); subprocess.run(['cp','media/gsap.min.js',d+'/media/'],check=True)
    t=1.5; audio=[]; shots=[]; heads=[]; caps=[]; walls=[]
    for i,para in enumerate(secs[n]):
        start=t
        for sent in re.findall(r'[^.?!]+[.?!]+"?|[^.?!]+$',para):
            sent=sent.strip()
            if not re.search(r'\w',sent): continue
            s=say(sent); L=len(s)/SR; audio.append((t,s))
            w=sent.split(); ch=[' '.join(w[j:j+6]) for j in range(0,len(w),6)]
            if len(ch)>1 and len(ch[-1].split())<3: last=ch.pop(); ch[-1]+=' '+last
            tot=sum(map(len,ch)); c0=t
            for c in ch: e=c0+L*len(c)/tot; caps.append([c0,e,c]); c0=e
            t+=L+0.22
        t+=0.55
        sp,hd=PLAN[(n,i)]; a=start if i else 0; dur=t-a
        cnt=max(1,round(dur/3.4)); step=dur/cnt; used={}
        for j in range(cnt):
            spec=sp[j%len(sp)]; kind,rest=spec.split(':'); name,_,st=rest.partition('@')
            rep=used.get(spec,0); used[spec]=rep+1
            if rep and kind in 'PE': spec=f'{kind}:{name}@{float(st or 0)+rep*step}'
            if rep and kind=='M': spec=f'M:{name}@{0.4+(rep%2)*1.8}'
            shots.append([a+j*step,a+(j+1)*step,spec])
        for j,h in enumerate(hd):
            x=a+j*dur/len(hd); heads.append([x+0.1,x+min(dur/len(hd),3.2),h])
    if n in WALLS:
        for name in WALLS[n]:
            f=feats[name]
            pages=max(1,-(-len(f)//16)); size=-(-len(f)//pages)
            for p in range(0,len(f),size):
                walls.append([t,t+3.4,name,f[p:p+size],len(f)]); t+=3.4
    D=round(t+0.2,2)
    els=[]; tl=[]; cnt=0
    def clip(html,a,b,cls,style='',fx=None,track=None):
        global cnt; cnt+=1
        els.append(f'<div id="d{cnt}" class="clip {cls}" data-start="{a:.3f}" data-duration="{b-a:.3f}" data-track-index="{100+cnt}" style="{style}">{html}</div>')
        if fx=='pop': tl.append(f'tl.fromTo("#d{cnt}",{{scale:1.5,opacity:0}},{{scale:1,opacity:1,duration:0.2,ease:"back.out(2)"}},{a:.3f});')
        if fx=='flash': tl.append(f'tl.fromTo("#d{cnt}",{{opacity:0.7}},{{opacity:0,duration:{b-a:.3f}}},{a:.3f});')
        if fx=='up': tl.append(f'tl.fromTo("#d{cnt} li",{{x:60,opacity:0}},{{x:0,opacity:1,duration:0.25,stagger:0.07}},{a:.3f});')
    allshots=shots[:]
    if walls:
        for j,w in enumerate(walls): allshots.append([w[0],w[1],shots[(j*3)%len(shots)][2]])
    portrait=[]
    for j,(a,b,spec) in enumerate(allshots):
        a=round(a*30)/30; b=round(b*30)/30
        tall=cut(spec,round(b-a+0.05,3),f'{d}/media/{j}.mp4')
        els.append(f'<div id="w{j}" style="position:absolute;left:0;top:0;width:1920px;height:1080px;overflow:hidden;visibility:hidden"><video id="v{j}" class="clip" src="media/{j}.mp4" muted playsinline data-start="{a:.3f}" data-duration="{b-a:.3f}" data-track-index="{j}" style="width:100%;height:100%;object-fit:cover"></video></div>')
        z=(1.0,1.07) if j%2 else (1.08,1.0)
        if spec[0] in 'TRWLE': z=(1.0,1.06)
        tl.append(f'tl.set("#w{j}",{{visibility:"visible"}},{a:.3f});tl.set("#w{j}",{{visibility:"hidden"}},{b:.3f});tl.fromTo("#v{j}",{{scale:{z[0]}}},{{scale:{z[1]},duration:{b-a:.3f},ease:"none"}},{a:.3f});')
        if j: clip('',a,a+0.12,'flash',fx='flash')
        portrait.append((a,b,tall))
        if spec[0] in 'PA' and j<len(shots): clip('Example' if spec[0]=='P' else 'Lesson example',a,b,'label')
    clip(f'<small>{n:02d}</small>{TITLES[n]}',0,1.45,'title',fx='pop')
    for a,b,h in heads:
        if a<1.45: a=1.45
        tall=any(x<=a<y and t_ for x,y,t_ in portrait); shot=next((s for x,y,s in allshots if x<=a<y),'P:')
        cls='head left' if tall else ('head top' if shot[0] in 'TRWLE' else 'head low' if shot[0] in 'PDMI' else 'head mid')
        clip(f'<span>{h}</span>',a,max(b,a+1),cls,fx='pop')
    for a,b,name,f,total in walls:
        clip(f'<h2>{name} </h2><ul>'+''.join(f'<li>{x}</li>' for x in f)+'</ul>',a,b,'wall',fx='up')
    for a,b,c in caps: clip(f'<span>{c}</span>',a,b,'cap')
    css='''html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#07070a;color:#fff;font-family:Inter,Arial,sans-serif}
#root{position:relative;width:1920px;height:1080px;overflow:hidden;background:#07070a}
.flash,.label,.title,.head,.wall,.cap{position:absolute;z-index:5}em{color:#d9ff3f;font-style:normal}
.flash{left:0;top:0;width:1920px;height:1080px;background:#fff;z-index:8}
.label{left:30px;bottom:150px;font-size:26px;background:rgba(0,0,0,.7);padding:6px 16px;border-radius:8px;color:#ddd}
.title{left:0;top:0;width:1920px;height:1080px;display:flex;flex-direction:column;justify-content:center;align-items:center;background:rgba(7,7,10,.86);font-size:118px;font-weight:900;z-index:7}.title small{font-size:54px;color:#d9ff3f}
.head{left:0;width:1920px;text-align:center;font-size:86px;font-weight:900;line-height:1.16}.head span{display:inline-block;background:rgba(7,7,10,.88);border-radius:18px;padding:14px 40px}
.head.top{top:22px;font-size:62px}.head.low{top:64px}.head.mid{top:330px;font-size:104px}.head.left{top:340px;width:1200px;left:40px;font-size:88px}
.wall{left:0;top:0;width:1920px;height:1080px;background:rgba(7,7,10,.93);z-index:6}.wall h2{margin:56px 0 30px;text-align:center;font-size:70px}
.wall ul{display:grid;grid-template-columns:1fr 1fr;gap:12px 30px;margin:0;padding:0 110px;list-style:none}.wall li{background:#17171f;border-left:8px solid #d9ff3f;border-radius:10px;padding:12px 22px;font-size:28px;line-height:1.25;font-weight:700}
.cap{left:0;bottom:36px;width:1920px;text-align:center;font-size:52px;font-weight:800;z-index:9}.cap span{background:rgba(0,0,0,.85);padding:8px 24px;border-radius:10px}'''
    open(d+'/index.html','w').write(f'''<!doctype html><html><head><meta charset="utf-8"><style>{css}</style><script src="media/gsap.min.js"></script></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="{D}" data-width="1920" data-height="1080">
{chr(10).join(els)}
</div><script>window.__timelines=window.__timelines||{{}};const tl=gsap.timeline({{paused:true}});
{chr(10).join(tl)}
window.__timelines["main"]=tl;</script></body></html>''')
    v=np.zeros(int(D*SR)+SR)
    for a,s in audio: i=int(a*SR); v[i:i+len(s)]+=s
    sf.write(d+'/vo.wav',v[:int(D*SR)],SR)
    json.dump({'dur':D,'cuts':[x[0] for x in allshots],'heads':[x[0] for x in heads]},open(d+'/t.json','w'))
    print(n,D,len(allshots),'shots',len(walls),'wall pages',flush=True)
