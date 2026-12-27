#!/usr/bin/env python3
"""Usage: analyze-live-audio.py <dir>  (dir has live-recording.wav, export.mp4, gains.json from live-audio.mjs)
Compares, per 100 ms window: the product's own gain curve (trackGainAt incl. fade, loop window, volume, ducking), the audio the live Player
actually sent to the PulseAudio null sink (recorded with parec), and the audio decoded from the exported MP4. Amplitudes come from a Goertzel filter."""
import json, subprocess, sys, numpy as np
D = sys.argv[1]
SR = 48000

def load(path, extra=()):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, *extra, '-af', 'pan=mono|c0=0.5*c0+0.5*c1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)

def goertzel_amp(x, f):
    n = len(x)
    if n == 0: return 0.0
    k = np.arange(n); w = np.hanning(n)
    e = np.exp(-2j * np.pi * f * k / SR)
    return float(2 * abs(np.sum(x * w * e)) / np.sum(w))

def env(x, t0, f, win, times):
    out = []
    for t in times:
        a = int(round((t0 + t - win / 2) * SR)); b = a + int(win * SR)
        out.append(goertzel_amp(x[max(a, 0):b], f) if a >= 0 and b <= len(x) else float('nan'))
    return np.array(out)

def onset(x, f, thr, step=0.002, start=0.0):
    w = int(0.01 * SR)
    for i in range(int(start * SR), len(x) - w, int(step * SR)):
        if goertzel_amp(x[i:i + w], f) > thr: return i / SR
    return None

g = json.load(open(f'{D}/gains.json')); FPS = g['fps']
gm = np.array(g['gains']['m']); gv = np.array(g['gains']['v'])
def gain_at(arr, t, win=0.0):
    # mean of the per-frame gain over the analysis window (a Goertzel window averages the ramp it spans)
    if win <= 0: return float(np.interp(t * FPS, np.arange(len(arr)), arr))
    ts = np.linspace(t - win / 2, t + win / 2, 25)
    return float(np.mean(np.interp(ts * FPS, np.arange(len(arr)), arr)))

import os
exp_ = load(f'{D}/export.mp4', ('-vn',))
EXPORT_ONLY = not os.path.exists(f'{D}/live-recording.wav')  # a browser run with no live recording: the 'live' columns then repeat the export
rec = exp_ if EXPORT_ONLY else load(f'{D}/live-recording.wav')
res = {}
# alignment: the voiceover file starts with a 2 kHz pip and the voiceover starts at 3.000 s of the video
def vo_onset(x):
    t = onset(x, 2000, 0.05)
    if t is not None: return t
    # the 40 ms sync pip was lost (the voice-over started a little late): align on the 400 Hz carrier, which starts 0.1 s into the file (amplitude AM'd, so a low threshold)
    t4 = onset(x, 400, 0.03, start=2.0)
    return None if t4 is None else t4 - 0.1
t_vo_rec = vo_onset(rec); t_vo_exp = vo_onset(exp_)
t0_rec = t_vo_rec - 3.0; t0_exp = t_vo_exp - 3.0
# T0=music: anchor on the MUSIC instead (the loop tone switches 1000 -> 1500 Hz at media 2.0 s). Needed after a main-thread stall: the voice-over then
# correctly joins mid-file (media ~0.3 s, the 2 kHz pip and the first carrier cycles are skipped) so the pip / carrier anchor above lands 0.2-0.3 s late.
if os.environ.get('T0') == 'music':
    def music_t0(x):
        t = onset(x, 1500, 0.1, start=2.0)
        return None if t is None else t - 2.0
    t0_rec = music_t0(rec); t0_exp = music_t0(exp_)
    t_vo_rec = t0_rec + 3.0; t_vo_exp = t0_exp + 3.0
res['alignment'] = {'voiceover pip onset in recording (s)': t_vo_rec, 'implied video t=0 in recording (s)': t0_rec, 'pip onset in export (s)': t_vo_exp, 'export offset vs 3.000 (ms)': (t_vo_exp - 3.0) * 1000}
# the first audible music sample: fade starts at gain 0, so use 1000 Hz amp > 0.01
t_m_rec = onset(rec, 1000, 0.01, start=max(t0_rec - 0.5, 0)); t_m_exp = onset(exp_, 1000, 0.01)
res['music first audible >0.01 amp (s after video t=0)'] = {'live': t_m_rec - t0_rec, 'export': t_m_exp - t0_exp, 'expected (gain*0.5>0.01)': float(next(i for i, v in enumerate(gm) if v * 0.5 > 0.01) / FPS)}

times = np.arange(0.05, 10.0, 0.1)
def music_amp(x, t0):
    a = env(x, t0, 1000, 0.1, times); b = env(x, t0, 1500, 0.1, times)
    return np.maximum(a, b), a, b
live_m, l1, l15 = music_amp(rec, t0_rec); exp_m, e1, e15 = music_amp(exp_, t0_exp)
expect_m = np.array([0.5 * gain_at(gm, t, 0.1) for t in times])
live_v = env(rec, t0_rec, 400, 0.25, times); exp_v = env(exp_, t0_exp, 400, 0.25, times)
# voiceover amplitude: file is 0.5*(0.55+0.45 sin(2pi 4t)) carrier; a 250 ms window spans exactly one AM period, so the carrier amp = 0.5*0.55*gain
expect_v = np.array([0.5 * 0.55 * gain_at(gv, t, 0.25) if 3.125 <= t <= 5.875 else 0.0 for t in times])

def stats(a, b, mask):
    d = (a - b)[mask]; return {'max_abs_err': float(np.nanmax(np.abs(d))), 'mean_abs_err': float(np.nanmean(np.abs(d))), 'rmse': float(np.sqrt(np.nanmean(d ** 2))), 'windows': int(mask.sum())}
mm = (times > 0.1) & (times < 9.95)
vm = (times >= 3.2) & (times <= 5.8)
res['music amplitude vs expected (0.1 s windows, full scale 0.4)'] = {'live': stats(live_m, expect_m, mm), 'export': stats(exp_m, expect_m, mm), 'live vs export': stats(live_m, exp_m, mm)}
res['voiceover 400 Hz amplitude vs expected (3.2-5.8 s)'] = {'live': stats(live_v, expect_v, vm), 'export': stats(exp_v, expect_v, vm), 'live vs export': stats(live_v, exp_v, vm)}
_d = np.abs(live_m - expect_m); _d[~mm] = 0
res['live music: 5 largest errors (t s, expected, live)'] = [[round(float(times[i]), 2), round(float(expect_m[i]), 3), round(float(live_m[i]), 3)] for i in np.argsort(-_d)[:5]]
# dropouts: runs of silence (10 ms RMS < 0.002) while the music should be audible (gain > 0.05) - an audible click/gap that window averages hide
def dropouts(x, t0):
    out = []; run = None
    for k in range(int(0.2 * 100), int(9.8 * 100)):
        i = int((t0 + k / 100) * SR); r = float(np.sqrt(np.mean(x[i:i + int(0.01 * SR)] ** 2)))
        if gm[min(int(k / 100 * FPS), len(gm) - 1)] > 0.05 and r < 0.002:
            run = [k / 100, k / 100 + 0.01] if run is None else [run[0], k / 100 + 0.01]
        elif run: out.append(run); run = None
    return [[round(a, 2), round(b - a, 2)] for a, b in out]
res['dropouts (start s, length s) while music should be audible'] = {'live': dropouts(rec, t0_rec), 'export': dropouts(exp_, t0_exp)}
res['correlation music live/export/expected'] = {'live~expected': float(np.corrcoef(live_m[mm], expect_m[mm])[0, 1]), 'export~expected': float(np.corrcoef(exp_m[mm], expect_m[mm])[0, 1])}

# loop passes: dominant tone per window (1000 vs 1500) must flip at 2, 4, 6, 8 s
def flips(a, b):
    dom = np.where(np.maximum(a, b) < 0.01, 0, np.where(a > b, 1, 2)); out = []
    for i in range(1, len(dom)):
        if dom[i] and dom[i - 1] and dom[i] != dom[i - 1]: out.append(round(float(times[i] - 0.05), 2))
    return out
res['loop tone switches (s, window edge; expected 2, 4, 6, 8)'] = {'live': flips(l1, l15), 'export': flips(e1, e15)}

# fade in / out shape: time to cross 10% and 90% of the plateau (gain 0.8 -> amp 0.4) on the ramps
def cross(a, level, rising):
    idx = [i for i in range(len(a)) if (a[i] >= level if rising else a[i] <= level)]
    return None if not idx else float(times[idx[0]])
fadeout_region = times >= 8.0
res['fade-in 10%->90% of 0.4 (s)'] = {'live': [cross(live_m, 0.04, True) - t0_rec * 0, cross(live_m, 0.36, True)], 'export': [cross(exp_m, 0.04, True), cross(exp_m, 0.36, True)], 'expected (linear 0->1.5 s)': [0.15, 1.35]}
def cross_out(a, level):
    for i in range(len(a)):
        if times[i] > 8.0 and a[i] <= level: return float(times[i])
res['fade-out 90%->10% of 0.4 (s)'] = {'live': [cross_out(live_m, 0.36), cross_out(live_m, 0.04)], 'export': [cross_out(exp_m, 0.36), cross_out(exp_m, 0.04)], 'expected (linear 8.5->10 s)': [8.65, 9.85]}

# ducking: music level just before the duck, in the ducked plateau, and after release
def avg(a, lo, hi): return float(np.nanmean(a[(times >= lo) & (times <= hi)]))
def duck_row(a, label):
    pre, plateau, post = avg(a, 2.0, 2.5), avg(a, 3.2, 5.8), avg(a, 6.8, 7.8)
    return {label + ' music 2.0-2.5 s (pre-duck)': pre, label + ' music 3.2-5.8 s (ducked)': plateau, label + ' music 6.8-7.8 s (after release)': post, label + ' depth ducked/pre': plateau / pre, label + ' recovery post/pre': post / pre}
res['ducking (expected ducked/pre 0.30, music 0.4 -> 0.12)'] = {**duck_row(live_m, 'live'), **duck_row(exp_m, 'export')}
# duck attack: expected gain reaches 0.3 of full by 3.0 (attack 0.3 s from 2.7) and returns to 1 by 6.6
def t_cross(a, level, rising, lo, hi):
    for i in range(len(a)):
        if lo <= times[i] <= hi and ((a[i] >= level) if rising else (a[i] <= level)): return float(times[i])
res['duck ramp times (s): music <=0.2 (mid ramp down 2.7-3.0), >=0.2 (mid ramp up 6.0-6.6)'] = {'live': [t_cross(live_m, 0.2, False, 2.5, 3.3), t_cross(live_m, 0.2, True, 6.0, 7.0)], 'export': [t_cross(exp_m, 0.2, False, 2.5, 3.3), t_cross(exp_m, 0.2, True, 6.0, 7.0)], 'expected': [2.85 - 0.0, 6.3]}
res['voiceover fade-out (0.3 s before 6.0 s): live/export amp at 5.5 / 5.9'] = {'live': [float(np.interp(5.5, times, live_v)), float(np.interp(5.9, times, live_v))], 'export': [float(np.interp(5.5, times, exp_v)), float(np.interp(5.9, times, exp_v))], 'expected': [0.5 * 0.55, 0.5 * 0.55 * gain_at(gv, 5.9)]}
res['silence checks'] = {'live rms before the click (first 1.0 s)': float(np.sqrt(np.mean(rec[:SR] ** 2))), 'live tail after 10.5 s video': float(np.sqrt(np.mean(rec[int((t0_rec + 10.5) * SR):int((t0_rec + 12) * SR)] ** 2)))}
# gain-change lag: shift the analysis clock to find where the measured envelope best matches the expected one (negative = measured envelope is LATE)
def best_shift(x, t0):
    best = None
    for d in np.arange(-0.30, 0.301, 0.01):
        m = music_amp(x, t0 + d)[0]
        e = float(np.sqrt(np.nanmean((m - expect_m)[mm] ** 2)))
        if best is None or e < best[1]: best = (round(float(d), 2), e)
    return {'best clock shift (s)': best[0], 'rmse at best shift': best[1]}
res['gain envelope timing: shift that best matches the product gain curve'] = {'live': best_shift(rec, t0_rec), 'export': best_shift(exp_, t0_exp)}
# table every 0.5 s
tbl = []
for t in np.arange(0.25, 10.0, 0.5):
    i = int(round((t - 0.05) / 0.1))
    tbl.append({'t': round(float(t), 2), 'expected music': round(float(expect_m[i]), 3), 'live music': round(float(live_m[i]), 3), 'export music': round(float(exp_m[i]), 3), 'expected voice': round(float(expect_v[i]), 3), 'live voice': round(float(live_v[i]), 3), 'export voice': round(float(exp_v[i]), 3)})
res['table'] = tbl
json.dump(res, open(f'{D}/analysis.json', 'w'), indent=1)
for k, v in res.items():
    if k == 'table':
        print('t    exp_m  live_m exp_m  | exp_v  live_v exp_v')
        for r in v: print(f"{r['t']:5} {r['expected music']:.3f} {r['live music']:.3f} {r['export music']:.3f} | {r['expected voice']:.3f} {r['live voice']:.3f} {r['export voice']:.3f}")
    else: print(k, json.dumps(v))
