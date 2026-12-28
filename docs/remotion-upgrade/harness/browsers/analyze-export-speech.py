#!/usr/bin/env python3
"""Usage: analyze-export-speech.py <dir with exp-mix exp-music exp-voice> <audioDir>
Compares the EXPORTED audio of audio-export-speech.mjs with an independent expectation computed from the spec
(linear fades, loop, duck 0.3 / attack 0.3 / release 0.6), not from the product's own gain functions.
Real speech (eSpeak) + a real music loop. Prints dB and ms errors."""
import sys, subprocess, json, numpy as np
D, A = sys.argv[1], sys.argv[2]
SR = 48000
def load(p, mono=False):
    # stereo f32, then a plain channel average (ffmpeg's own stereo->mono downmix would add 3 dB)
    if mono: return np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',p,'-vn','-ac','1','-ar',str(SR),'-f','f32le','-']), dtype='<f4').astype(np.float64)  # mono sources: no upmix -3 dB
    x = np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',p,'-vn','-ac','2','-ar',str(SR),'-f','f32le','-']), dtype='<f4').astype(np.float64).reshape(-1,2)
    return x.mean(1)
music = load(f'{A}/music.wav', True); voice = load(f'{A}/vo.wav', True)
N = 12*SR
t = np.arange(N)/SR
def tri(x): return np.clip(x, 0, 1)
g_m_nd = 0.8*tri(t/1.5)*tri((12.0-t)/1.5)
g_v = tri((t-3.0)/0.5)*tri((9.0-t)/1.0)*((t>=3.0)&(t<9.0))
# duck: 1 -> 0.3 over 2.7..3.0, 0.3 -> 1 over 9.0..9.6
duck = np.where(t<3.0, 1-0.7*tri((t-2.7)/0.3), np.where(t<9.0, 0.3, 0.3+0.7*tri((t-9.0)/0.6)))
src_m = np.tile(music, 4)[:N]
src_v = np.zeros(N); n = min(len(voice), 6*SR); src_v[3*SR:3*SR+n] = voice[:n]
ex = {k: load(f'{D}/exp-{k}/export.mp4')[:N] for k in ('mix','music','voice')}
def win_rms(x, w): n=len(x)//w; return np.sqrt((x[:n*w].reshape(n,w)**2).mean(1))
def db(x): return 20*np.log10(np.maximum(x,1e-9))
W = 1000
print('lengths (s):', {k: round(len(v)/SR,3) for k,v in ex.items()})
def lag(a, b, maxms=200):
    m = int(maxms*SR/1000); n = len(a)
    fa = np.fft.rfft(a, 2*n); fb = np.fft.rfft(b, 2*n); c = np.fft.irfft(fa*np.conj(fb))
    c = np.concatenate([c[-m:], c[:m+1]]); return (np.argmax(c)-m)/SR*1000
# 1. alignment of content (sample accurate cross-correlation of export vs source*expected gain)
for k, ref in (('music', src_m*g_m_nd), ('voice', src_v*g_v)):
    print(f'{k}: content lag export vs expected (ms): {lag(ex[k], ref):+.2f}')
# 2. gain curve measured as windowed RMS ratio export/source, vs expected gain
def gain_report(name, x, src, g_exp, lo=0.02):
    ge = win_rms(src*g_exp, W); s = win_rms(src, W); e = win_rms(x, W)
    ok = (s > 1e-3) & (ge > lo*s)
    err = db(e[ok]) - db(ge[ok]); tt = (np.arange(len(e))*W/SR)[ok]
    print(f'{name}: windows {ok.sum()}, dB error mean {err.mean():+.2f} max|.| {np.abs(err).max():.2f} at t={tt[np.abs(err).argmax()]:.2f}s, rms {np.sqrt((err**2).mean()):.2f}')
    return err, tt
gain_report('music only (fade in/out, loop)', ex['music'], src_m, g_m_nd)
gain_report('music only, gain >= 10 % of plateau', ex['music'], src_m, g_m_nd, 0.1*0.8/0.02*0.02)
gain_report('voice only (fade in/out)', ex['voice'], src_v, g_v)
gain_report('voice only, gain >= 10 %', ex['voice'], src_v, g_v, 0.1)
# 3. duck: music inside the mix = mix - voice-only export (the mix is a linear sum)
mus_in_mix = ex['mix'] - ex['voice']
gain_report('music in mix (duck + fades)', mus_in_mix, src_m, g_m_nd*duck)
# duck depth in dB over the plateau 3.3..8.7 s: mean ratio of music-in-mix to music-only export
a, b = int(3.3*SR), int(8.7*SR)
depth = db(np.sqrt((mus_in_mix[a:b]**2).mean())) - db(np.sqrt((ex['music'][a:b]**2).mean()))
print(f'duck depth plateau 3.3-8.7 s: {depth:+.2f} dB (expected {20*np.log10(0.3):+.2f}); recovery 10.0-10.4 s ratio dB:',
      f"{db(np.sqrt((mus_in_mix[int(10.0*SR):int(10.4*SR)]**2).mean())) - db(np.sqrt((ex['music'][int(10.0*SR):int(10.4*SR)]**2).mean())):+.2f}")
# duck ramp timing: gain ratio in 20 ms windows, find the 50 % crossing between 1 and 0.3
w = 960
r = win_rms(mus_in_mix, w) / np.maximum(win_rms(ex['music'], w), 1e-9); tt = np.arange(len(r))*w/SR
def cross(lo_t, hi_t, level):
    m = (tt>=lo_t)&(tt<=hi_t); x = tt[m]; y = r[m]
    for i in range(1,len(y)):
        if (y[i-1]-level)*(y[i]-level) <= 0 and y[i]!=y[i-1]: return x[i-1]+(level-y[i-1])/(y[i]-y[i-1])*(x[i]-x[i-1])
    return float('nan')
mid = 0.65
print(f'duck attack mid-crossing: {cross(2.4,3.3,mid):.3f} s (expected 2.857 s); release mid-crossing: {cross(8.8,9.9,mid):.3f} s (expected 9.300 s?)')
# 4. fade timing: shift minimising the music-only gain error
ge = lambda d: np.interp(t-d, t, g_m_nd)
best = None
for d in np.arange(-0.1, 0.1001, 0.002):
    gw = win_rms(src_m*ge(d), W); s=win_rms(src_m,W); e=win_rms(ex['music'],W); ok=(s>1e-3)&(gw>0.02*s)
    err = np.sqrt(((db(e[ok])-db(gw[ok]))**2).mean())
    if best is None or err<best[1]: best=(d,err)
print(f'music best time shift of expected fade curve: {best[0]*1000:+.0f} ms (rms dB err {best[1]:.2f})')
# 5. loop seam: export vs expected waveform in +-10 ms around 4.0 and 8.0 s and max |sample step| there vs the source's own largest step
ref = src_m*g_m_nd
for s_ in (4.0, 8.0):
    a, b = int((s_-0.01)*SR), int((s_+0.01)*SR)
    d = ex['music'][a:b]-ref[a:b]
    print(f'loop seam {s_:.0f} s: max |export-expected| {np.abs(d).max():.4f} (signal peak {np.abs(ref[a:b]).max():.3f}), export max step {np.abs(np.diff(ex["music"][a:b])).max():.4f}, expected max step {np.abs(np.diff(ref[a:b])).max():.4f}')
print('music-only total waveform error: rms', np.sqrt(((ex['music']-ref)**2).mean()).round(5), 'vs ref rms', np.sqrt((ref**2).mean()).round(5), 'SNR dB', round(db(np.sqrt((ref**2).mean()))-db(np.sqrt(((ex['music']-ref)**2).mean())),1))
refv = src_v*g_v
print('voice-only total waveform error: SNR dB', round(db(np.sqrt((refv**2).mean()))-db(np.sqrt(((ex['voice']-refv)**2).mean())),1))
# 6. loop passes: best integer sample shift of the export against the expected waveform per window (0 = every pass of the loop starts on its sample)
x = ex['music']
for a_, b_ in ((0.2,2),(2.2,3.8),(4.2,5.8),(6.2,7.8),(8.2,9.8),(10.2,11.8)):
    sl = slice(int(a_*SR), int(b_*SR))
    k = min(range(-60,61), key=lambda k: np.sum((np.roll(x,-k)[sl]-ref[sl])**2))
    print(f'music window {a_}-{b_} s: best sample shift {k} ({k/48:.2f} ms)')
base = [np.abs(x[int((c-.01)*SR):int((c+.01)*SR)]-ref[int((c-.01)*SR):int((c+.01)*SR)]).max() for c in (2.5,3.0,5.0,6.0,7.0,9.0,10.0)]
print('non-seam 20 ms windows max |export-expected|: min %.3f max %.3f (AAC + per-frame gain steps)' % (min(base), max(base)))
