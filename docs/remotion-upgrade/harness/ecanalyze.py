# usage: ecanalyze.py <fpsDir> ; compares the decoded MP4 logo level with card(f)*entrance(0, f-delay) (expected opacity) for every frame 0..30 after the card starts
import sys, json, subprocess, numpy as np
d = sys.argv[1]; rep = json.load(open(f'{d}/report-fps.json')); exp = json.load(open(f'{d}/expected.json'))
W = 480
def frames(path, a, b, w=W):
    p = subprocess.run(['ffprobe','-v','error','-select_streams','v','-show_entries','stream=width,height','-of','csv=p=0',path],capture_output=True,text=True).stdout.strip().split(',')
    h = round(int(p[1])*w/int(p[0]))
    raw = subprocess.run(['ffmpeg','-v','error','-i',path,'-vf',f'select=between(n\\,{a}\\,{b}),scale={w}:{h}:flags=area','-vsync','0','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True).stdout
    return np.frombuffer(raw,np.uint8).reshape(-1,h,w,3).astype(float)
out = {}; meas_by = {}
for fps, v in rep.items():
    for dk in ('d0','d2'):
        if dk not in v or 'file' not in v[dk]: continue
        e = v[dk]; s = e['endCardStart']; n = e['frames']
        F = frames(e['file'], s-1, min(n-1, s+30))
        rg = F[...,0]-F[...,1]
        mask = (rg[-1] > 150) & (rg[0] < 60)
        lev = np.array([rg[i][mask].mean() for i in range(len(F))])
        base, settled = lev[0], lev[-1]
        meas = (lev - base) / (settled - base)  # measured logo opacity, card-relative frame i-1
        meas = meas[1:]
        delay = int(dk[1:]); ex = np.array(exp[fps][dk][:len(meas)])
        err = np.abs(meas - ex)
        # ghost: frames where card piece AND beneath both >=0.3 (analytic vs from decoded: beneath = 1 - card)
        card = np.array([1-(1-min(1,max(0,f/15)))**3 for f in range(len(meas))])
        gh_meas = [i for i in range(len(meas)) if min(meas[i], 1-card[i]) >= 0.3]
        gh_exp = [i for i in range(len(meas)) if min(ex[i], 1-card[i]) >= 0.3]
        peakM = max(min(meas[i],1-card[i]) for i in range(len(meas))); peakE = max(min(ex[i],1-card[i]) for i in range(len(meas)))
        meas_by[(fps,dk)] = meas
        out[f'{fps}fps-{dk}'] = dict(peakJointDecoded=round(float(peakM),3), peakJointAnalytic=round(float(peakE),3), maskpx=int(mask.sum()), maxAbsErr=round(float(err.max()),3), meanAbsErr=round(float(err.mean()),3), ghostFramesAnalytic=gh_exp, ghostFramesDecoded=gh_meas, firstVisibleFrame=int(next((i for i,x in enumerate(meas) if x>0.05), -1)), firstVisibleExpected=int(next((i for i,x in enumerate(ex) if x>0.05), -1)), measFirst8=[round(float(x),2) for x in meas[:8]], expFirst8=[round(float(x),2) for x in ex[:8]])
for fps in rep:
    if (fps,'d0') in meas_by and (fps,'d2') in meas_by:
        m0, m2 = meas_by[(fps,'d0')], meas_by[(fps,'d2')]
        errs = {sft: float(np.abs(m2[sft:sft+20] - m0[:20]).mean()) for sft in range(0,6)}
        best = min(errs, key=errs.get)
        out[f'{fps}fps-shift'] = dict(bestShiftFrames=best, meanAbsDiffByShift={k: round(v,3) for k,v in errs.items()})
print(json.dumps(out, indent=1)); json.dump(out, open(f'{d}/analysis-fps.json','w'), indent=1)
