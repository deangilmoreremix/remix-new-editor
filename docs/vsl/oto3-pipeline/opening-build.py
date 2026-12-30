import json
T=json.load(open('t.json')); D=T['end']; els=[]; tl=[]; n=[0]
def nx(): n[0]+=1; return n[0]
def S(k): return T[k][0]
def vid(src,a,b,ms=0,css='left:0;top:0;width:1920px;height:1080px;',z=(1.0,1.12),org='50% 50%',extra=''):
    i=nx(); d=round(b-a,2)
    els.append(f'<div class="w" id="w{i}" style="visibility:hidden;position:absolute;{css}overflow:hidden;{extra}"><video id="v{i}" class="clip" src="media/{src}.mp4" muted playsinline data-start="{a}" data-duration="{d}" data-media-start="{ms}" data-track-index="{i}" style="width:100%;height:100%;object-fit:cover"></video></div>')
    tl.append(f'tl.set("#w{i}",{{visibility:"visible"}},{a});tl.set("#w{i}",{{visibility:"hidden"}},{b});')
    tl.append(f'tl.fromTo("#v{i}",{{scale:{z[0]},transformOrigin:"{org}"}},{{scale:{z[1]},duration:{d},ease:"none"}},{a});')
def div(html,a,b,cls,style='',fx='pop'):
    i=nx(); els.append(f'<div id="d{i}" class="clip {cls}" data-start="{round(a,2)}" data-duration="{round(b-a,2)}" data-track-index="{100+i}" style="{style}">{html}</div>')
    if fx=='pop': tl.append(f'tl.fromTo("#d{i}",{{scale:1.6,opacity:0}},{{scale:1,opacity:1,duration:0.18,ease:"back.out(2)"}},{round(a,2)});')
    if fx=='in': tl.append(f'tl.fromTo("#d{i}",{{x:500,opacity:0}},{{x:0,opacity:1,duration:0.2,ease:"power3.out"}},{round(a,2)});')
    if fx=='flash': tl.append(f'tl.fromTo("#d{i}",{{opacity:0.9}},{{opacity:0,duration:{round(b-a,2)}}},{round(a,2)});')
right='left:1180px;top:0;width:608px;height:1080px;'
def split(src,a,b,ms=0):
    vid(src,a,b,ms,'left:0;top:0;width:1920px;height:1080px;',(1.15,1.25),extra='filter:blur(34px) brightness(.35);')
    vid(src,a,b,ms,right,(1.0,1.08),extra='box-shadow:0 0 90px #000;')
def split(src,a,b,ms=0):
    vid(src,a,b,ms,'left:0;top:0;width:1920px;height:1080px;',(1.15,1.25),extra='filter:blur(34px) brightness(.35);')
    vid(src,a,b,ms,'left:200px;top:40px;width:1520px;height:855px;',(1.0,1.06),extra='border-radius:30px;box-shadow:0 0 90px #000;border:10px solid #15151c;')
SENT='Make me a launch video for my website.'
box=lambda a,z,h: div(h,a,z,'box',fx='none')
def typed(a,z,full=False):
    i=nx(); els.append(f'<div id="d{i}" class="clip box" data-start="{a}" data-duration="{round(z-a,2)}" data-track-index="{100+i}">'+''.join(f'<s id="c{i}_{k}">{c}</s>' for k,c in enumerate(SENT))+'<u></u></div>')
    for k in range(len(SENT)):
        tl.append(f'tl.set("#c{i}_{k}",{{display:"inline"}},{round(S("c")+k*(T["c"][1]-S("c"))/len(SENT),3)});')
div('Watch this <em>box.</em>',0.05,S('c'),'huge','top:190px;')
box(0.05,S('c'),'<u></u>')
hit=round(T['c'][1]+.15,2)
typed(S('c'),hit)
div('',hit,hit+.3,'flash',fx='flash')
# burst: illustrative motion graphics
B=S('d'); base=hit
def g(h,x,y,cls,k):
    i=nx(); a=round(base+k*.12,2)
    els.append(f'<div id="d{i}" class="clip g {cls}" data-start="{a}" data-duration="{round(B-a,2)}" data-track-index="{100+i}" style="left:{x}px;top:{y}px">{h}</div>')
    tl.append(f'tl.fromTo("#d{i}",{{x:{(960-x-250)*.8},y:{(540-y-150)*.8},scale:0.1,opacity:0,rotation:{(-1)**k*25}}},{{x:0,y:0,scale:1,opacity:1,rotation:{(-1)**k*3},duration:0.45,ease:"back.out(1.6)"}},{a});')
g('LAUNCH<br><em>DAY</em>',80,90,'t',0)
g('<div class="bars"><b style="height:35%"></b><b style="height:55%"></b><b style="height:70%"></b><b style="height:100%"></b></div>',1340,80,'c',1)
g('<span><em>20%</em><br>OFF</span>',140,620,'p',2)
g('<span class="chat">Is it ready?</span><span class="chat r">Watch this.</span>',1280,640,'c',3)
g('&#9654;',760,330,'play',4)
div('Illustration',hit,B,'label',fx='none')
for k_,end,word in [('d','e','No timeline.'),('e','f','No clips.'),('f','g','Just ask.')]:
    div('',S(k_),S(end),'black',fx='none'); div(f'<em>{word}</em>' if k_=='f' else word,S(k_),S(end),'huge','top:400px;font-size:200px;')
vid('typing',S('g'),D,0,z=(1.0,1.08))
div('Start your next video<br><em>like that.</em>',S('g'),D,'huge','top:720px;font-size:100px;')
for key in [k for k in T if k!='end']:
    a,b,text=T[key]
    if key in 'adef': continue
    w=text.split(); ch=[' '.join(w[i:i+4]) for i in range(0,len(w),4)]; tot=sum(map(len,ch)); t=a
    for c in ch:
        e=t+(b-a)*len(c)/tot; div(f'<span>{c}</span>',t,e,'cap',fx='none'); t=e
css='''html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#07070a;color:#fff;font-family:Inter,Arial,sans-serif}
#root{position:relative;width:1920px;height:1080px;overflow:hidden;background:#07070a}
.side,.mid,.huge,.tag,.cap,.note,.stamp,.flash{position:absolute;z-index:5}
em{color:#d9ff3f;font-style:normal}
.side{left:80px;top:330px;width:1040px;font-size:124px;font-weight:900;line-height:1.05;text-align:center}
.mid{left:0;top:340px;width:1920px;text-align:center;font-size:170px;font-weight:900;line-height:1.05}
.huge{left:0;top:60px;width:1920px;text-align:center;font-size:150px;font-weight:900;line-height:1.02;text-shadow:0 8px 40px #000,0 0 8px #000}
.tag{left:360px;top:60px;width:1200px;text-align:center;font-size:66px;font-weight:900;background:rgba(7,7,10,.92);border-radius:14px;padding:18px 0}
.note{width:1200px;background:#fff;color:#22222a;border-radius:26px;padding:28px 40px;font-size:52px;box-shadow:0 14px 40px rgba(0,0,0,.6)}.note b{display:block;font-size:34px;color:#777}
.stamp{width:760px;text-align:center;font-size:150px;font-weight:900;color:#ff4d3d;border:14px solid #ff4d3d;border-radius:24px;background:rgba(7,7,10,.75)}
.job{position:absolute;z-index:5;left:100px;width:900px;font-size:76px;font-weight:900;background:rgba(7,7,10,.9);border-left:14px solid #d9ff3f;border-radius:16px;padding:24px 40px}
.black{position:absolute;z-index:4;left:0;top:0;width:1920px;height:1080px;background:#07070a}.win{position:absolute;z-index:6;width:700px;height:320px;background:#f4f4f6;border-radius:22px;border-top:64px solid #2b2b33;box-shadow:0 30px 70px rgba(0,0,0,.7)}.win i{position:relative;top:-46px;left:22px;float:left;width:26px;height:26px;border-radius:50%;background:#ff5f57;margin-right:12px}.win i:nth-child(2){background:#febc2e}.win i:nth-child(3){background:#28c840}.win p{clear:both;margin:0;padding-top:70px;text-align:center;color:#22222a;font-size:68px;font-weight:900}
.label{position:absolute;z-index:6;left:30px;bottom:150px;font-size:30px;background:rgba(0,0,0,.75);padding:6px 18px;border-radius:8px;color:#ddd}
.box{position:absolute;z-index:6;left:260px;top:430px;width:1400px;height:220px;box-sizing:border-box;padding:66px 60px;font-size:60px;font-weight:800;background:#15151d;border:5px solid #d9ff3f;border-radius:30px;box-shadow:0 0 90px rgba(217,255,63,.35);white-space:pre}.box s{display:none;text-decoration:none}.box u{display:inline-block;width:6px;height:66px;background:#d9ff3f;vertical-align:-12px}.g{position:absolute;z-index:5;width:500px;height:340px;box-sizing:border-box;border-radius:30px;background:#181822;border:4px solid #2e2e3e;display:flex;flex-direction:column;justify-content:center;align-items:center;font-weight:900;font-size:96px;line-height:1.05;text-align:center}.g.p{background:#d9ff3f;color:#101014}.g.p em{color:#101014;font-size:150px}.g.play{width:400px;height:420px;background:#d9ff3f;color:#101014;font-size:220px;border-radius:50%}.bars{display:flex;gap:30px;align-items:flex-end;height:240px}.bars b{width:66px;background:#d9ff3f;border-radius:10px 10px 0 0}.chat{font-size:48px;background:#2e2e3e;border-radius:30px;padding:20px 36px;margin:14px;align-self:flex-start;margin-left:40px}.chat.r{align-self:flex-end;background:#d9ff3f;color:#101014;margin-right:40px}
.flash{left:0;top:0;width:1920px;height:1080px;background:#fff;z-index:8}
.cap{left:0;bottom:40px;width:1920px;text-align:center;font-size:58px;font-weight:800;z-index:9}.cap span{background:rgba(0,0,0,.85);padding:8px 26px;border-radius:10px}'''
open('index.html','w').write(f'''<!doctype html><html><head><meta charset="utf-8"><style>{css}</style><script src="media/gsap.min.js"></script></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="{D}" data-width="1920" data-height="1080">
{chr(10).join(els)}
<audio id="mix" src="media/mix.wav" data-start="0" data-duration="{D}" data-track-index="300" data-volume="1"></audio>
</div><script>window.__timelines=window.__timelines||{{}};const tl=gsap.timeline({{paused:true}});
{chr(10).join(tl)}
window.__timelines["main"]=tl;</script></body></html>''')
