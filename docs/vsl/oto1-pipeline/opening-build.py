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
# 1 stop
div('',0,S('b'),'black',fx='none')
div('STOP!',0.05,S('b'),'mid','top:230px;font-size:330px;color:#d9ff3f;')
div("Don't close this page yet",min(0.8,S('b')-0.5),S('b'),'mid','top:640px;font-size:96px;')
# 2 you can make the video, then the asks
vid('m53',S('b'),S('c'),0,z=(1.0,1.1)); div('You can make<br><em>the video.</em>',S('b'),S('c'),'huge')
for key,end,src,word in [('c','d','m12','The photos?'),('d','e','m18','The voice?'),('e','f','m27','The post?')]:
    a,z=S(key),S(end); vid(src,a,z,0,z=(1.0,1.1)); div('',a,a+0.15,'flash',fx='flash'); div(f'<em>{word}</em>',a,z,'huge')
# 3 five apps pile up, then collapse
f0,g0=S('f'),S('g')
vid('m23',f0,g0,0,z=(1.0,1.1),extra='filter:brightness(.35);')
apps=[('Photo app',150,60),('Voice app',960,30),('Video editor',420,220),('Upscaler',1080,290),('Scheduler',620,450)]
for k,(name,x,y) in enumerate(apps):
    a=f0+0.3+k*0.38
    div(f'<i></i><i></i><i></i><p>{name}</p>',a,g0,'win',f'left:{x}px;top:{y}px;')
    tl.append(f'tl.to("#d{n[0]}",{{x:{960-x-350},y:{540-y-160},scale:0.1,opacity:0,duration:0.3,ease:"power3.in"}},{round(g0-0.3,2)});')
div('5 apps. 1 lost evening.',f0+2.3,g0-0.3,'huge','top:862px;font-size:80px;')
# 4 one workspace to published
vid('m24',g0,S('h'),0,z=(1.0,1.08)); div('Give me<br><em>a few minutes</em>',g0,S('h'),'huge')
vid('tour',S('h'),S('i'),0,z=(1.0,1.08)); div('One workspace',S('h'),S('i'),'tag')
i0,i1=S('i'),S('j')
for k,src in enumerate(['m89','m190','m20']):
    a=round(i0+k*(i1-i0)/3,2); z=round(i0+(k+1)*(i1-i0)/3,2); vid(src,a,z,0.3,z=(1.1,1.0))
div('IDEA',i0,i1,'huge')
vid('m19',S('j'),D,0,z=(1.0,1.08)); div('IDEA →<br><em>PUBLISHED</em>',S('j'),D,'huge')
for key in [k for k in T if k!='end']:
    a,b,text=T[key]
    if key in 'a': continue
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
.flash{left:0;top:0;width:1920px;height:1080px;background:#fff;z-index:8}
.cap{left:0;bottom:40px;width:1920px;text-align:center;font-size:58px;font-weight:800;z-index:9}.cap span{background:rgba(0,0,0,.85);padding:8px 26px;border-radius:10px}'''
open('index.html','w').write(f'''<!doctype html><html><head><meta charset="utf-8"><style>{css}</style><script src="media/gsap.min.js"></script></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="{D}" data-width="1920" data-height="1080">
{chr(10).join(els)}
<audio id="mix" src="media/mix.wav" data-start="0" data-duration="{D}" data-track-index="300" data-volume="1"></audio>
</div><script>window.__timelines=window.__timelines||{{}};const tl=gsap.timeline({{paused:true}});
{chr(10).join(tl)}
window.__timelines["main"]=tl;</script></body></html>''')
