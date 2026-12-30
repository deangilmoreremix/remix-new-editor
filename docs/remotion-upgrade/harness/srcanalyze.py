# usage: srcanalyze.py <dir> <media> <name>... : A/V sync (click cross-correlation vs flash frames) and audio mix vs audioMix.ts gains for a source-video export
import sys, json, subprocess, numpy as np
d, media = sys.argv[1], sys.argv[2]; names = sys.argv[3:]
SR = 48000
def audio(path):
    # keep the file's own channels and average them by hand (ffmpeg's -ac 1 downmix would add 3 dB to identical L/R channels)
    ch = int(subprocess.run(['ffprobe','-v','error','-select_streams','a','-show_entries','stream=channels','-of','csv=p=0',path],capture_output=True,text=True).stdout.split()[0])
    raw = subprocess.run(['ffmpeg','-v','error','-i',path,'-vn','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout
    return np.frombuffer(raw, np.float32).astype(float).reshape(-1, ch).mean(axis=1)
def bandpass(x, lo, hi):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1/SR); X[(f<lo)|(f>hi)] = 0; return np.fft.irfft(X, len(x))
def click_offset_ms(x, trim=0.0, rate=1.0):
    """cross-correlate the 850-1150 Hz envelope with the ideal click train (10 ms bursts at k*0.5 s); returns (offset ms with sub-sample peak, correlation)"""
    env = np.abs(bandpass(x, 850, 1150)); env = np.convolve(env, np.ones(48)/48, 'same')
    n = len(env); ref = np.zeros(n)
    for k in range(int((n/SR*rate+trim)/0.5)+2):
        t = (k*0.5 - trim)/rate
        if t < -0.001: continue
        a = int(round(t*SR)); ref[a:a+max(1,int(480/rate))] = 1
    ref = ref - ref.mean(); e = env - env.mean()
    lags = np.arange(-int(0.2*SR), int(0.2*SR)+1, 8)  # 1/6 ms steps
    cc = np.array([np.dot(e[max(0,l):n+min(0,l)], ref[max(0,-l):n-max(0,l)]) for l in lags])
    i = int(np.argmax(cc)); 
    if 0 < i < len(cc)-1:  # parabolic refinement
        y0,y1,y2 = cc[i-1],cc[i],cc[i+1]; i = i + 0.5*(y0-y2)/(y0-2*y1+y2)
    lag = np.interp(i, np.arange(len(lags)), lags)
    return lag/SR*1000, float(cc.max()/(np.linalg.norm(e)*np.linalg.norm(ref)+1e-12))
def flash_times(path, fps):  # returns per-frame mean luma and the first frame of each flash
    raw = subprocess.run(['ffmpeg','-v','error','-i',path,'-vf','scale=64:36,format=gray','-f','rawvideo','-'],capture_output=True).stdout
    F = np.frombuffer(raw,np.uint8).reshape(-1,36,64).astype(float).mean(axis=(1,2))
    # a flash frame is much brighter than both neighbours' typical content
    thr = (np.median(F) + F.max())/2
    idx = np.where(F > thr)[0]; starts = [int(i) for i in idx if i-1 not in idx]
    return F, starts
def tone_amp(x, f0, t, w=0.1):
    a, b = int((t-w/2)*SR), int((t+w/2)*SR)
    if a < 0 or b > len(x): return np.nan
    seg = x[a:b]; win = np.hanning(len(seg)); tt = np.arange(len(seg))/SR
    return 2*abs(np.sum(win*seg*np.exp(-2j*np.pi*f0*tt)))/np.sum(win)
def speech_rms(x, t, w=0.1):
    a, b = int((t-w/2)*SR), int((t+w/2)*SR)
    if a < 0 or b > len(x): return np.nan
    return float(np.sqrt(np.mean(bandpass(x[a:b], 150, 480)**2)))
src = audio(f'{media}/src.mp4'); music = audio(f'{media}/music.m4a'); vo = audio(f'{media}/vo.m4a')
REF = {m: float(np.median([tone_amp(a, f0, t) for t in np.arange(0.3, 2.6, 0.2)])) for m,a,f0 in (('m1',music,523),('v1',vo,1320))}
res = {'referenceToneAmp': REF}
so, sc = click_offset_ms(src)
res['sourceFileItself'] = dict(clickOffsetMs=round(so,2), corr=round(sc,3))
for name in names:
    x = audio(f'{d}/{name}.mp4'); g = json.load(open(f'{d}/{name}-gains.json')); fps = g['fps']; n = g['n']
    r = dict(audioSec=round(len(x)/SR,3))
    trim, rate = g.get('trim', 0.0), g.get('rate', 1.0)
    off, cc = click_offset_ms(x, trim, rate)
    F, starts = flash_times(f'{d}/{name}.mp4', fps)
    exp_t = [(k*0.5 - trim)/rate for k in range(int((n/fps*rate+trim)/0.5)+2) if (k*0.5 - trim)/rate >= -0.001]
    exp_t = [t for t in exp_t if t < n/fps - 0.04]
    r['clicksExpected'] = len(exp_t)
    # a flash is shown by the first output frame whose source time reaches the flash: expected frame = ceil(t*fps - eps)
    vo_ms = [ (s/fps - t)*1000 for s,t in zip(starts, exp_t)]
    r['flashFramesFound'] = len(starts); r['flashFrameIdx'] = starts
    r['videoFlashOffsetMs'] = dict(mean=round(float(np.mean(vo_ms)),2), min=round(min(vo_ms),1), max=round(max(vo_ms),1))
    r['audioClickOffsetMs'] = round(off,2); r['clickCorr'] = round(cc,3)
    r['avSkewMs_audioMinusVideo'] = round(off - float(np.mean(vo_ms)),2)
    r['frameMs'] = round(1000/fps,2); r['skewInFrames'] = round(r['avSkewMs_audioMinusVideo']/(1000/fps),2)
    # mix: measured amplitude per 100 ms window vs the gain curve the mix functions give for each frame
    xc = x - bandpass(x, 700, 1200)  # notch the 1 kHz clicks out before measuring the 523 / 1320 Hz tones
    ts = np.arange(0.05, len(x)/SR-0.05, 0.1)
    def expect(arr, lag_ms=0):
        out = []
        for t in ts:
            tt = t + lag_ms/1000 + np.linspace(-0.05, 0.05, 50, endpoint=False)
            out.append(np.mean([arr[min(n-1, max(0, int(u*fps)))] for u in tt]))
        return np.array(out)
    for ch, f0, ref_amp in (('m1', 523, REF['m1']), ('v1', 1320, REF['v1'])):
        m = np.array([tone_amp(xc, f0, t) for t in ts])
        best = None
        for lag in range(-300, 301, 10):
            e = expect(g[ch], lag); ok = ~np.isnan(m)
            k = np.dot(m[ok], e[ok])/max(1e-9, np.dot(e[ok], e[ok]))
            err = np.abs(m[ok]/ref_amp - e[ok]).max()
            if best is None or err < best[0]: best = (err, lag, k)
        e0 = expect(g[ch], 0); ok = ~np.isnan(m)
        r[ch] = dict(maxAbsGainErr_lag0=round(float(np.abs(m[ok]/ref_amp - e0[ok]).max()),3), meanAbsGainErr_lag0=round(float(np.abs(m[ok]/ref_amp - e0[ok]).mean()),3), bestLagMs=best[1], maxAbsGainErr_bestLag=round(float(best[0]),3), levelVsExpected=round(float(np.dot(m[ok], e0[ok])/np.dot(e0[ok], e0[ok])/ref_amp),3), corr=round(float(np.corrcoef(m[ok], e0[ok])[0,1]),4) if e0[ok].std()>0 else None)
        r[ch]['samples'] = [[round(float(t),2), round(float(a/ref_amp),3), round(float(b),3)] for t,a,b in list(zip(ts, m, e0))[::5]]
    # the video's own sound (speech band) relative to the source file, against videoGainAt
    # the video's own sound: amplitude of each 1 kHz click (peak of the 850-1150 Hz band within +-15 ms) relative to the same click in the source file, against videoGainAt at the click time
    bx, bs = bandpass(x, 850, 1150), bandpass(src, 850, 1150)
    pk = lambda y, t: float(np.abs(y[max(0,int((t-0.015)*SR)):int((t+0.025)*SR)]).max())
    ks = [k for k in range(16) if 0.5*k+0.03 < len(x)/SR]
    if trim or rate != 1.0: ks = []  # (click gains are only compared for the unmodified-timing exports)
    if not ks: res[name] = r; print(name, json.dumps({k:v for k,v in r.items() if k not in ('flashFrameIdx','m1','v1')}, default=str)[:900]); continue
    ratio = np.array([pk(bx, 0.5*k)/pk(bs, 0.5*k) for k in ks]); evk = np.array([g['video'][min(n-1, int(0.5*k*fps+0.5))] for k in ks])
    r['video'] = dict(maxAbsGainErr=round(float(np.abs(ratio-evk).max()),3), meanAbsGainErr=round(float(np.abs(ratio-evk).mean()),3), clickGainMeasured=[round(float(v),2) for v in ratio], clickGainExpected=[round(float(v),2) for v in evk])
    res[name] = r
    print(name, json.dumps({k:v for k,v in r.items() if k not in ('flashFrameIdx',)} , default=str)[:1500])
json.dump(res, open(f'{d}/analysis-source.json','w'), indent=1)
