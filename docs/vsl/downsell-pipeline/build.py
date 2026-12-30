import re,json,os,subprocess,sys,numpy as np,soundfile as sf
R='/home/user/remix-new-editor'; S='/tmp/claude-0/s/884952915608/scratchpad'; K=S+'/kk/'
HF='/root/.npm/_npx/702923228c2ce1e6/node_modules/.bin/hyperframes'
from kokoro_onnx import Kokoro
kk=Kokoro(K+'kokoro-v1.0.onnx',K+'voices-v1.0.bin'); SR=24000
MU=S+'/mu.zwpZ'; MV=json.load(open(MU+'/V.json')); MI=json.load(open(MU+'/I.json'))
def fetch(kind,n):
    u=(MV if kind=='M' else MI)[n]['url']; p=f'mu/{kind}{n}.'+u.split('?')[0].rsplit('.',1)[-1]
    if not os.path.exists(p): subprocess.run(['curl','-sfL','--retry','3','-o',p,u],check=True)
    return p
def dims(p): return tuple(map(int,subprocess.check_output(['ffprobe','-v','error','-select_streams','v','-show_entries','stream=width,height','-of','csv=p=0',p]).decode().strip().strip(',').split(',')[:2]))
def cut(spec,dur,out,st,dim):
    kind,n=spec.split(':'); p=fetch(kind,int(n)); w,h=dims(p)
    if w/h<1.5: f="[0:v]split[a][b];[a]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,boxblur=34,eq=brightness=-0.32[bg];[b]scale=760:1040:force_original_aspect_ratio=decrease:flags=lanczos[fg];[bg][fg]overlay=W-w-100:(H-h)/2"
    else: f="[0:v]scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos,crop=1920:1080"
    if dim: f+=",eq=brightness=-0.3:saturation=0.6"
    if kind=='M':
        L=float(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=duration','-of','csv=p=0',p]).decode().strip().strip(',').split(',')[0])
        st=st%max(L-min(dur,L*0.8),0.5)
    pre=['-loop','1','-framerate','30'] if kind=='I' else ['-ss',str(st)]
    subprocess.run(['ffmpeg','-v','error','-y',*pre,'-i',p,'-filter_complex',f+',fps=30,format=yuv420p,tpad=stop_mode=clone:stop_duration=6','-an','-t',str(dur),'-c:v','libx264','-preset','veryfast','-crf','18','-g','15',out],check=True)
def say(text,speed):
    s,_=kk.create(text.replace('SmartVideo','Smart Video'),voice='am_michael',speed=speed,lang='en-us')
    i=np.where(np.abs(s)>.01)[0]; return s[max(i[0]-500,0):i[-1]+2000]
def paras(block):
    return [' '.join(c.replace('VO: ','').split()) for c in block.split('\n',1)[1].split('\n\n') if c.strip() and not c.strip().startswith(('Screen:','Cards:'))]
big=lambda t,top=330,size=170:f'<div class="big" style="top:{top}px;font-size:{size}px">{t}</div>'
pill=lambda t:big(f'<span>{t}</span>',60,80)
def cards(low,mo,full=None):
    return f'<div class="pc" style="left:180px"><h3>One time</h3><b>{low}</b><p>Same studios<br>Smaller cloud allowances<br>Yours to keep using</p></div><div class="pc" style="left:1000px"><h3>Monthly</h3><b>{mo}</b><p>Charged every month<br>Access while subscribed<br>Ends if you cancel</p></div>'
D={
'd1':dict(script='d1-oto1-downsell-script.md',main=1,keep=[2,3,4,5,6],low='$57',mo='$9.97',full='$77',label='Create & Publish',
  clips=['M:40','M:24','M:38','M:9','M:30','M:25','I:98','M:19','M:35','M:11','M:12','M:36'],
  hook=[[big('<s>No?</s>')+big('Not at that <em>price?</em>',560,110)],[big('Same <em>21 studios.</em>',60,110),big('A lower <em>way in.</em>',60,110)],
        ['<div class="msg" style="top:300px">Can you do the photos too?</div><div class="msg" style="top:520px">And something for the weekend?</div>']]),
'd2':dict(script='d2-oto2-downsell-script.md',main=2,keep=[2,3,4,5,6],low='$147',mo='$29.97',full='$197',label='Marketing & Client Acquisition',
  clips=['M:22','M:10','M:23','M:27','M:34','M:26','M:39','M:29','M:32','M:19','M:35','M:37'],
  hook=[[big('Was it <em>the price?</em>')],[big('<s>$197</s>',300,260)+big("Let's try another one.",680,90)],[big('Made is<br><em>not sent.</em>')]]),
'd3':dict(script='d3-oto3-downsell-script.md',main=3,keep=[2,3,4,5],low='$67',mo='$14.97',full='$97',label='AI Agent Studio',
  clips=['M:39','M:40','M:12','M:36','M:29','M:9','I:104','M:19','M:32','M:11','M:35','M:26'],
  hook=[[big('Which one<br><em>tomorrow?</em>')],['<div class="door" style="left:150px">A sentence<br><em>Graphic</em></div><div class="door" style="left:730px">A web address<br><em>Film</em></div><div class="door" style="left:1310px">A recording<br><em>Clips</em></div>'],[big('There is a<br><em>lower price.</em>')]]),
'd4':dict(script='d4-oto4-downsell-script.md',main=4,keep=[2,3,4,5,6],low='$97',mo='$19.97',full='$127',label='Editing & Viral Studio',
  clips=['M:24','M:25','M:30','M:10','M:23','M:138','M:37','M:19','M:35','M:38','M:11','M:40'],
  hook=[['<div class="file">final_v3_REAL.mp4<i><u></u></i><small>60%</small></div>'],[big('Title. Start. <em>Music.</em>',60,110)],[big('A smaller <em>way in.</em>')]]),
}
CSS='''html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#07070a;color:#fff;font-family:Inter,Arial,sans-serif}
#root{position:relative;width:1920px;height:1080px;overflow:hidden;background:#07070a}
.o,.cap,.flash{position:absolute}em{color:#d9ff3f;font-style:normal}
.o{left:0;top:0;width:1920px;height:1080px;z-index:5}
.flash{left:0;top:0;width:1920px;height:1080px;background:#fff;z-index:8}
.big{position:absolute;left:0;width:1920px;text-align:center;font-weight:900;line-height:1.08;text-shadow:0 8px 40px #000,0 0 10px #000}
.big span{display:inline-block;background:rgba(7,7,10,.9);border-radius:18px;padding:10px 40px}
.big s{color:#9a9aa5;text-decoration-color:#ff4d3d;text-decoration-thickness:14px}
.msg{position:absolute;left:360px;width:1100px;background:#fff;color:#1c1c24;border-radius:30px;padding:40px 50px;font-size:60px;font-weight:800;box-shadow:0 20px 60px #000}
.door{position:absolute;top:230px;width:460px;height:560px;border:6px solid #d9ff3f;border-radius:30px;background:rgba(7,7,10,.92);display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;font-size:52px;font-weight:900;line-height:1.5}.door em{font-size:96px}
.file{position:absolute;left:360px;top:360px;width:1200px;background:#15151d;border:4px solid #3a3a48;border-radius:30px;padding:60px;font-size:72px;font-weight:900;box-sizing:border-box;box-shadow:0 30px 80px #000}
.file i{display:block;height:26px;background:#2e2e3e;border-radius:13px;margin-top:50px}.file u{display:block;width:60%;height:26px;background:#d9ff3f;border-radius:13px}.file small{font-size:44px;color:#aaa}
.pc{position:absolute;top:190px;width:740px;height:650px;background:rgba(10,10,14,.95);border:5px solid #d9ff3f;border-radius:34px;text-align:center}
.pc h3{font-size:58px;margin:50px 0 0}.pc b{display:block;font-size:150px;color:#d9ff3f;line-height:1.2}.pc p{font-size:46px;line-height:1.6;font-weight:700}
.cap{left:0;bottom:36px;width:1920px;text-align:center;font-size:52px;font-weight:800;z-index:9}.cap span{background:rgba(0,0,0,.85);padding:8px 24px;border-radius:10px}'''
def section(d,name,pp,overs,speed,dim,first):
    dd=f'{d}-{name}'
    if os.path.exists(dd+'.mp4') and os.path.exists(dd+'/t.json'): return max(1,round(json.load(open(dd+'/t.json'))['dur']/3.4))
    os.makedirs(dd+'/media',exist_ok=True); subprocess.run(['cp','media/gsap.min.js',dd+'/media/'],check=True)
    t=0.15 if name=='open' else 0.5; audio=[]; caps=[]; spans=[]
    for i,para in enumerate(pp):
        start=t if i else 0
        for sent in re.findall(r'[^.?!]+[.?!]+"?|[^.?!]+$',para):
            sent=sent.strip()
            if not re.search(r'\w',sent): continue
            s=say(sent,speed); L=len(s)/SR; audio.append((t,s))
            w=sent.split(); ch=[' '.join(w[j:j+6]) for j in range(0,len(w),6)]
            if len(ch)>1 and len(ch[-1].split())<3: last=ch.pop(); ch[-1]+=' '+last
            tot=sum(map(len,ch)); c0=t
            for c in ch: e=c0+L*len(c)/tot; caps.append((c0,e,c)); c0=e
            t+=L+0.22
        t+=0.4; spans.append((start,t))
    Dur=round(t+0.3,2); spans[-1]=(spans[-1][0],Dur)
    els=[]; tl=[]; n=[0]; heads=[]; shots=[]
    def clip(html,a,b,cls,pop=False):
        n[0]+=1
        els.append(f'<div id="d{n[0]}" class="clip {cls}" data-start="{a:.3f}" data-duration="{b-a:.3f}" data-track-index="{100+n[0]}">{html}</div>')
        if pop: tl.append(f'tl.fromTo("#d{n[0]}",{{scale:1.18,opacity:0}},{{scale:1,opacity:1,duration:0.22,ease:"back.out(1.8)"}},{a:.3f});')
    cnt=max(1,round(Dur/3.4)); step=Dur/cnt
    for j in range(cnt):
        a=round(j*step*30)/30; b=round((j+1)*step*30)/30; spec=d_['clips'][(first+j)%len(d_['clips'])]
        cut(spec,round(b-a+0.05,3),f'{dd}/media/{j}.mp4',0.4+((first+j)//len(d_['clips']))*1.8,dim); shots.append(a)
        els.append(f'<div id="w{j}" style="position:absolute;left:0;top:0;width:1920px;height:1080px;overflow:hidden;visibility:hidden"><video id="v{j}" class="clip" src="media/{j}.mp4" muted playsinline data-start="{a:.3f}" data-duration="{b-a:.3f}" data-track-index="{j}" style="width:100%;height:100%;object-fit:cover"></video></div>')
        z=(1.0,1.07) if j%2 else (1.08,1.0)
        tl.append(f'tl.set("#w{j}",{{visibility:"visible"}},{a:.3f});tl.set("#w{j}",{{visibility:"hidden"}},{b:.3f});tl.fromTo("#v{j}",{{scale:{z[0]}}},{{scale:{z[1]},duration:{b-a:.3f},ease:"none"}},{a:.3f});')
        if j: clip('',a,a+0.12,'flash'); tl.append(f'tl.fromTo("#d{n[0]}",{{opacity:0.7}},{{opacity:0,duration:0.12}},{a:.3f});')
    for (a,b),ov in zip(spans,overs):
        for k,h in enumerate(ov):
            x=a+k*(b-a)/len(ov); clip(h,max(x,0.05),a+(k+1)*(b-a)/len(ov),'o',True); heads.append(x+0.1)
    for a,b,c in caps: clip(f'<span>{c}</span>',a,b,'cap')
    open(dd+'/index.html','w').write(f'''<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style><script src="media/gsap.min.js"></script></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="{Dur}" data-width="1920" data-height="1080">
{chr(10).join(els)}
</div><script>window.__timelines=window.__timelines||{{}};const tl=gsap.timeline({{paused:true}});
{chr(10).join(tl)}
window.__timelines["main"]=tl;</script></body></html>''')
    v=np.zeros(int(Dur*SR)+SR)
    for a,s in audio: i=int(a*SR); v[i:i+len(s)]+=s
    sf.write(dd+'/vo.wav',v[:int(Dur*SR)],SR)
    json.dump({'dur':Dur,'heads':heads},open(dd+'/t.json','w'))
    with open(dd+'.log','w') as log: subprocess.run([HF,'render','--output',f'../{dd}.mp4','--quality','high'],cwd=dd,stdout=log,stderr=log,check=True)
    print(dd,Dur,cnt,flush=True)
    return cnt
for key in (sys.argv[1:] or D):
    d_=D[key]
    md=open(f"{R}/docs/vsl/{d_['script']}").read()
    bl=[b for b in re.split(r'\n## ',md)[1:]]
    hook,offer,qa,close=paras(bl[0]),paras(bl[-3]),paras(bl[-2]),paras(bl[-1])
    low,mo,full=d_['low'],d_['mo'],d_['full']
    ov_offer=[[big(f'<s>{full}</s>',170,150)+big(f'<em>{low}</em>',360,330)+big('one time',760,90)],
              [big('Same <em>studios.</em>',260,150)+big('Smaller cloud allowances',520,90)],
              [big(f'<em>{mo}</em>',270,300)+big('a month · ends if you cancel',660,80)],
              [cards(low,mo)]]
    ov_qa=[[pill(re.match(r'"[^"]*"',p)[0])] for p in qa]
    ov_close=[[big(d_['label'],90,100)],[cards(low,mo),big('Get it <em>below</em>',40,100)+'<div class="big" style="top:870px;font-size:34px">Results vary and are not guaranteed</div>']]
    assert len(hook)==len(d_['hook']) and len(offer)==4 and len(close)==2,(key,len(hook),len(offer),len(close))
    c=section(key,'open',hook,d_['hook'],1.1,True,0)
    c+=section(key,'offer',offer,ov_offer,1.08,True,c)
    c+=section(key,'qa',qa,ov_qa,1.08,False,c)
    section(key,'close',close,ov_close,1.08,True,c)
