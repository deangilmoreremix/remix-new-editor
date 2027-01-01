#!/usr/bin/env python3
"""Usage: python3 -I final36-compare.py <dir containing chromium/ firefox/ webkit/ (export-compare.mjs outputs)> [engine...]
Compares each engine's still PNG and decoded MP4 frame (t = 1.5 s) with Chromium's: glyph (white text fill component) centroid offsets in px, signed colour offset
(mean RGB over the picture and over flat regions), and the audio: onset of the voice-over's 2 kHz sync pip (expected 1.000 s) and of the music, plus level."""
import sys, os, subprocess, json, numpy as np
from PIL import Image
D = sys.argv[1]; engines = sys.argv[2:] or [e for e in ('firefox', 'webkit') if os.path.isdir(f'{D}/{e}')]
def png(p): return np.asarray(Image.open(p).convert('RGB')).astype(int)
def frame(mp4, t=1.5):
    out = '/tmp/_f36_frame.png'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(t), '-i', mp4, '-frames:v', '1', out], check=True)
    return png(out)
def comps(a, minarea=30):
    m = a.min(axis=2) > 200; seen = np.zeros(m.shape, bool); out = []; H, W = m.shape
    for y0, x0 in zip(*np.nonzero(m)):
        if seen[y0, x0]: continue
        st = [(y0, x0)]; seen[y0, x0] = True; ys = []; xs = []
        while st:
            y, x = st.pop(); ys.append(y); xs.append(x)
            for dy, dx in ((1,0),(-1,0),(0,1),(0,-1)):
                yy, xx = y+dy, x+dx
                if 0 <= yy < H and 0 <= xx < W and m[yy, xx] and not seen[yy, xx]: seen[yy, xx] = True; st.append((yy, xx))
        if len(ys) >= minarea: out.append((float(np.mean(xs)), float(np.mean(ys)), len(ys)))
    return out
def glyph_offsets(a, b):
    A, B = comps(a), comps(b)
    if not A or not B: return None
    free = list(range(len(B))); offs = []
    for ax, ay, aa in A:
        if not free: break
        j = min(free, key=lambda k: (B[k][0]-ax)**2 + (B[k][1]-ay)**2); free.remove(j)
        offs.append((B[j][0]-ax, B[j][1]-ay))
    o = np.array(offs); d = np.hypot(o[:,0], o[:,1])
    return dict(glyphs=(len(A), len(B)), dx_mean=round(float(o[:,0].mean()),2), dy_mean=round(float(o[:,1].mean()),2), max_px=round(float(d.max()),2), p95_px=round(float(np.percentile(d,95)),2), median_px=round(float(np.median(d)),2))
def colour(a, b):
    if a.shape != b.shape: return dict(error=f'shape {a.shape} vs {b.shape}')
    g = np.abs(np.gradient(a.mean(axis=2), axis=0)) + np.abs(np.gradient(a.mean(axis=2), axis=1))
    flat = g < 0.5
    d = b - a
    return dict(mean_signed_rgb=[round(float(x),2) for x in d.reshape(-1,3).mean(0)], flat_signed_rgb=[round(float(x),2) for x in d[flat].mean(0)] if flat.sum() else None,
                mean_abs=round(float(np.abs(d).mean()),2), flat_max_abs=int(np.abs(d[flat]).max()) if flat.sum() else None, flat_px=int(flat.sum()))
SR = 48000
def audio(mp4):
    x = np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',mp4,'-vn','-ac','2','-ar',str(SR),'-f','f32le','-']), dtype='<f4').astype(np.float64).reshape(-1,2).mean(1)
    return x
def goertzel(x, f):
    n = len(x); k = np.arange(n); w = np.hanning(n); return abs(np.sum(x*w*np.exp(-2j*np.pi*f*k/SR)))*2/np.sum(w)
def onset(x, f, win=240, thr=0.25, t0=0.0, t1=None):
    """First time (s) the amplitude at f reaches thr of its maximum in [t0,t1], linear interpolation between 5 ms hops."""
    hop = 240; ts = []; am = []
    for s in range(int(t0*SR), int((t1 or len(x)/SR)*SR)-win, hop): ts.append(s/SR + win/2/SR); am.append(goertzel(x[s:s+win], f))
    am = np.array(am); ts = np.array(ts); lvl = thr*am.max()
    i = int(np.argmax(am >= lvl)); 
    if i == 0: return float(ts[0]), float(am.max())
    return float(ts[i-1] + (lvl-am[i-1])/(am[i]-am[i-1])*(ts[i]-ts[i-1])), float(am.max())
def audio_report(mp4):
    x = audio(mp4)
    pip, pamp = onset(x, 2000, win=96, thr=0.5, t0=0.5, t1=2.0)   # pip is 0.04 s at 2 kHz from 1.000 s; window centred => crossing at start + win/2... see note
    mus, mamp = onset(x, 1000, win=240, thr=0.5, t0=0.0, t1=1.2)
    return dict(duration=round(len(x)/SR,3), pip_onset_s=round(pip,4), pip_amp=round(pamp,3), music_1k_onset_s=round(mus,4), music_amp=round(mamp,3))
ref = {}
res = {}
for tag in ('16x9', '9x16'):
    r = {}
    cs = f'{D}/chromium/still-{tag}.png'; cv = f'{D}/chromium/export-{tag}.mp4'
    if not os.path.exists(cs): continue
    ref[tag] = dict(still=png(cs), frame=frame(cv), audio=audio_report(cv))
    r['chromium'] = dict(audio=ref[tag]['audio'])
    for e in engines:
        es = f'{D}/{e}/still-{tag}.png'; ev = f'{D}/{e}/export-{tag}.mp4'; o = {}
        if os.path.exists(es):
            s = png(es); o['still_text'] = glyph_offsets(ref[tag]['still'], s); o['still_colour'] = colour(ref[tag]['still'], s)
        else: o['still'] = 'missing'
        if os.path.exists(ev):
            f = frame(ev); o['video_frame_text'] = glyph_offsets(ref[tag]['frame'], f); o['video_frame_colour'] = colour(ref[tag]['frame'], f)
            o['audio'] = audio_report(ev)
            o['audio_offset_vs_chromium_ms'] = {k: round((o['audio'][k]-ref[tag]['audio'][k])*1000,1) for k in ('pip_onset_s','music_1k_onset_s')}
        else: o['video'] = 'missing'
        r[e] = o
    res[tag] = r
print(json.dumps(res, indent=1))
json.dump(res, open(f'{D}/compare.json', 'w'), indent=1)
