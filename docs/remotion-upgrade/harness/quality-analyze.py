"""Measures real WCAG contrast from exported pixels. Usage: python3 quality-analyze.py <dir with quality.mjs output> <out.json>
For each clip (dark/busy) and variant (before/legacy/fixed): A = the real still, P = same still with only the text colour swapped (same scrim), so
a = (A-P).(T-Pc)/|T-Pc|^2 is the text coverage per pixel. Background = pixels with a<0.05 inside the text box (+margin); contrast = WCAG ratio
between the real text colour T and each background pixel as drawn (scrim included). Asserts the fix never lowers the contrast and legacy does."""
import json, sys, numpy as np
from PIL import Image
D, OUT = sys.argv[1], sys.argv[2]
def lin(c): c = c / 255.0; return np.where(c <= 0.03928, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def lum(rgb): l = lin(rgb); return 0.2126 * l[..., 0] + 0.7152 * l[..., 1] + 0.0722 * l[..., 2]
def hexrgb(h): return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)
res = {}; ok = True
for clip in ('dark', 'busy'):
    meta = json.load(open(f'{D}/{clip}.json')); res[clip] = {}
    for v in ('before', 'legacy', 'fixed'):
        T = hexrgb(meta[f'{v}-colour']); Pc = hexrgb('#ff00ff' if lum(T) < 0.3 else '#00ff00') if False else None
        # same rule the probe used: dark text -> magenta, light text -> lime (luminance of T < 0.3 in WCAG relative luminance terms differs slightly from the page's 0.3*255 test, so read it back from the files)
        A = np.asarray(Image.open(f'{D}/{clip}-{v}.png').convert('RGB'), float); P = np.asarray(Image.open(f'{D}/{clip}-{v}-probe.png').convert('RGB'), float)
        cand = [hexrgb('#00ff00'), hexrgb('#ff00ff')]
        best = None
        for pc in cand:
            d = T - pc; a = ((A - P) * d).sum(-1) / (d * d).sum()
            err = np.abs((A - P) - a[..., None] * d).mean()
            if best is None or err < best[0]: best = (err, pc, a)
        _, Pc, a = best
        ys, xs = np.where(a > 0.5)
        if not len(ys): raise SystemExit(f'{clip}/{v}: no text pixels found')
        y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max(); m = 6
        reg = (slice(max(0, y0 - m), y1 + m), slice(max(0, x0 - m), x1 + m))
        bg = a[reg] < 0.05; px = A[reg][bg]
        ratio = (lum(T) + 0.05) / (lum(px) + 0.05); ratio = np.maximum(ratio, 1 / ratio) if True else ratio
        # WCAG ratio is (L1+0.05)/(L2+0.05) with L1 the lighter
        lt = lum(T); lb = lum(px); hi = np.maximum(lt, lb); lo = np.minimum(lt, lb); ratio = (hi + 0.05) / (lo + 0.05)
        r = {'textColour': meta[f'{v}-colour'], 'scrimStrength': meta[f'{v}-scrimStrength'], 'bbox': [int(x0), int(y0), int(x1), int(y1)], 'bgPixels': int(bg.sum()),
             'median': round(float(np.median(ratio)), 2), 'p5': round(float(np.percentile(ratio, 5)), 2), 'min': round(float(ratio.min()), 2), 'fractionBelow3': round(float((ratio < 3).mean()), 3), 'bgMeanLuminance': round(float(lb.mean()), 4)}
        res[clip][v] = r
    b, l, f = (res[clip][k] for k in ('before', 'legacy', 'fixed'))
    res[clip]['assert'] = {'legacyLowersMedianContrast': l['median'] < b['median'], 'fixNeverLowersMedian': f['median'] >= b['median'] - 0.01, 'fixNeverLowersP5': f['p5'] >= b['p5'] - 0.01, 'fixAtLeast3AtMedian': f['median'] >= 3}
    ok &= all(res[clip]['assert'].values())
    print(clip, json.dumps(res[clip], indent=1))
json.dump(res, open(OUT, 'w'), indent=1)
print('ALL ASSERTIONS HOLD' if ok else 'ASSERTION FAILED'); sys.exit(0 if ok else 1)
