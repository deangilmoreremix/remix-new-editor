"""Geometry assertions for the text typography controls (real Chromium output from typo.mjs).
Usage: python3 typo-verify.py <outDir>
For each case, three independent measurements are compared: the layout engine's prediction (toBox / measured line widths, from typo-report.json),
the live preview (DOM ranges and the preview screenshot) and the exported still (coloured pixels decoded from the PNG).
Exit code 1 if any assertion fails."""
import json, sys
from PIL import Image
import numpy as np

out = sys.argv[1]
rep = {c['id']: c for c in json.load(open(f'{out}/typo-report.json'))}
fails, rows = [], []

def img(name, scale=1):
    im = Image.open(f'{out}/{name}').convert('RGB')
    a = np.asarray(im).astype(int)
    return a, scale

def bbox(mask):
    ys, xs = np.where(mask)
    if len(xs) == 0: return None
    return [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]

def masks(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return {
        'white': (a.min(axis=2) >= 235),
        'red': (r > 200) & (g < 70) & (b < 70),
        'green': (g > 200) & (r < 70) & (b < 70),
        'blue': (b > 200) & (r < 60) & (g < 60),
        'dimred': (r > 140) & (g < 70) & (b < 70),
        'dimgreen': (g > 140) & (r < 80) & (b < 80),
        'ink': (a.sum(axis=2) > 200) & (np.abs(a - np.array([10, 14, 23])).sum(axis=2) > 60),
    }

def check(case, what, got, want, tol):
    ok = abs(got - want) <= tol
    rows.append((case, what, round(got, 1), round(want, 1), tol, 'ok' if ok else 'FAIL'))
    if not ok: fails.append((case, what, got, want, tol))

def preview_box(case, key, region=(0, 100, 960, 400)):
    a, _ = img(f'{case}-preview.png')
    a = a[region[1]:region[3], region[0]:region[2]]
    bb = bbox(masks(a)[key])
    if bb is None: return None
    return [bb[0] * 2 + region[0] * 2, bb[1] * 2 + region[1] * 2, bb[2] * 2 + region[0] * 2, bb[3] * 2 + region[1] * 2]

def export_box(case, key):
    a, _ = img(f'{case}-export.png')
    return bbox(masks(a)[key])

def fs_of(case): return rep[case]['box']['fontSizePx']

# 1. The engine, the preview DOM and the export agree on where the text is (every case with a plain white fill).
for cid in ['base', 'ls-pos', 'ls-neg', 'upper', 'line-base', 'line-tight', 'line-loose', 'anchor-left', 'anchor-right', 'shadow', 'outline']:
    c = rep[cid]
    box = c['box']
    for i, ln in enumerate(c['lines']):
        # (a) measured line width (engine) vs the drawn line (preview DOM): tracking and line spacing are part of the layout.
        # (measureText sums word widths, so a long line can differ from the browser's own shaping by a fraction of a percent)
        check(cid, f'line{i} width engine vs DOM', ln['right'] - ln['left'], box['lineWidthsPx'][i], max(1.6, 0.0025 * box['lineWidthsPx'][i]))
    dom = [min(l['left'] for l in c['lines']), min(l['top'] for l in c['lines']), max(l['right'] for l in c['lines']), max(l['bottom'] for l in c['lines'])]
    # (b) the exported white text lies inside the DOM text rectangle, within glyph side bearings; its width follows it.
    if cid not in ('shadow', 'outline'):
        eb = export_box(cid, 'white')
        fs = fs_of(cid)
        # The DOM range includes the tracking after the last letter (the layout measures it too); the pixels do not.
        trail = (-0.02 + {'ls-pos': 0.15, 'ls-neg': -0.04}.get(cid, 0)) * fs
        check(cid, 'export white width vs DOM text width (less trailing tracking)', eb[2] - eb[0], dom[2] - dom[0] - trail, fs * 0.12)
        check(cid, 'export white left vs DOM left', eb[0], dom[0], fs * 0.12)
        pb = preview_box(cid, 'white')
        if pb: check(cid, 'preview vs export white left', pb[0], eb[0], 5)
        if pb: check(cid, 'preview vs export white right', pb[2], eb[2], 5)

# 2. Letter spacing: the engine's width change equals what was drawn, and the export shows it.
n = len(HEAD := 'Reliable comfort for every home')
base_w = rep['base']['box']['lineWidthsPx'][0]; neg_w = rep['ls-neg']['box']['lineWidthsPx'][0]
check('ls-neg', 'engine width change = chars x 0.04em x font', base_w - neg_w, n * 0.04 * fs_of('base'), 1.5)
eb_base, eb_neg = export_box('base', 'white'), export_box('ls-neg', 'white')
check('ls-neg', 'export white width change (n-1 gaps)', (eb_base[2] - eb_base[0]) - (eb_neg[2] - eb_neg[0]), (n - 1) * 0.04 * fs_of('base'), 5)
# +15% tracking wraps the headline to two lines: the engine says so, and so do the preview DOM and the export (two text rows).
check('ls-pos', 'engine line count', rep['ls-pos']['box']['lineCount'], 2, 0)
check('ls-pos', 'DOM line count', len(rep['ls-pos']['lines']), 2, 0)
a, _ = img('ls-pos-export.png'); rows_with_ink = np.where(masks(a)['white'].any(axis=1))[0]
gaps = np.where(np.diff(rows_with_ink) > 8)[0]
check('ls-pos', 'export text rows (groups)', len(gaps) + 1, 2, 0)

# 3. Line spacing: pitch between lines.
def pitch(cid):
    c = rep[cid]; return c['lines'][1]['rowTop'] - c['lines'][0]['rowTop']
for cid, lh in (('line-tight', 0.9), ('line-loose', 1.7)):
    check(cid, 'DOM row pitch = font x line-height', pitch(cid), fs_of(cid) * lh, 1.2)
    check(cid, 'engine pitch (box height / lines)', rep[cid]['box']['heightPx'] / rep[cid]['box']['lineCount'], fs_of(cid) * lh, 1.2)
def export_pitch(cid):
    a, _ = img(f'{cid}-export.png'); m = masks(a)['white']
    rws = np.where(m.any(axis=1))[0]; g = np.where(np.diff(rws) > 1)[0]
    # glyph rows may be contiguous for tight spacing; use the row-profile peak of x-height strokes instead: autocorrelation of the row profile.
    prof = m.sum(axis=1).astype(float); prof = prof[rws.min():rws.max() + 1]; prof -= prof.mean()
    ac = np.correlate(prof, prof, 'full')[len(prof) - 1:]
    lo = int(fs_of(cid) * 0.6); hi = min(len(ac) - 1, int(fs_of(cid) * 2.2))
    return lo + int(np.argmax(ac[lo:hi]))
check('line-loose', 'export pitch difference loose-tight', export_pitch('line-loose') - export_pitch('line-tight'), fs_of('line-base') * (1.7 - 0.9), 3)
check('line-loose', 'export pitch vs engine', export_pitch('line-loose'), fs_of('line-loose') * 1.7, 3)

# 4. Outline: red ring around the white text, thickness = width x font.
r = 0.06 * fs_of('outline')
eb_w, eb_r = export_box('outline', 'white'), export_box('outline', 'red')
check('outline', 'export outline extends left by width', eb_w[0] - eb_r[0], r, 2.5)
check('outline', 'export outline extends right by width', eb_r[2] - eb_w[2], r, 2.5)
check('outline', 'export outline extends top by width', eb_w[1] - eb_r[1], r, 2.5)
pw, pr = preview_box('outline', 'white'), preview_box('outline', 'red')
check('outline', 'preview vs export outline left', pr[0], eb_r[0], 5)
check('outline', 'preview vs export outline right', pr[2], eb_r[2], 5)
check('outline', 'preview vs export outline top', pr[1], eb_r[1], 5)
check('outline', 'preview vs export outline bottom', pr[3], eb_r[3], 5)

# 5. Shadow: green copy offset down-right by distance x font.
d = 0.12 * fs_of('shadow') * 0.7071
sw, sg = export_box('shadow', 'white'), export_box('shadow', 'green')
check('shadow', 'export shadow right edge offset', sg[2] - sw[2], d, 2.5)
check('shadow', 'export shadow bottom edge offset', sg[3] - sw[3], d, 2.5)
pgw, pgg = preview_box('shadow', 'white'), preview_box('shadow', 'green')
check('shadow', 'preview vs export shadow right', pgg[2], sg[2], 5)
check('shadow', 'preview vs export shadow bottom', pgg[3], sg[3], 5)

# 6. Background box: size from the measured lines + padding; drawn box = exported box = preview box.
for cid in ('bg-single', 'bg-multi', 'bg-multi-left', 'combo'):
    c = rep[cid]; box = c['box']; fs = box['fontSizePx']; pad = {'bg-single': 0.4, 'bg-multi': 0.4, 'bg-multi-left': 0.4, 'combo': 0.35}[cid] * fs
    eb = export_box(cid, 'blue'); w = max(box['lineWidthsPx']); h = box['lineHeightPx'] * box['lineCount']
    check(cid, 'export box width = widest line + 2 padding', eb[2] - eb[0], w + 2 * pad, 3)
    check(cid, 'export box height = lines + 2 vertical padding', eb[3] - eb[1], h + 2 * pad * 0.6, 3)
    check(cid, 'preview svg path vs export box left', c['bg']['left'], eb[0], 2.5)
    check(cid, 'preview svg path vs export box top', c['bg']['top'], eb[1], 2.5)
    check(cid, 'preview svg path vs export box right', c['bg']['right'], eb[2], 2.5)
    check(cid, 'preview svg path vs export box bottom', c['bg']['bottom'], eb[3], 2.5)
    pb = preview_box(cid, 'blue')
    check(cid, 'preview pixels vs export box left', pb[0], eb[0], 5)
    check(cid, 'preview pixels vs export box right', pb[2], eb[2], 5)
    # every line has its own stepped width: at each line's centre row the box spans (line width + 2 padding) around the text.
    a, _ = img(f'{cid}-export.png'); m = masks(a)
    cover = m['blue'] | m['white'] | m['red']
    if box['lineCount'] > 1 and cid != 'combo':
        top = eb[1] + pad * 0.6
        for i, lw in enumerate(box['lineWidthsPx']):
            row = int(top + (i + 0.5) * box['lineHeightPx'])
            xs = np.where(cover[row])[0]
            check(cid, f'line {i} box width at its centre row', xs.max() + 1 - xs.min(), lw + 2 * pad, 4)
    # the white text sits inside the box on both sides by about the padding
    wb = export_box(cid, 'white')
    if cid != 'combo': check(cid, 'padding left of text (export)', wb[0] - eb[0], pad, fs * 0.2)

# 7. Gradient: red at the start, blue at the end (export and preview).
for cid in ('gradient', 'gradient-fx', 'gradient-multi'):
    a, _ = img(f'{cid}-export.png'); ink = masks(a)['ink']
    xs = np.where(ink[:, :].any(axis=0))[0]; x0, x1 = xs.min(), xs.max(); span = x1 - x0
    # only the headline rows (above the placeholder text at y>480)
    sub = a[300:540]; sm = ink[300:540]
    def avg(lo, hi):
        cols = (np.arange(a.shape[1]) >= x0 + span * lo) & (np.arange(a.shape[1]) < x0 + span * hi)
        px = sub[:, cols][sm[:, cols]]
        return px.mean(axis=0)
    left, right = avg(0, 0.08), avg(0.92, 1.0)
    check(cid, 'start is red (r - b)', left[0] - left[2], 150, 110)
    check(cid, 'end is blue (b - r)', right[2] - right[0], 150, 110)
    ok = left[0] - left[2] > 40 and right[2] - right[0] > 40
    rows.append((cid, 'gradient direction red->blue', 'ok' if ok else 'wrong', '', '', 'ok' if ok else 'FAIL'))
    if not ok: fails.append((cid, 'gradient direction'))

# 8. Opacity: peak text value blends text and background (0.4 x 255 + 0.6 x bg); with a shadow filter and a stroke outline it still does (the
#    exporter draws translucent text with a text-shadow far too bright, which is why the shadow becomes a filter then).
def peak_red(name, sc, y0, y1, pct=99):
    a_, _ = img(name); y0, y1 = int(y0 * sc), int(y1 * sc)
    m = masks(a_)['ink'][y0:y1]; return np.percentile(a_[y0:y1][m][:, 0], pct)
check('opacity', 'export peak red channel (0.4 text over dark bg)', peak_red('opacity-export.png', 1, 300, 480), 0.4 * 255 + 0.6 * 10, 12)
check('opacity', 'preview peak red channel', peak_red('opacity-preview.png', 0.5, 300, 480), 0.4 * 255 + 0.6 * 10, 14)
a, _ = img('opacity-fx-export.png'); m = masks(a)
# 70% white over the navy background = 0.7*255 + 0.3*10 = 181 on every channel (the minimum channel ignores the green shadow).
mn = a.min(axis=2)[300:480]
check('opacity-fx', 'export peak text value with shadow filter', np.percentile(mn[mn > 100], 99), 0.7 * 255 + 0.3 * 10, 14)
pa2, _ = img('opacity-fx-preview.png'); mp = pa2.min(axis=2)[150:240]
check('opacity-fx', 'preview peak text value with shadow filter', np.percentile(mp[mp > 100], 99), 0.7 * 255 + 0.3 * 10, 14)
gb = export_box('opacity-fx', 'dimgreen'); pgb = preview_box('opacity-fx', 'dimgreen')
# the same text and shadow as the opaque 'shadow' case: the shadow's extent must be the same
sg = export_box('shadow', 'green')
check('opacity-fx', 'export shadow right edge = opaque case', gb[2], sg[2], 3)
check('opacity-fx', 'export shadow bottom edge = opaque case', gb[3], sg[3], 3)
check('opacity-fx', 'preview vs export shadow right edge', pgb[2], gb[2], 6)
check('opacity-fx', 'preview vs export shadow bottom edge', pgb[3], gb[3], 6)

# 8b. Gradient + outline: not drawn (the exporter's stroke joins differ from the browser's), the same in preview and export.
check('gradient-outline', 'no outline pixels in export', 0 if export_box('gradient-outline', 'red') is None else 1, 0, 0)
check('gradient-outline', 'no outline pixels in preview', 0 if preview_box('gradient-outline', 'red') is None else 1, 0, 0)

# 9. Case + anchor.
check('upper', 'DOM text is upper case', 1 if all(l['text'] == l['text'].upper() for l in rep['upper']['lines']) else 0, 1, 0)
check('anchor-left', 'box left edge = x', rep['anchor-left']['box']['leftPx'], 0.1 * 1920, 1)
check('anchor-left', 'DOM text left = x', rep['anchor-left']['lines'][0]['left'], 0.1 * 1920, 2)
check('anchor-right', 'box right edge = x', rep['anchor-right']['box']['leftPx'] + rep['anchor-right']['box']['widthPx'], 0.9 * 1920, 1)
check('anchor-right', 'DOM text right = x', rep['anchor-right']['lines'][0]['right'], 0.9 * 1920, 2)
check('anchor-right', 'export white right vs x', export_box('anchor-right', 'white')[2], 0.9 * 1920, rep['anchor-right']['box']['fontSizePx'] * 0.12)

for r_ in rows: print(f'{r_[0]:14} {r_[1]:52} got {str(r_[2]):>8} want {str(r_[3]):>8} tol {str(r_[4]):>5}  {r_[5]}')
print(f'\n{len(rows)} assertions, {len(fails)} failed')
json.dump([dict(case=r_[0], check=r_[1], got=(float(r_[2]) if isinstance(r_[2], (int, float, np.generic)) else r_[2]), want=(float(r_[3]) if isinstance(r_[3], (int, float, np.generic)) else r_[3]), tol=(float(r_[4]) if isinstance(r_[4], (int, float, np.generic)) else r_[4]), result=r_[5]) for r_ in rows], open(f'{out}/typo-verify.json', 'w'), indent=1)
sys.exit(1 if fails else 0)
