import sys, json, numpy as np, librosa
from scipy.signal import butter, sosfilt
src, out = sys.argv[1], sys.argv[2]
y, sr = librosa.load(src, sr=22050, mono=True, duration=120)
# percussive component (hpss) for transient detection
yh, yp = librosa.effects.hpss(y)
tempo, beats = librosa.beat.beat_track(y=yp, sr=sr, tightness=400, units="time")
i = np.arange(len(beats)); A = np.vstack([i, np.ones_like(i)]).T
(T, t0), *_ = np.linalg.lstsq(A, beats, rcond=None)
bpm = 60.0 / T
res = beats - (t0 + i*T)
def band_env(y, lo, hi):
    sos = butter(4, [lo, hi], btype="band", fs=sr, output="sos")
    env = librosa.onset.onset_strength(y=sosfilt(sos, y), sr=sr, hop_length=128)
    return env, librosa.times_like(env, sr=sr, hop_length=128)
kick, tk = band_env(yp, 40, 160); sn_body, ts = band_env(yp, 150, 500); sn_hit, _ = band_env(yp, 1000, 3000); hat, th = band_env(yp, 6000, 10500)
def peaks(env, times, thr_pct):
    thr = np.percentile(env, thr_pct)
    pk = librosa.util.peak_pick(env, pre_max=6, post_max=6, pre_avg=12, post_avg=12, delta=thr*0.15, wait=12)
    return [(float(times[p]), float(env[p])) for p in pk if env[p] > thr]
hits = []
for t, s in peaks(kick, tk, 85): hits.append({"t": t, "s": s, "k": "kick"})
snr = np.minimum(sn_body/np.max(sn_body), sn_hit/np.max(sn_hit))
for t, s in peaks(snr, ts, 85): hits.append({"t": t, "s": s, "k": "snare"})
for t, s in peaks(hat, th, 80): hits.append({"t": t, "s": s, "k": "hihat"})
hits.sort(key=lambda h: h["t"])
# grid candidates 0.5x/1x/2x scored against kick+snare transients
trans = np.array([h["t"] for h in hits if h["k"] in ("kick", "snare")])
def score(Tc, t0c):
    n = int((len(y)/sr - t0c)/Tc); g = t0c + np.arange(n)*Tc
    d = np.abs(g[:, None] - trans[None, :]).min(axis=1)
    return {"T": Tc, "bpm": 60/Tc, "match": float((d < 0.04).mean()), "mean_abs_ms": float(np.mean(d[d < 0.06])*1000) if (d < 0.06).any() else 999, "n": n}
cands = {"0.5x": score(T*2, t0), "1x": score(T, t0), "2x": score(T/2, t0)}
win = max(cands.items(), key=lambda kv: kv[1]["match"] - kv[1]["mean_abs_ms"]/1000)
# drift: regress residual vs time
drift = float(np.polyfit(beats, res, 1)[0]) * (len(y)/sr) * 1000
# first-beat validity: kick/snare near t0
first_ok = bool(np.abs(trans - t0).min() < 0.04)
# RMS + sections
rms = librosa.feature.rms(y=y, hop_length=2048)[0]; tr = librosa.times_like(rms, sr=sr, hop_length=2048)
bars = []
bar = T*4
nb = int((len(y)/sr - t0)/bar)
for b in range(nb):
    m = (tr >= t0+b*bar) & (tr < t0+(b+1)*bar)
    bars.append(float(rms[m].mean()) if m.any() else 0.0)
bm = np.array(bars); hi = np.percentile(bm, 60)
sections = []; cur = None
for b, v in enumerate(bm):
    lvl = "high" if v >= hi else "low"
    if cur is None or cur["level"] != lvl: cur = {"level": lvl, "start_bar": b, "end_bar": b+1}; sections.append(cur)
    else: cur["end_bar"] = b+1
# top kick hits on integer beats = slam candidates
kicks = [h for h in hits if h["k"] == "kick"]
def beatno(t): return (t - t0)/T
for h in kicks: h["beat"] = round(beatno(h["t"]), 2)
top = sorted(kicks, key=lambda h: -h["s"])[:12]
json.dump({"file": src.split('/')[-1], "bpm": round(bpm, 3), "t0": round(float(t0), 4), "T": round(float(T), 5), "beats": [round(float(b), 4) for b in beats[:200]],
           "hits": hits[:600], "sections_by_bar": sections, "bar_rms": bars, "top_kick_candidates": top,
           "grid_drift": {"residual_max_ms": round(float(np.abs(res).max()*1000), 1), "drift_total_ms": round(drift, 2), "first_beat_valid": first_ok,
                          "candidates": cands, "winner": win[0]}}, open(out, "w"), indent=1)
print(src.split('/')[-1], "bpm", round(bpm,2), "t0", round(float(t0),4), "resid±ms", round(float(np.abs(res).max()*1000),1), "drift_ms", round(drift,1), "first_ok", first_ok)
for k, v in cands.items(): print("  ", k, "bpm", round(v["bpm"],1), "match", round(v["match"],3), "mean_abs_ms", round(v["mean_abs_ms"],1))
print("   winner", win[0], "| hits kick/snare/hat:", sum(h['k']=='kick' for h in hits), sum(h['k']=='snare' for h in hits), sum(h['k']=='hihat' for h in hits))
print("   sections:", [(s['level'], s['start_bar'], s['end_bar']) for s in sections][:12])
