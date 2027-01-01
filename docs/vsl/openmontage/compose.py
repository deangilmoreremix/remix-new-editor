import json,re,os,sys,shutil,subprocess,html,numpy as np,soundfile as sf
from pathlib import Path
OM=Path('/home/user/openmontageinc/openmontage'); sys.path.insert(0,str(OM))
from lib.checkpoint import write_checkpoint,PROJECTS_DIR
R=Path('/home/user/remix-new-editor'); B=R/'projects/smartvid-vsl-bundle'; P='smartvid-bundle-webinar'; D=PROJECTS_DIR/P; A=D/'artifacts'; C=D/'compose'; os.chdir(C)
HF='/root/.npm/_npx/702923228c2ce1e6/node_modules/.bin/hyperframes'
load=lambda n:json.load(open(A/f'{n}.json'))
dur=lambda p:float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(p)]).decode())
ff=lambda *a:subprocess.run(['ffmpeg','-v','error','-y',*map(str,a)],check=True)

# ---- script change: no spoken line over the feature cards
sc=load('script'); log=load('decision_log')
if 'd-004' not in [d['decision_id'] for d in log['decisions']]:
    for s in sc['sections']:
        l=sc['metadata']['new_lines'].get(s['id'])
        if l: s['text']=s['text'].replace(' '+l,''); s['speaker_directions']='Feature cards flash past, music only, 5 seconds at most'
    sc['metadata']['new_lines']={}
    log['decisions'].append({'decision_id':'d-004','stage':'edit','category':'playbook_override','subject':'Feature-card treatment','options_considered':[
      {'option_id':'flash','label':'Cards flash past, no voice','score':0.9,'reason':'Owner: show there is more, do not say it'},
      {'option_id':'spoken','label':'Spoken line over each list','score':0.2,'reason':'Previously approved','rejected_because':'Owner changed it'}],'selected':'flash','reason':'Owner instruction','user_approved':True})
    (A/'script.json').write_text(json.dumps(sc,indent=2)); (A/'decision_log.json').write_text(json.dumps(log,indent=2))
    write_checkpoint(PROJECTS_DIR,P,'assets','completed',{'asset_manifest':load('asset_manifest')},pipeline_type='hybrid',human_approval_required=True,human_approved=True)

keep=['front-end','oto1','oto2','oto3','oto4']
def secdir(i):
    m=re.match(r'part(\d)-(\d)',i)
    return R/f'projects/smartvid-vsl-{keep[int(m[1])-1]}/full/sec{int(m[2]):02d}' if m else B/i
def render(d,out):
    if Path(out).exists(): return
    with open(str(out)+'.log','w') as g: subprocess.run([HF,'render','--output','../'+Path(out).stem+'.tmp.mp4','--quality','high'],cwd=d,stdout=g,stderr=g,check=True)
    os.rename(Path(out).stem+'.tmp.mp4',out); print('rendered',out,flush=True)

# ---- sections that end on feature cards: compress the card pages
def compress(i):
    src=secdir(i); h=open(src/'index.html').read()
    walls=[(float(a),float(l)) for a,l in re.findall(r'class="clip wall" data-start="([\d.]+)" data-duration="([\d.]+)"',h)]
    if not walls: return src/'..'/f'{src.name}.mp4' if i.startswith('part') else B/f'{i}.mp4', src
    w0,n=walls[0][0],len(walls); per=min(max(n*1.0,2.5),5.0)/n; end=round(w0+per*n+0.2,2)
    def f(t):
        if t<w0-0.02: return t
        k=min(int((t-w0+0.02)//3.8),n-1); o=t-w0-3.8*k
        return w0+per*k+(per if o>=3.75 else min(max(o,0),per))
    d=C/i; (d/'media').mkdir(parents=True,exist_ok=True)
    for m in (src/'media').iterdir():
        if m.suffix!='.m10' and not (d/'media'/m.name).exists(): os.link(m,d/'media'/m.name)
    def attr(m):
        a=float(m[1]); b=a+float(m[2]); x=f(a); y=end if a==0 and b>w0+1 else f(b)
        return f'data-start="{x:.3f}" data-duration="{max(y-x,0.03):.3f}"'
    h=re.sub(r'data-start="([\d.]+)" data-duration="([\d.]+)"',attr,h)
    h=re.sub(r'data-composition-id="main" data-start="([\d.]+)" data-duration="([\d.]+)"',f'data-composition-id="main" data-start="0" data-duration="{end}"',h)
    h=re.sub(r'(tl\.(?:set|fromTo)\([^;]*?\},)([\d.]+)\);',lambda m:f'{m[1]}{f(float(m[2])):.3f});',h)
    (d/'index.html').write_text(h)
    v,sr=sf.read(src/'vo.wav'); v=v[:int(w0*sr)]; v=np.pad(v,(0,max(0,int(end*sr)-len(v))))
    sf.write(d/'vo.wav',v,sr)
    t=json.load(open(src/'t.json')); json.dump({'dur':end,'heads':[x for x in t['heads'] if x<w0]},open(d/'t.json','w'))
    render(d,C/f'{i}.mp4'); return C/f'{i}.mp4', d

# ---- monthly-only sections (no front-end part, parts renumbered)
src=open(R/'docs/vsl/downsell-pipeline/build.py').read()
exec(src.split('D={')[0]+'CSS='+src.split('\nCSS=')[1].split('for key in (sys.argv')[0])
d_={'clips':['M:40','M:24','M:38','M:9','M:30','M:25','I:98','M:19','M:35','M:11','M:12','M:36','M:22','M:9','M:23','M:27','M:34','M:26','M:39','M:29','M:32','M:37','I:104','M:138']}
for x in ('media','mu'):
    if not os.path.exists(x): shutil.copytree(B/x,x)
text={s['id']:s['text'] for s in sc['sections']}; mon=sc['metadata']['monthly_variant']['replaced_lines']
def split(t,marks):
    cuts=[0]+[t.index(m) for m in marks]+[len(t)]
    return [t[a:b].strip() for a,b in zip(cuts,cuts[1:])]
note=lambda items:'<div class="file" style="top:260px;font-size:60px">'+'<br>'.join(items)+'</div>'
li=lambda items:''.join(big(t,200+j*130,70) for j,t in enumerate(items))
hook=text['b1-hook']; a=hook.index('In this session'); b=hook.index('Every time I show')
hook=hook[:a]+mon['hook-line']+' '+hook[b:]
def monthly():
    c=0
    c+=section('m','hook',split(hook,['Got it?']),[[note(['Business: ______________'])],[note(['Business: <em>your pick</em>','&#10003; more content','&#10003; a page','&#10003; a follow-up'])]],1.1,True,c)
    c+=section('m','agenda',split(mon['agenda'],['There are four','At the end','One thing up front']),[[big('Recorded <em>training</em>')],[li(['1 &nbsp;Create','2 &nbsp;Reach &amp; sell','3 &nbsp;AI agents','4 &nbsp;Edit &amp; post'])],[big('Price and<br><em>plain answers</em>')],[big('No promises.<br><em>Less making.</em>')]],1.08,True,c)
    c+=section('m','one',split(mon['one'],['Send it','Start with one']),[[note(['&#10003; Make what they asked for','&#10003; Send it','&#10003; Follow up'])],[note(['&#10003; A short film','&#10003; Caption','&#10003; Schedule'])],[big('Start with<br><em>one video.</em>')]],1.08,True,c)
    names=['What they ask for next','Get it seen, and get paid','The AI agents','Finish it and ship it']
    for k,(old,word) in enumerate([('b1-p2','one'),('b1-p3','two'),('b1-p4','three'),('b1-p5','four')]):
        t=re.sub(r'^Part (two|three|four)\.',f'Part {word}.',text[old])
        c+=section('m',f'p{k+2}',[t],[[big(f'<em>Part {k+1}</em>',300,110)+big(names[k],480,110)]],1.08,True,c)

# ---- assembly
R=Path(R)
from PIL import Image,ImageDraw,ImageFont
down=open(R/'docs/vsl/downsell-pipeline/final.py').read()
head=down.split("KEEP={")[0]
exec(head.split("R='")[0]); exec(down[down.index("R='"):down.index('for key in (sys.argv')])
R=Path('/home/user/remix-new-editor'); os.chdir(C)
fin=open(B/'final.py').read()
body=fin[fin.index('def build(parts,name):'):fin.index("\nbuild(body+")]
DUCK={'b1-hook':[(8.68,9.45)],'m-hook':[(8.68,9.45)],'part3-3':[(15.37,21.5)],'part4-4':[(71.35,75.5)]}
body=body.replace("y=v+m+fx;","for a_,b_ in DUCK.get(os.path.basename(str(d)) if not str(d).endswith(('sec03','sec04')) or '/compose/' in str(d) else {('oto2','sec03'):'part3-3',('oto3','sec04'):'part4-4'}.get((str(d).split('smartvid-vsl-')[1].split('/')[0],str(d)[-5:]),''),[]):\n            r=np.ones(N); i,j=int((a_-.15)*SR),int((b_+.1)*SR); r[i:j]=0.08; r=np.convolve(r,np.ones(2400)/2400,'same'); m*=r; fx*=r\n        y=v+m+fx;")
body=body.replace('-af loudnorm=I=-15:TP=-2.5:LRA=11 -ar 48000','-af loudnorm=I=-15:TP=-3.5:LRA=11,aresample=192000,alimiter=limit=0.66:level=false,aresample=48000')
exec(body)
os.makedirs('renders',exist_ok=True)
TITLES={}
for k,p in enumerate(keep,1): TITLES[k]=eval(re.search(r'TITLES=(\{.*\})',open(R/f'projects/smartvid-vsl-{p}/full/plan.py').read())[1])
def titled(i,video,num):
    m=re.match(r'part(\d)-(\d)',i); k,j=int(m[1]),int(m[2])
    out=f'{i}-p{num}.mp4'
    if os.path.exists(out): return out
    im=Image.new('RGB',(1920,1080),(10,10,14)); g=ImageDraw.Draw(im)
    g.text((960,440),f'PART {num}  ·  {j}',font=ImageFont.truetype(FONT,54),fill=(217,255,63),anchor='mm')
    g.text((960,560),TITLES[k][j],font=ImageFont.truetype(FONT,100),fill=(255,255,255),anchor='mm'); im.save(out+'.png')
    ff('-i',video,'-i',out+'.png','-filter_complex',"[0:v][1:v]overlay=enable='lt(t,1.45)',format=yuv420p",'-an','-r','30','-c:v','libx264','-preset','veryfast','-crf','18',out+'.tmp.mp4')
    os.rename(out+'.tmp.mp4',out); return out
ids=[s['id'] for s in sc['sections']]
built={i:compress(i) for i in ids if i.startswith('part') or re.match(r'b1-(?!p\d)',i)}
monthly()
# part2-1 for monthly: drop the sentences that assume the front end
video,d=built['part2-1']; h=open(Path(d)/'index.html').read()
caps=[(float(a),html.unescape(t)) for a,t in re.findall(r'class="clip cap" data-start="([\d.]+)"[^>]*><span>(.*?)</span>',h)]
c0=caps[0][0]-0.1; c1=next(a for a,t in caps if t.startswith('The next question'))-0.1
cd=C/'m-part2-1'; cd.mkdir(exist_ok=True)
if not (cd/'v.mp4').exists():
    ff('-i',video,'-vf',f"select='not(between(t,{c0},{c1}))',setpts=N/30/TB",'-an','-r','30','-c:v','libx264','-preset','veryfast','-crf','18',cd/'v.mp4')
v,sr=sf.read(Path(d)/'vo.wav'); sf.write(cd/'vo.wav',np.concatenate([v[:int(c0*sr)],v[int(c1*sr):]]),sr)
json.dump({'dur':0,'heads':[x if x<c0 else x-(c1-c0) for x in json.load(open(Path(d)/'t.json'))['heads'] if x<c0 or x>=c1]},open(cd/'t.json','w'))
plain=lambda i:(str(built[i][0]),str(built[i][1]))
own=lambda n:(f'{B}/{n}.mp4',str(B/n))
def parts(monthly_):
    out=[(f'{C}/m-hook.mp4',str(C/'m-hook')),(f'{C}/m-agenda.mp4',str(C/'m-agenda'))] if monthly_ else [plain('b1-hook'),plain('b1-agenda')]
    for k in range(1,6):
        if monthly_ and k==1: continue
        num=k-1 if monthly_ else k
        out.append((f'{C}/m-p{k}.mp4',str(C/f'm-p{k}')) if monthly_ else own(f'b1-p{k}'))
        for i in ids:
            if not i.startswith(f'part{k}-'): continue
            video,d=built[i]
            if monthly_ and i=='part2-1': video,d=cd/'v.mp4',cd
            out.append((titled(i,video,num),str(d)))
    if monthly_: out+=[(f'{C}/m-one.mp4',str(C/'m-one')),plain('b1-qa'),own('b1-monthly')]
    else: out+=[plain('b1-one'),plain('b1-offer'),plain('b1-qa'),plain('b1-close')]
    return out
cuts=[]
for name,mo in (('smartvid-bundle-webinar',False),('smartvid-bundle-webinar-monthly',True)):
    pl=parts(mo); t=0
    for p,_ in pl:
        L=dur(p); cuts.append({'id':f"{'m' if mo else 'l'}-{len(cuts)}",'source':str(p),'in_seconds':0,'out_seconds':round(L,2)})
    if not os.path.exists(f'renders/{name}-720p.mp4'): build(pl,name)
json.dump(cuts,open('cuts.json','w'))
print('ALL DONE')
