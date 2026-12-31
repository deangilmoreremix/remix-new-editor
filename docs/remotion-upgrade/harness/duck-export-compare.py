"""Usage: python3 duck-export-compare.py <dir>   (dir has duck-export.mp4, duck-export-plan.json, duck-envelope-0ms.json from duck.mjs)
Compares (1) the audio envelope decoded from the EXPORTED MP4 and (2) the audio the LIVE envelope engine actually played (audio-thread tap)
with the plan's per-frame gain (trackGainAt), in dB, with the best time lag searched in 1 ms steps."""
import json, subprocess, sys, math
import numpy as np
d = sys.argv[1]
plan = json.load(open(f'{d}/duck-export-plan.json')); fps = plan['fps']; g = np.array(plan['gains'])
import os
MODEL = os.environ.get('PLAN_MODEL', 'linear')  # linear: setValueCurveAtTime between per-frame samples; hold: each frame's gain held for the whole frame (zero-order hold)
def planAt(t):
    if MODEL == 'hold': return g[np.clip(np.floor(t * fps + 1e-9).astype(int), 0, len(g) - 1)]
    return np.interp(t, np.arange(len(g)) / fps, g)
def db(x): return 20 * np.log10(np.maximum(x, 1e-6))
# ---- exported MP4 audio ----
sr = 48000
pcm = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{d}/duck-export.mp4', '-vn', '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, dtype=np.float32)
def lockin(x, t0, t1):
    n = np.arange(int(t0 * sr), int(t1 * sr)); seg = x[n]
    if len(seg) < 10: return 0.0
    w = np.hanning(len(seg)); ph = 2 * np.pi * 440 * n / sr
    return 2 * math.hypot((seg * w * np.sin(ph)).sum(), (seg * w * np.cos(ph)).sum()) / w.sum()
def hannPlan(t0, t1, lag):
    tt = np.linspace(t0, t1, 400); w = np.hanning(400)
    return float((planAt(tt - lag) * w).sum() / w.sum())
W = 4 / fps  # 133 ms analysis window (~59 periods of 440 Hz)
centers = np.arange(0.4, 9.4, 1 / fps)
steady = np.median([lockin(pcm, c - W / 2, c + W / 2) for c in np.arange(1.0, 3.0, 0.1)])
exp_env = np.array([lockin(pcm, c - W / 2, c + W / 2) / steady for c in centers])
def err_for(env, lag, mask):
    p = np.array([hannPlan(c - W / 2, c + W / 2, lag) for c in centers])
    sel = mask & (p > 0.2) & (env > 0.05)
    e = db(env[sel]) - db(p[sel])
    return e, sel
best = None
for lag_ms in range(-120, 121, 1):
    e, _ = err_for(exp_env, lag_ms / 1000, np.ones(len(centers), bool))
    s = float(np.sqrt((e ** 2).mean()))
    if best is None or s < best[0]: best = (s, lag_ms)
e0, sel0 = err_for(exp_env, 0.0, np.ones(len(centers), bool))
eb, selb = err_for(exp_env, best[1] / 1000, np.ones(len(centers), bool))
out = {'export': {'steadyAmplitude': round(float(steady), 4), 'bestLagMs': best[1], 'rmsErrDbAtBestLag': round(best[0], 3), 'maxAbsErrDbAtLag0': round(float(np.abs(e0).max()), 3), 'maxAbsErrDbAtBestLag': round(float(np.abs(eb).max()), 3), 'framesCompared': int(selb.sum()), 'planMinGain': round(float(g.min()), 3)}}
# ---- live engine's played audio (duck.mjs tap, 50 ms bins of the 10 ms RMS) ----
try:
    L = json.load(open(f'{d}/duck-envelope-0ms.json'))['samples']
    t = np.array([s['t'] for s in L]); r = np.array([s['rms'] for s in L])
    lsteady = np.median(r[(t > 1) & (t < 3)])
    def livelevel(c, lag):  # Hann-weighted mean rms over the same 133 ms window the plan and the export are analysed with
        sel = (t >= c - W / 2) & (t < c + W / 2)
        if not sel.any(): return float('nan')
        w = np.hanning(sel.sum() + 2)[1:-1]
        return float((r[sel] * w).sum() / w.sum() / lsteady)
    lc = np.arange(0.5, 9.0, 1 / fps)
    bestL = None
    for off_ms in range(0, 160):
        o = off_ms / 1000
        lv = np.array([livelevel(c + o, 0) for c in lc]); p = np.array([hannPlan(c - W / 2, c + W / 2, 0) for c in lc])
        ok = ~np.isnan(lv) & (p > 0.2) & (lv > 0.05)
        if ok.sum() < 20: continue
        s = float(np.sqrt(((db(lv[ok]) - db(p[ok])) ** 2).mean()))
        if bestL is None or s < bestL[0]: bestL = (s, off_ms, float(np.abs(db(lv[ok]) - db(p[ok])).max()), int(ok.sum()))
    # live vs export directly: both on the plan's timeline (each shifted by its own best offset), same frames
    ev = np.array([hannPlan(c - W / 2, c + W / 2, 0) for c in lc])
    lv = np.array([livelevel(c + bestL[1] / 1000, 0) for c in lc])
    ex = np.interp(lc + 0.0, centers, exp_env, left=np.nan, right=np.nan)
    ok = ~np.isnan(lv) & ~np.isnan(ex) & (ex > 0.2) & (lv > 0.2)
    out['liveVsExport'] = {'framesCompared': int(ok.sum()), 'maxAbsDiffDb': round(float(np.abs(db(lv[ok]) - db(ex[ok])).max()), 3), 'rmsDiffDb': round(float(np.sqrt(((db(lv[ok]) - db(ex[ok])) ** 2).mean())), 3)}
    out['live'] = {'startOffsetMs(audio clock vs timeline)': bestL[1], 'rmsErrDb': round(bestL[0], 3), 'maxAbsErrDb': round(bestL[2], 3), 'framesCompared': bestL[3]}
except FileNotFoundError:
    pass
print(json.dumps(out, indent=1))
json.dump(out, open(f'{d}/duck-export-compare.json', 'w'), indent=1)
