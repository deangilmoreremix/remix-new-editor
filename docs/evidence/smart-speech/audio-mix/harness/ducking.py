#!/usr/bin/env python3
"""Music level per time window in two exported MP4s: music alone, and music with the app's ducking (windows = measured speech).
Usage: ducking.py <music_plain.mp4> <music_ducked.mp4> <out.txt>"""
import subprocess, sys, json
import numpy as np
SR = 48000
def pcm(p):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-vn', '-af', 'pan=mono|c0=0.5*c0+0.5*c1', '-f', 'f32le', '-ar', str(SR), '-'], capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32)
a, b = pcm(sys.argv[1]), pcm(sys.argv[2])
rms = lambda x, s, e: 20 * np.log10(max(float(np.sqrt(np.mean(x[int(s * SR):int(e * SR)] ** 2))), 1e-9))
wins = json.loads(sys.argv[4]) if len(sys.argv) > 4 else []
rows = [('before speech (music alone)', 0.0, 0.4), ('speech 1, middle', 1.5, 4.0), ('release after speech 1', 4.75, 5.15), ('pause (music restored)', 5.5, 7.0), ('attack before speech 2', 7.15, 7.25), ('speech 2, middle', 8.0, 10.0), ('after speech 2 (restored)', 11.2, 12.0)]
out = ['Music level (dBFS RMS) per window, extracted from exported MP4 audio. Plain = no ducking; Ducked = ducking on (depth 0.7 = -10.5 dB, fade down 0.1 s, fade back 0.4 s).',
       'Speech windows come from the narration measured in the browser: 0.9-4.75 s and 7.25-10.55 s.', '%-32s %8s %8s %8s' % ('window', 'plain', 'ducked', 'change')]
for name, s, e in rows:
    p, d = rms(a, s, e), rms(b, s, e)
    out.append('%-32s %8.1f %8.1f %+8.1f dB   (%.2f-%.2f s)' % (name, p, d, d - p, s, e))
open(sys.argv[3], 'w').write('\n'.join(out) + '\n'); print('\n'.join(out))
