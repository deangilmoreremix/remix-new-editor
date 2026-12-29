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
# 1 the owner
split('emma',0,S('b'),0.3)
div('Monday,<br><em>8:04 AM</em>',0,S('b'),'side')
# 2 the flood
split('emma2',S('b'),S('c'),0.5)
b0,b1=S('b'),T['b'][1]
for k in range(12):
    a=b0+k*(b1-b0)/12
    who=['Video Guy','Promo Pro','Clip Studio','Media Team','Ad Maker','Reel Co','Content Crew','Pixel Agency','Vid Squad','Brand Lab','Motion Inc','Spot Shop'][k]
    div(f'<b>{who}</b>Hi! We make videos for businesses!',a,S('c'),'note',f'top:{40+(k%7)*143}px;left:{90+(k%3)*55}px;','in')
# 3 delete
split('emma2',S('c'),S('d'),2.6)
c0,c1=S('c'),T['c'][1]
for k,(x,y,r) in enumerate([(100,160,-9),(330,450,7),(140,740,-5)]):
    div('DELETE',c0+k*(c1-c0)/3,S('d'),'stamp',f'left:{x}px;top:{y}px;rotate:{r}deg;')
# 4 you
vid('emma',S('d'),S('e'),1.0,z=(1.25,1.4),org='50% 30%',extra='filter:blur(18px) brightness(.3);')
div('That was<br><em>your pitch.</em>',S('d'),S('e')-0.0,'mid')
# 5 her video
a=S('e'); vid('early-bird-coffee',a,S('f'),0,z=(1.0,1.08)); div('',a,a+0.3,'flash',fx='flash')
div('Send her <em>HER</em> video',a+0.9,S('f'),'tag')
for key,end,src,label,ms in [('f','g','early-bird-coffee','HER NAME',1.6),('g','h','early-bird-coffee','HER COLORS',2.4),('h','i','early-bird-coffee','HER OFFER',4.2)]:
    a,b=S(key),S(end); vid(src,a,b,ms,z=(1.18,1.05)); div('',a,min(a+0.2,b),'flash',fx='flash'); div(label,a,b,'huge')
# 6 which would you open
split('emma',S('i'),S('j'),2.2); div('Which one<br>would <em>you</em> open?',S('i'),S('j'),'side')
# 7 how
full='left:0;top:0;width:1920px;height:1080px;'
j0=S('j'); mid=round(j0+(T['j'][1]-j0)*0.45,2)
for k,src in enumerate(['bloom-room-florist','brightsmile-dental']):
    vid(src,round(j0+k*(mid-j0)/2,2),round(j0+(k+1)*(mid-j0)/2,2),2.6,z=(1.12,1.0))
div('Stay with me',j0,mid,'tag')
vid('s2',mid,S('k'),1.0,z=(1.25,1.45),org='0% 55%'); div('1 · Find the business',mid,S('k'),'tag')
vid('s6',S('k'),S('l'),0,z=(1.0,1.05)); div('2 · Pull in its brand',S('k'),S('l'),'tag')
l0=S('l'); step=(D-l0)/3
for k,(src,ms) in enumerate([('apex-motors',2.4),('bloom-room-florist',3.2),('early-bird-coffee',3.4)]):
    a=round(l0+k*step,2); b=round(l0+(k+1)*step,2) if k<2 else D
    vid(src,a,b,ms,z=(1.0,1.1)); div('',a,a+0.2,'flash',fx='flash')
div('3 · Make their video',l0,round(l0+step,2),'tag')
div('NO CAMERA.<br><em>NO FILMING.</em>',round(l0+step,2),D,'huge')
# captions: the spoken line, in short chunks, timed by share of characters
for key in [k for k in T if k!='end']:
    a,b,text=T[key]
    if key in 'fgh': continue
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
.note{width:880px;background:#fff;color:#22222a;border-radius:26px;padding:24px 32px;font-size:34px;box-shadow:0 14px 40px rgba(0,0,0,.6)}.note b{display:block;font-size:28px;color:#777}
.stamp{width:760px;text-align:center;font-size:150px;font-weight:900;color:#ff4d3d;border:14px solid #ff4d3d;border-radius:24px;background:rgba(7,7,10,.75)}
.flash{left:0;top:0;width:1920px;height:1080px;background:#fff;z-index:8}
.cap{left:0;bottom:40px;width:1920px;text-align:center;font-size:58px;font-weight:800;z-index:9}.cap span{background:rgba(0,0,0,.85);padding:8px 26px;border-radius:10px}'''
open('index.html','w').write(f'''<!doctype html><html><head><meta charset="utf-8"><style>{css}</style><script src="media/gsap.min.js"></script></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="{D}" data-width="1920" data-height="1080">
{chr(10).join(els)}
<audio id="mix" src="media/mix.wav" data-start="0" data-duration="{D}" data-track-index="300" data-volume="1"></audio>
</div><script>window.__timelines=window.__timelines||{{}};const tl=gsap.timeline({{paused:true}});
{chr(10).join(tl)}
window.__timelines["main"]=tl;</script></body></html>''')
