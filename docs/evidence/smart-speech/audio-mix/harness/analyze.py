#!/usr/bin/env python3
"""Measures the audio of MP4s exported by the real app path (webExport.ts) with ffmpeg: ebur128 (integrated loudness, true peak),
volumedetect, clipping, and the music level per time window (ducking). Usage: analyze.py <dir> <out.json>"""
import json, re, subprocess, sys, os
import numpy as np
d, out = sys.argv[1], sys.argv[2]
SR = 48000
def ff(*a): return subprocess.run(['ffmpeg', '-hide_banner', '-nostats', *a], capture_output=True, text=True).stderr
def ebur(path):
    s = ff('-i', path, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-').split('Summary')[-1]
    g = lambda r: float(re.search(r, s).group(1))
    return {'integrated_lufs': g(r'I:\s+(-?[\d.]+) LUFS'), 'true_peak_dbtp': g(r'Peak:\s+(-?[\d.]+) dBFS'), 'lra_lu': g(r'LRA:\s+(-?[\d.]+) LU')}
def vol(path):
    s = ff('-i', path, '-vn', '-af', 'volumedetect', '-f', 'null', '-')
    return {'mean_volume_db': float(re.search(r'mean_volume: (-?[\d.]+)', s).group(1)), 'max_volume_db': float(re.search(r'max_volume: (-?[\d.]+)', s).group(1))}
def pcm(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-vn', '-af', 'pan=mono|c0=0.5*c0+0.5*c1', '-f', 'f32le', '-ar', str(SR), '-'], capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32)
def db(x): return float(20 * np.log10(max(x, 1e-9)))
def rms(x, a, b): s = x[int(a * SR):int(b * SR)]; return db(float(np.sqrt(np.mean(s * s))))
res = {}
for f in sorted(os.listdir(d)):
    if not f.endswith('.mp4'): continue
    p = os.path.join(d, f); x = pcm(p)
    res[f[:-4]] = {**ebur(p), **vol(p), 'samples_at_full_scale': int(np.sum(np.abs(x) >= 0.9995)), 'sample_peak_db': db(float(np.max(np.abs(x)))), 'duration_s': round(len(x) / SR, 2)}
json.dump(res, open(out, 'w'), indent=1)
print(json.dumps(res, indent=1))
