"""Audio probes for the vlayers export checks. Usage:
  vl-audio.py freq   <mp4> <t0> <t1> <hz,hz,...>   -> JSON {hz: relative energy} (Goertzel, mono 44.1 kHz)
  vl-audio.py clicks <mp4>                          -> JSON list of times (s) of 3 kHz click bursts
"""
import json, subprocess, sys
import numpy as np

def pcm(mp4, t0=None, t1=None):
    cmd = ['ffmpeg', '-v', 'error']
    if t0 is not None: cmd += ['-ss', str(t0), '-t', str(t1 - t0)]
    cmd += ['-i', mp4, '-vn', '-ac', '1', '-ar', '44100', '-f', 's16le', '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.int16).astype(np.float64) / 32768.0

mode, mp4 = sys.argv[1], sys.argv[2]
if mode == 'freq':
    t0, t1 = float(sys.argv[3]), float(sys.argv[4])
    x = pcm(mp4, t0, t1)
    if len(x) == 0:
        print(json.dumps({'error': 'no audio'})); sys.exit(0)
    win = x * np.hanning(len(x))
    spec = np.abs(np.fft.rfft(win)) / len(x)
    freqs = np.fft.rfftfreq(len(x), 1 / 44100)
    total = float(spec[(freqs > 100) & (freqs < 6000)].max()) or 1e-9
    out = {}
    for hz in [float(h) for h in sys.argv[5].split(',')]:
        band = (freqs > hz * 0.97) & (freqs < hz * 1.03)
        out[str(hz)] = round(float(spec[band].max()) / total, 3)
    peak = float(freqs[(freqs > 100) & (freqs < 6000)][np.argmax(spec[(freqs > 100) & (freqs < 6000)])])
    print(json.dumps({'relative': out, 'peakHz': round(peak, 1), 'rms': round(float(np.sqrt((x ** 2).mean())), 4)}))
else:
    x = pcm(mp4)
    sr = 44100
    n = sr // 100  # 10 ms hops
    from numpy.fft import rfft, rfftfreq
    freqs = rfftfreq(n, 1 / sr)
    band = (freqs > 2700) & (freqs < 3300)
    e = []
    for i in range(0, len(x) - n, n):
        s = np.abs(rfft(x[i:i + n] * np.hanning(n)))
        e.append(s[band].max() / (s[(freqs > 100) & (freqs < 2000)].max() + 1e-9))
    e = np.array(e)
    hit = e > 0.5
    times, i = [], 0
    while i < len(hit):
        if hit[i]:
            j = i
            while j < len(hit) and hit[j]: j += 1
            times.append(round((i + (j - i) / 2) * 0.01, 2)); i = j
        else: i += 1
    print(json.dumps(times))
