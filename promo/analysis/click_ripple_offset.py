#!/usr/bin/env python3
"""Measure the offset between recorded click timestamps (public/tour/<k>.json events) and the frame where the click ripple first appears in public/tour/<k>.mp4.
The recorder stamps an event just before page.mouse.click; the picture shows the lime ring on mousedown. Output: per-click (event t, ring-first-frame t, delta)."""
import json, subprocess, sys, numpy as np
keys = sys.argv[1:] or ['video', 'image', 'commercial', 'character', 'cinema']
allv = []
for k in keys:
    d = json.load(open(f'public/tour/{k}.json'))
    for e in d['events']:
        if e['kind'] != 'click' or 'x' not in e: continue
        t, x, y = e['t'], e['x'], e['y']
        x0, y0 = max(0, x - 60), max(0, y - 60)
        t0 = max(0, t - 0.8)
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{t0:.3f}', '-i', f'public/tour/{k}.mp4', '-frames:v', '48', '-vf', f'crop=120:120:{x0}:{y0}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
        fr = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 120, 120, 3).astype(int)
        sc = [int(((f[:, :, 0] > 120) & (f[:, :, 1] > 140) & (f[:, :, 2] < 90) & (f[:, :, 1] > f[:, :, 2] + 80)).sum()) for f in fr]
        base = np.median(sc[:3]) if sc else 0
        # ring = the first frame whose lime count rises well above the pre-click baseline
        first = next((i for i, v in enumerate(sc) if v > base + 25), None)
        if first is None: print(k, t, 'no ring found'); continue
        tr = t0 + first / 30
        allv.append(tr - t)
        print(k, 'event', t, 'ring', round(tr, 2), 'delta', round(tr - t, 2))
if allv: print('median delta s', round(float(np.median(allv)), 3), 'frames', round(float(np.median(allv)) * 30, 1), 'n', len(allv))
