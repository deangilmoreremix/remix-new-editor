#!/usr/bin/env python3
"""Cross-correlate the SFX of the V4 / V5 no-music renders against the intended pin table.
The table is rebuilt here from src/tour-data.json with the same formulas as src/V4Social.tsx / src/V5Tour.tsx (beatF grid, sfx pin = peak target - peak lag - 1.28 f).
Reported error = (measured offset of the SFX waveform in the render) - 1.28 f encoder delay; |error| <= 3 f passes (final-review A3).
Usage (from promo/): python3 analysis/verify_sync_tour.py v4|v5"""
import json, math, subprocess, sys
import numpy as np
from scipy.signal import fftconvolve

SR = 48000; FPS = 30
BEAT = 0.4917954637470821
beatF = lambda n: round(n * BEAT * FPS)
OFF = 1.28
PEAK = {'transition-soft.mp3': 13.6, 'keyboard.mp3': 0, 'swoosh-quick.mp3': 10.1, 'click-camera.mp3': 5.8, 'impact-cine.mp3': 19, 'sparkle.mp3': 44.3,
        'riser-cine.mp3': 35}
sf = lambda target, lag: max(0, round(target - lag - OFF))
data = json.load(open('src/tour-data.json'))

def dec(path, t=None):
    cmd = ['ffmpeg', '-v', 'error', '-i', path] + (['-t', str(t)] if t else []) + ['-ac', '1', '-ar', str(SR), '-f', 'f32le', '-']
    return np.frombuffer(subprocess.run(cmd, capture_output=True).stdout, dtype=np.float32)

def v4():
    clips = [('video', 12.0, 6), ('video', 19.0, 6), ('commercial', 3.2, 6), ('storyboard', 0.9, 6), ('edit', 0.5, 6)]
    OPEN = 4; sfx = [dict(f=sf(14, 13.6), src='transition-soft.mp3', vol=0.55, dur=120, tgt=14)]
    at = beatF(OPEN); cum = OPEN
    for rec, t0, beats in clips:
        ln = beatF(cum + beats) - beatF(cum)
        sfx.append(dict(f=sf(at + 6, 10.1), src='swoosh-quick.mp3', vol=0.5, dur=60, tgt=at + 6))
        for e in data[rec]['events']:
            lf = round((e['t'] - t0) * FPS)
            if lf < 0 or lf >= ln: continue
            if e['kind'] == 'click': sfx.append(dict(f=sf(at + lf, 5.8), src='click-camera.mp3', vol=0.35, dur=40, tgt=at + lf))
        at += ln; cum += beats
    total = beatF(OPEN + sum(c[2] for c in clips) + 6)
    sfx.append(dict(f=sf(at + 14, 19), src='impact-cine.mp3', vol=0.6, dur=90, tgt=at + 14))
    return sfx

def v5():
    order = ['video', 'image', 'cinema', 'character', 'commercial', 'avatar', 'lipsync', 'upscale', 'edit', 'storyboard', 'templates', 'audio', 'videotools', 'effects']
    OPEN = beatF(8); TITLE = beatF(4)
    sfx = [dict(f=31, src='transition-soft.mp3', vol=0.55, dur=120, tgt=None)]  # V1 open cue, reused as-is
    at = OPEN
    for k in order:
        r = data[k]
        d = TITLE + beatF(math.ceil(round(r['duration'] * FPS) / beatF(1)))
        sfx.append(dict(f=sf(at + 6, 10.1), src='swoosh-quick.mp3', vol=0.5, dur=60, tgt=at + 6))
        for e in r['events']:
            ab = at + TITLE + round(e['t'] * FPS)
            if e['kind'] == 'click': sfx.append(dict(f=sf(ab, 5.8), src='click-camera.mp3', vol=0.35, dur=40, tgt=ab))
        at += d
    sfx.append(dict(f=at + 16, src='impact-cine.mp3', vol=0.6, dur=120, tgt=at + 35))  # lockup impact (V1 cue: pin 36 - 19 - 1.28 = 16 after the lockup start)
    return sfx

which = sys.argv[1]
sfx = v4() if which == 'v4' else v5()
path = f'out/{"v4-social" if which == "v4" else "v5-tour"}-nobgm.mp4' if which == 'v4' else 'out/v5-tour-nomusic.mp4'
nob = dec(path)
rows = []
for s in sfx:
    a = dec('public/audio/sfx/' + s['src'], t=s['dur'] / FPS) * s['vol']
    exp = int(s['f'] / FPS * SR)
    a = a[:max(1, len(nob) - exp)]  # a cue that runs past the end of the render is cut there
    lo = max(0, exp - 6000); hi = min(len(nob), exp + len(a) + 6000)
    c = fftconvolve(nob[lo:hi], a[::-1], mode='valid')
    k = int(np.argmax(np.abs(c)))
    # the SFX of different cues can overlap; the correlation peak search window is +-6000 samples (+-4 f) around the pin
    off = (lo + k - exp) / SR * FPS
    rows.append((s['src'], s['f'], round(off - OFF, 2)))
errs = [abs(r[2]) for r in rows]
print(which, 'cues', len(rows), 'max |err| f', max(errs), 'mean err', round(float(np.mean([r[2] for r in rows])), 2), 'over 3f:', [r for r in rows if abs(r[2]) > 3])
json.dump(rows, open(f'out/sync-{which}.json', 'w'))
