import json, re, subprocess, sys, os
# Aligns each ElevenLabs take to the on-screen captions: the take is cut into pieces at the words named below, and each piece is
# placed where its caption appears (seconds on the clip). words.json holds the take's word timings (from ElevenLabs).
# Usage (from this folder): VO_TAKES=<folder with <segment>.mp3> VO_CLIPS=<folder with the clips> python3 mix.py
VO=os.environ.get('VO_TAKES','takes')
CLIPS=os.environ.get('VO_CLIPS','../../../../public/landing-videos')
W=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'words.json')))
# anchors in take order: (first words, target seconds on the clip)
SPEC={
 'before-1-editor-scenes':[("retarget follows",1.0),("in the timeline",8.0),("right now",24.0),("press b",34.0),("now the",42.0),("publish the",49.0),("open retarget",53.2),("rows are",57.2)],
 'before-2-library-retarget':[("you can also",2.0),("open it",13.5),("smartvideo publishes",24.5),("in this recording",9.0),("a single clip",33.0)],
 'before-3-video-page':[("or put",1.0),("open my",4.0),("the designs",8.6),("then pick",20.0),("save it",29.0),("and publish",32.0),("the app",37.0),("then open",44.0),("once it",50.0)],
 'retarget-01-attach':[("now publish",1.0),("in published",3.8),("give it",8.0),("and list",15.0),("press publish",20.5),("open its",25.0),("and map",32.0),("then save",44.0)],
 'retarget-02-alert-level':[("next choose",1.0),("in notifications",4.5),("a lower",8.2),("here it",12.0)],
 'retarget-03-viewer':[("anyone with",1.0),("the page",57.0),("every play",6.0),("this viewer",12.0)],
 'retarget-04-stats':[("back in",1.0),("overview has",14.5),("engagement shows",20.5),("and the",29.0)],
 'retarget-05-alert-audience':[("the viewing",7.5),("open the",14.5),("which groups",20.5),("and shows",24.2)],
}
norm=lambda s: re.sub(r'[^a-z0-9]','',s.lower())
def plan(k):
    words=W[k]; toks=[norm(w[0]) for w in words]
    idx=[]
    for a,_ in SPEC[k]:
        seq=[norm(x) for x in a.split()]
        for i in range(len(toks)-len(seq)+1):
            if toks[i:i+len(seq)]==seq: idx.append(i); break
        else: raise SystemExit(f'anchor not found {k}: {a}')
    segs=[]
    for j,(a,T) in enumerate(SPEC[k]):
        i0=idx[j]; i1=idx[j+1] if j+1<len(idx) else len(words)
        s=max(0,words[i0][1]-0.06)
        e=words[i1-1][2]+0.20
        if i1<len(words): e=min(e,words[i1][1]-0.01)
        segs.append({'a':a,'T':T,'s':s,'e':e,'dur':e-s})
    clip=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f'{CLIPS}/{k}.mp4']))
    cursor=0; placed=[]
    for sg in sorted(segs,key=lambda x:x['T']):
        st=max(sg['T'],cursor+0.18); sg['start']=st; sg['end']=st+sg['dur']; sg['tempo']=1.0; cursor=sg['end']; placed.append(sg)
    last=placed[-1]; lim=clip-0.25
    if last['end']>lim:
        need=last['dur']/max(0.5,lim-last['start'])
        last['tempo']=min(1.15,need); last['end']=last['start']+last['dur']/last['tempo']
    return clip,segs,placed
if __name__=='__main__':
    for k in SPEC:
        clip,segs,placed=plan(k)
        print(f"== {k} (clip {clip:.1f}s)")
        for sg in placed:
            flag=' SHIFTED %.1fs'%(sg['start']-sg['T']) if sg['start']-sg['T']>0.3 else ''
            flag+=' TEMPO %.2f'%sg['tempo'] if sg['tempo']>1 else ''
            print(f"  {sg['a']:24s} target {sg['T']:5.1f} -> {sg['start']:5.1f}-{sg['end']:5.1f} ({sg['dur']:.1f}s){flag}")
        if placed[-1]['end']>clip-0.2: print('  !! OVERFLOW',placed[-1]['end'])
