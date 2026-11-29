import sys, json, numpy as np
f = sys.argv[1]; d = json.load(open(f)); T = d["T"]; t0 = d["t0"]
kicks = np.array([h["t"] for h in d["hits"] if h["k"] == "kick"])
st = np.array([h["s"] for h in d["hits"] if h["k"] == "kick"])
strong = kicks[st >= np.percentile(st, 40)]
# iterative robust refit: use kicks within 35 ms of grid beats
for _ in range(4):
    n = np.round((strong - t0)/T); g = t0 + n*T; e = strong - g
    ok = np.abs(e) < 0.035
    A = np.vstack([n[ok], np.ones(ok.sum())]).T
    (T, t0), *_ = np.linalg.lstsq(A, strong[ok], rcond=None)
n = np.round((strong - t0)/T); e = strong - (t0 + n*T)
# only judge beats inside the steady region (where kicks exist)
first, last = int(n.min()), int(n.max())
grid = t0 + np.arange(first, last+1)*T
dmin = np.abs(grid[:, None] - strong[None, :]).min(axis=1)
match = float((dmin < 0.03).mean()); mabs = float(dmin[dmin < 0.06].mean()*1000)
ok = np.abs(e) < 0.035
slope = np.polyfit(strong[ok], e[ok], 1)[0] * (strong[ok].max() - strong[ok].min()) * 1000
print(f"{d['file']}: BPM {60/T:.3f} t0 {t0:.4f} T {T:.5f} | kick grid beats {first}..{last} match(±30ms) {match:.3f} mean_abs {mabs:.1f}ms drift {slope:.1f}ms resid_max {np.abs(e[ok]).max()*1000:.1f}ms")
d["refined"] = {"bpm": 60/T, "t0": float(t0), "T": float(T), "steady_first_beat_index": first, "steady_last_beat_index": last, "match_30ms": match, "mean_abs_ms": mabs, "drift_ms": float(slope)}
json.dump(d, open(f, "w"), indent=1)
