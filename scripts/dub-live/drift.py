import wave, json, numpy as np, sys
def load(p):
    w=wave.open(p); n=w.getnframes(); a=np.frombuffer(w.readframes(n),dtype=np.int16).astype(np.float32)/32768; return a, w.getframerate()
def windows(a, sr, hop=0.01, thr_ratio=0.25):
    h=int(sr*hop); n=len(a)//h; r=np.sqrt((a[:n*h].reshape(n,h)**2).mean(1))
    lvl=np.percentile(r,95); fl=np.percentile(r,10); thr=fl+(lvl-fl)*thr_ratio
    act=r>thr; out=[]; s=None; last=None
    for i,v in enumerate(act):
        t=i*hop
        if v:
            if s is None: s=t
            last=t
        elif s is not None and t-last>0.5: out.append((s,last+hop)); s=None
    if s is not None: out.append((s,last+hop))
    return [(round(a,2),round(b,2)) for a,b in out if b-a>0.4]
src,sr=load('out-final/src-16k.wav'); res={'source_speech_windows':windows(src,sr)}
for l in ['es','fr']:
    d,_=load(f'out-final/dub-{l}-16k.wav'); res[f'dub_{l}_speech_windows']=windows(d,sr)
# ground truth from how the test video was built (lead 1.0 s, 3 sentences, 1.4 s gaps)
res['constructed_truth']=[(1.0,4.32),(5.72,9.16),(10.56,12.24)]
for l in ['es','fr']:
    sw=res['source_speech_windows']; dw=res[f'dub_{l}_speech_windows']
    if len(sw)==len(dw):
        res[f'{l}_onset_drift_s']=[round(b[0]-a[0],2) for a,b in zip(sw,dw)]
        res[f'{l}_end_minus_source_end_s']=[round(b[1]-a[1],2) for a,b in zip(sw,dw)]
json.dump(res,open('out-final/timing-drift-measured.json','w'),indent=1); print(json.dumps(res))
