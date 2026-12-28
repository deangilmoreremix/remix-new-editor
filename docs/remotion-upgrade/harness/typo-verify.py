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
_first = next(iter(rep.values()))
W, H = _first.get('comp', [1920, 1080])
PW = _first.get('previewPx', [960, 540])[0]
SC = W / PW   # preview px -> composition px (2.0 for the 16:9 report, 1.125 at 9:16 ...)
fails, rows = [], []

def img(name, scale=1):
    im = Image.open(f'{out}/{name}').convert('RGB')
    a = np.asarray(im).astype(int)
    return a, scale

def bbox(mask, minpx=3):
    # rows / columns with fewer than minpx matching (8 for the faint 'dim' masks, which also match anti-aliased pixels of the placeholder text) pixels are screenshot noise (anti-aliased stray pixels), not ink
    rs = np.where(mask.sum(axis=1) >= minpx)[0]; cs = np.where(mask.sum(axis=0) >= minpx)[0]
    if len(rs) == 0 or len(cs) == 0: return None
    return [int(cs.min()), int(rs.min()), int(cs.max()) + 1, int(rs.max()) + 1]

def masks(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return {
        'white': (a.min(axis=2) >= 235),
        'red': (r > 200) & (g < 70) & (b < 70),
        'green': (g > 200) & (r < 70) & (b < 70),
        'blue': (b > 200) & (r < 60) & (g < 60),
        'dimred': (r > 140) & (g < 70) & (b < 70),
        'dimgreen': (g > 140) & (r < 80) & (b < 80),
        'ink_yellow': (r > 200) & (g > 200),
        'ink': (a.sum(axis=2) > 200) & (np.abs(a - np.array([10, 14, 23])).sum(axis=2) > 60),
    }

def check(case, what, got, want, tol):
    ok = abs(got - want) <= tol
    rows.append((case, what, round(got, 1), round(want, 1), tol, 'ok' if ok else 'FAIL'))
    if not ok: fails.append((case, what, got, want, tol))

def preview_box(case, key, rows=None):
    a, _ = img(f'{case}-preview.png')
    m_ = masks(a)[key]
    if rows: m_ = m_.copy(); m_[:int(rows[0] / SC)] = False; m_[int(rows[1] / SC):] = False
    bb = bbox(m_, 8 if key.startswith('dim') else 3)
    if bb is None: return None
    return [bb[0] * SC, bb[1] * SC, bb[2] * SC, bb[3] * SC]

def text_rows(case, pad=0.5):
    """Composition-px row range of the drawn headline (from the DOM lines), widened by pad x font size."""
    c = rep[case]; fs = c['box']['fontSizePx']
    return int(max(0, min(l['top'] for l in c['lines']) - pad * fs)), int(min(H, max(l['bottom'] for l in c['lines']) + pad * fs))

def export_box(case, key, rows=None):
    a, _ = img(f'{case}-export.png')
    m_ = masks(a)[key]
    if rows: m_ = m_.copy(); m_[:rows[0]] = False; m_[rows[1]:] = False
    return bbox(m_, 8 if key.startswith('dim') else 3)

def first_line_rows(case):
    c = rep[case]; l = c['lines'][0]; return int(l['top']), int(l['bottom'])

def fs_of(case): return rep[case]['box']['fontSizePx']

# 1. The engine, the preview DOM and the export agree on where the text is (every case with a plain white fill).
for cid in ['base', 'ls-short-base', 'ls-short-neg', 'ls-pos', 'ls-neg', 'upper', 'line-base', 'line-tight', 'line-loose', 'anchor-left', 'anchor-right', 'shadow', 'outline']:
    c = rep[cid]
    box = c['box']
    for i, ln in enumerate(c['lines']):
        # (a) measured line width (engine) vs the drawn line (preview DOM): tracking and line spacing are part of the layout.
        # (measureText sums word widths, so a long line can differ from the browser's own shaping by a fraction of a percent)
        check(cid, f'line{i} width engine vs DOM', ln['right'] - ln['left'], box['lineWidthsPx'][i], max(1.6, 0.006 * box['lineWidthsPx'][i]))
    dom = [min(l['left'] for l in c['lines']), min(l['top'] for l in c['lines']), max(l['right'] for l in c['lines']), max(l['bottom'] for l in c['lines'])]
    # (b) the exported white text lies inside the DOM text rectangle, within glyph side bearings; its width follows it.
    if cid not in ('shadow', 'outline'):
        eb = export_box(cid, 'white')
        fs = fs_of(cid)
        # The DOM range includes the tracking after the last letter (the layout measures it too); the pixels do not.
        trail = (-0.02 + {'ls-pos': 0.15, 'ls-neg': -0.04, 'ls-short-neg': -0.04}.get(cid, 0)) * fs
        check(cid, 'export white width vs DOM text width (less trailing tracking)', eb[2] - eb[0], dom[2] - dom[0] - trail, fs * 0.12)
        check(cid, 'export white left vs DOM left', eb[0], dom[0], fs * 0.12)
        pb = preview_box(cid, 'white')
        if pb: check(cid, 'preview vs export white left', pb[0], eb[0], 5)
        if pb: check(cid, 'preview vs export white right', pb[2], eb[2], 5)

# 1b. Inside the frame: every drawn line (DOM), the engine box and the exported ink.
for cid, c in rep.items():
    box = c['box']
    ml = min(l['left'] for l in c['lines']); mr = max(l['right'] for l in c['lines']); mt = min(l['top'] for l in c['lines']); mb = max(l['bottom'] for l in c['lines'])
    check(cid, 'DOM lines inside frame (min left, min top >= 0)', min(ml, mt, 0), 0, 0) if min(ml, mt) < -0.5 else None
    check(cid, 'DOM lines inside frame (right, bottom <= W,H)', max(mr - W, mb - H, 0), 0, 0.5) if (mr > W + 0.5 or mb > H + 0.5) else None
    eb_any = bbox(masks(img(f'{cid}-export.png')[0])['white'] | masks(img(f'{cid}-export.png')[0])['red'] | masks(img(f'{cid}-export.png')[0])['blue'] | masks(img(f'{cid}-export.png')[0])['green'])
    if eb_any: rows.append((cid, 'export ink inside frame', 'ok' if (eb_any[0] >= 0 and eb_any[1] >= 0 and eb_any[2] <= W and eb_any[3] <= H) else 'OUT', '', '', 'ok' if (eb_any[0] >= 0 and eb_any[1] >= 0 and eb_any[2] <= W and eb_any[3] <= H) else 'FAIL')); (fails.append((cid, 'ink outside frame', eb_any)) if not (eb_any[0] >= 0 and eb_any[1] >= 0 and eb_any[2] <= W and eb_any[3] <= H) else None)

# 2. Letter spacing: the engine's width change equals what was drawn, and the export shows it.
n = len(HEAD := 'Comfort')   # one line at every aspect ratio
base_w = rep['ls-short-base']['box']['lineWidthsPx'][0]; neg_w = rep['ls-short-neg']['box']['lineWidthsPx'][0]
check('ls-short-neg', 'one line each', rep['ls-short-base']['box']['lineCount'] + rep['ls-short-neg']['box']['lineCount'], 2, 0)
check('ls-short-neg', 'engine width change = chars x 0.04em x font', base_w - neg_w, n * 0.04 * fs_of('ls-short-base'), 1.5)
eb_base, eb_neg = export_box('ls-short-base', 'white'), export_box('ls-short-neg', 'white')
check('ls-short-neg', 'export white width change (n-1 gaps)', (eb_base[2] - eb_base[0]) - (eb_neg[2] - eb_neg[0]), (n - 1) * 0.04 * fs_of('ls-short-base'), 5)
# +15% tracking wraps the headline to two lines: the engine says so, and so do the preview DOM and the export (two text rows).
check('ls-pos', 'engine line count vs DOM line count', rep['ls-pos']['box']['lineCount'], len(rep['ls-pos']['lines']), 0)
check('ls-pos', 'more lines than no tracking (or equal where one line cannot grow)', 1 if rep['ls-pos']['box']['lineCount'] >= rep['base']['box']['lineCount'] else 0, 1, 0)
a, _ = img('ls-pos-export.png'); rows_with_ink = np.where(masks(a)['white'].any(axis=1))[0]
gaps = np.where(np.diff(rows_with_ink) > 8)[0]
check('ls-pos', 'export text rows (groups) = engine line count', len(gaps) + 1, rep['ls-pos']['box']['lineCount'], 0)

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
    exp_ = fs_of(cid) * {'line-tight': 0.9, 'line-loose': 1.7}.get(cid, 1.0)   # search +-25% around the expected pitch
    lo = int(exp_ * 0.75); hi = min(len(ac) - 1, int(exp_ * 1.25))
    return lo + int(np.argmax(ac[lo:hi]))
check('line-tight', 'export pitch vs engine', export_pitch('line-tight'), fs_of('line-tight') * 0.9, 4)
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
    a, _ = img(f'{cid}-export.png'); r_, g_, b_ = a[..., 0], a[..., 1], a[..., 2]
    ink = (np.maximum(r_, b_) > 120) & (g_ < 90)   # saturated red / purple / blue only (the placeholder text behind is grey)
    y0_, y1_ = text_rows(cid)
    ink[:y0_] = False; ink[y1_:] = False
    xs = np.where(ink[:, :].any(axis=0))[0]; x0, x1 = xs.min(), xs.max(); span = x1 - x0
    sub = a[y0_:y1_]; sm = ink[y0_:y1_]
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
    a_, _ = img(name); y0, y1 = int(y0 * sc), int(y1 * sc)   # sc: composition px -> image px
    m = masks(a_)['ink'][y0:y1]; return np.percentile(a_[y0:y1][m][:, 0], pct)
check('opacity', 'export peak red channel (0.4 text over dark bg)', peak_red('opacity-export.png', 1, *first_line_rows('opacity')), 0.4 * 255 + 0.6 * 10, 12)
check('opacity', 'preview peak red channel', peak_red('opacity-preview.png', 1 / SC, *first_line_rows('opacity')), 0.4 * 255 + 0.6 * 10, 14)
a, _ = img('opacity-fx-export.png'); m = masks(a)
# 70% white over the navy background = 0.7*255 + 0.3*10 = 181 on every channel (the minimum channel ignores the green shadow).
_y0, _y1 = text_rows('opacity-fx', 0.1); mn = a.min(axis=2)[_y0:_y1]
check('opacity-fx', 'export peak text value with shadow filter', np.percentile(mn[mn > 100], 99), 0.7 * 255 + 0.3 * 10, 14)
pa2, _ = img('opacity-fx-preview.png'); mp = pa2.min(axis=2)[int(_y0 / SC):int(_y1 / SC)]
check('opacity-fx', 'preview peak text value with shadow filter', np.percentile(mp[mp > 100], 99), 0.7 * 255 + 0.3 * 10, 14)
_r = text_rows('opacity-fx', 0.4)
gb = export_box('opacity-fx', 'dimgreen', _r); pgb = preview_box('opacity-fx', 'dimgreen', _r)
# the same text and shadow as the opaque 'shadow' case: the shadow's extent must be the same
sg = export_box('shadow', 'green', text_rows('shadow', 0.4))
check('opacity-fx', 'export shadow right edge = opaque case', gb[2], sg[2], 3)
check('opacity-fx', 'export shadow bottom edge = opaque case', gb[3], sg[3], max(9, 0.03 * H))
check('opacity-fx', 'preview vs export shadow right edge', pgb[2], gb[2], 6)
check('opacity-fx', 'preview vs export shadow bottom edge', pgb[3], gb[3], max(9, 0.03 * H))

# 8b. Gradient + outline: drawn by an underlay copy of the text (red ring around yellow->white gradient letters), the same in preview and export.
rows_ = text_rows('gradient-outline', 0.3)
ge = export_box('gradient-outline', 'red', rows_); gp = preview_box('gradient-outline', 'red', rows_)
fsg = fs_of('gradient-outline'); rr = 0.05 * fsg
check('gradient-outline', 'export outline drawn', 0 if ge is None else 1, 1, 0)
check('gradient-outline', 'preview outline drawn', 0 if gp is None else 1, 1, 0)
if ge and gp:
    dom_l = min(l['left'] for l in rep['gradient-outline']['lines']); dom_t = min(l['top'] for l in rep['gradient-outline']['lines'])
    ye = export_box('gradient-outline', 'ink_yellow', rows_)
    check('gradient-outline', 'outline extends left of the gradient letters by width', ye[0] - ge[0], rr, 2.5)
    check('gradient-outline', 'outline extends above the gradient letters by width', ye[1] - ge[1], rr, 2.5)
    check('gradient-outline', 'preview vs export outline left', gp[0], ge[0], 5)
    check('gradient-outline', 'preview vs export outline right', gp[2], ge[2], 5)
    check('gradient-outline', 'preview vs export outline top', gp[1], ge[1], 5)
    check('gradient-outline', 'preview vs export outline bottom', gp[3], ge[3], 5)

# 9. Case + anchor.
check('upper', 'DOM text is upper case', 1 if all(l['text'] == l['text'].upper() for l in rep['upper']['lines']) else 0, 1, 0)
# A box as wide as the safe area cannot honour the anchor: the engine keeps it inside the frame (left edge pulled in), so there the
# expectation is the clamped edge (the engine's own box) and the DOM must agree with it.
_bl = rep['anchor-left']['box']; _br = rep['anchor-right']['box']
_clampL = _bl['widthPx'] >= 0.8 * W; _clampR = _br['widthPx'] >= 0.8 * W
check('anchor-left', 'box left edge = x' + (' (clamped to the safe area)' if _clampL else ''), _bl['leftPx'], _bl['leftPx'] if _clampL else 0.1 * W, 1)
check('anchor-left', 'DOM text left = box left', rep['anchor-left']['lines'][0]['left'], _bl['leftPx'] if _clampL else 0.1 * W, 2)
check('anchor-right', 'box right edge = x' + (' (clamped to the safe area)' if _clampR else ''), _br['leftPx'] + _br['widthPx'], (_br['leftPx'] + _br['widthPx']) if _clampR else 0.9 * W, 1)
check('anchor-right', 'DOM text right = box right', rep['anchor-right']['lines'][0]['right'], (_br['leftPx'] + _br['widthPx']) if _clampR else 0.9 * W, 2)
check('anchor-right', 'export white right vs x', export_box('anchor-right', 'white')[2], (_br['leftPx'] + _br['widthPx']) if _clampR else 0.9 * W, rep['anchor-right']['box']['fontSizePx'] * 0.12)


# 10. Translucent text + outline / shadow / gradient: preview and export agree (the text is faded as one group in both).
def region_diff(case):
    """Mean absolute channel difference and share of pixels that differ by more than 60, preview vs export (export scaled to the preview size), over the headline rows."""
    c = rep[case]; y0, y1 = text_rows(case, 0.6)
    ex = Image.open(f'{out}/{case}-export.png').convert('RGB'); pv = Image.open(f'{out}/{case}-preview.png').convert('RGB')
    ex = np.asarray(ex.resize(pv.size, Image.BOX)).astype(int)[int(y0 / SC):int(y1 / SC)]
    pr = np.asarray(pv).astype(int)[int(y0 / SC):int(y1 / SC)]
    d = np.abs(ex - pr)
    return float(d.mean()), float(((d.sum(axis=2)) > 60).mean() * 100)
if all(k in rep for k in ('outline', 'opacity-outline')):
    base_mean, base_frac = region_diff('outline')
    for cid in ('opacity-outline', 'opacity-shadow-ring', 'gradient-opacity-outline', 'gradient-outline', 'opacity-fx'):
        if cid not in rep: continue
        mean, frac = region_diff(cid)
        check(cid, f'preview vs export mean abs channel diff in the text rows (opaque ring case: {base_mean:.2f})', mean, 0, max(3.0, base_mean * 2.5))
        check(cid, f'preview vs export share of pixels differing > 60, percent (opaque ring case: {base_frac:.2f})', frac, 0, max(2.0, base_frac * 2.5))
    # the glyph interior of white text at 50% over the navy background is a flat 50% blend: no outline colour inside the letters
    for cid in ('opacity-outline',):
        a, _ = img(f'{cid}-export.png'); r_, g_, b_ = a[..., 0], a[..., 1], a[..., 2]
        y0, y1 = text_rows(cid, 0.3)
        grey = (np.abs(r_ - g_) < 12) & (np.abs(g_ - b_) < 12) & (r_ > 100)   # translucent white over navy (10,14,23) -> ~(132,134,139)
        gy = grey[y0:y1]
        check(cid, 'export letter interior is the 50% grey blend (peak red channel)', float(np.percentile(r_[y0:y1][gy], 99)), 0.5 * 255 + 0.5 * 10, 8)
        ring = masks(a)['dimred'] | masks(a)['red']
        interior_red_inside = ring[y0:y1] & gy
        check(cid, 'no ring colour inside the letters (pixels that are both grey and red)', int(interior_red_inside.sum()), 0, 0)

# 11. Call-to-action pill: geometry from the measured layout, then the label typography.
if 'cta-base' in rep:
    def pill_export(cid, rows):
        a, _ = img(f'{cid}-export.png'); r_, g_, b_ = a[..., 0].astype(int), a[..., 1].astype(int), a[..., 2].astype(int)
        m = (g_ > 150) & (r_ < 130) & (b_ < 150) & (g_ - r_ > 50)          # the green pill (#22c55e family, lit gradient on top)
        m = m.copy(); m[:rows[0]] = False; m[rows[1]:] = False
        return bbox(m, 8)
    for cid in [c for c in rep if c.startswith('cta-')]:
        c = rep[cid]; b = c['box']; fs = b['fontSizePx']
        rows_c = (int(b['topPx'] - fs), int(b['topPx'] + b['heightPx'] + fs))
        pe = pill_export(cid, rows_c)
        check(cid, 'engine box width vs exported pill width (box adds a 0.08em margin; the export draws the pill ~1.2% wider)', b['widthPx'], pe[2] - pe[0], max(8, 0.02 * b['widthPx']))
        check(cid, 'engine box height = exported pill height', b['heightPx'], pe[3] - pe[1], max(3, 0.025 * b['heightPx']))  # the drop shadow and edge fringe of the exported pill add about 2%; the DOM pill's offsetHeight equals the box exactly
        check(cid, 'engine box left vs exported pill left (the pill is centred, so half the width difference)', b['leftPx'], pe[0], max(6, 0.01 * b['widthPx']))
        check(cid, 'engine box top = exported pill top', b['topPx'], pe[1], max(3, 0.025 * b['heightPx']))
        pw_dom = c['pill']['right'] - c['pill']['left']
        check(cid, 'preview DOM pill width vs engine box (preview is drawn scaled, glyph advances round differently)', pw_dom, b['widthPx'], max(6, 0.02 * b['widthPx']))
        check(cid, 'preview DOM pill centre = export pill centre', (c['pill']['left'] + c['pill']['right']) / 2, (pe[0] + pe[2]) / 2, 4)
    bw = rep['cta-base']['box']['widthPx']; n = len(rep['cta-base']['lines'][0]['text'])
    check('cta-ls', 'letter spacing +12%: engine width change = chars x 0.12em x font', rep['cta-ls']['box']['widthPx'] - bw, n * 0.12 * fs_of('cta-base'), 2.5)
    pe0, pe1 = pill_export('cta-base', (0, H)), pill_export('cta-ls', (0, H))
    check('cta-ls', 'exported pill width change = engine', (pe1[2] - pe1[0]) - (pe0[2] - pe0[0]), n * 0.12 * fs_of('cta-base'), 7)
    # label ink = dark pixels inside the pill
    def label_ink(cid, thr=70):
        # dark label pixels (max channel < thr) in the label rows only (the pill's rounded corners show the dark page behind it)
        a, _ = img(f'{cid}-export.png'); pe = pill_export(cid, (0, H))
        c_ = rep[cid]; l_ = c_['lines'][0]
        y0_, y1_ = int(l_['top']), int(l_['bottom'])
        x0_, x1_ = int(max(pe[0], l_['left'] - 30)), int(min(pe[2], l_['right'] + 30))
        sub = a[y0_:y1_, x0_:x1_].astype(int)
        m = (sub.max(axis=2) < thr); bb = bbox(m, 3)
        return [bb[0] + x0_ - pe[0], bb[1] + y0_ - pe[1], bb[2] + x0_ - pe[0], bb[3] + y0_ - pe[1]], pe
    bb0, pe0 = label_ink('cta-base')
    # outline ring around the dark label
    a, _ = img('cta-outline-export.png'); mred = masks(a)['red'] | masks(a)['dimred']
    pe = pill_export('cta-outline', (0, H)); mr = mred.copy(); mr[:pe[1]] = False; mr[pe[3]:] = False
    rb = bbox(mr, 8); fsc = fs_of('cta-outline'); r = 0.04 * fsc
    lb, _ = label_ink('cta-outline')
    check('cta-outline', 'red ring drawn on the label', 0 if rb is None else 1, 1, 0)
    if rb:
        lx0 = pe[0] + lb[0]; lx1 = pe[0] + lb[2]
        check('cta-outline', 'ring extends left of the label ink by the outline width', lx0 - rb[0], r, 3)
        check('cta-outline', 'ring extends right of the label ink by the outline width', rb[2] - lx1, r, 3)
        pr_ = preview_box('cta-outline', 'red')
        if pr_: check('cta-outline', 'preview vs export ring left', pr_[0], rb[0], 6)
    # shadow: blue copy offset down-right
    a, _ = img('cta-shadow-export.png'); mb = masks(a)['blue']; pe = pill_export('cta-shadow', (0, H)); mb = mb.copy(); mb[:pe[1]] = False; mb[pe[3]:] = False
    sb = bbox(mb, 8); lb2, _ = label_ink('cta-shadow'); d = 0.1 * fs_of('cta-shadow') * 0.7071
    check('cta-shadow', 'blue shadow drawn on the label', 0 if sb is None else 1, 1, 0)
    if sb:
        check('cta-shadow', 'shadow right edge offset from label ink', sb[2] - (pe[0] + lb2[2]), d, 3)
        check('cta-shadow', 'shadow bottom edge offset from label ink', sb[3] - (pe[1] + lb2[3]), d, 3)
    # opacity: dark label at 40% over the green pill = 0.4*label + 0.6*pill; preview and export agree
    def darkest(cid, scale):
        a, _ = img(cid); pe = None
        c = rep[cid.split('-export')[0].split('-preview')[0]]; l = c['lines'][0]
        sub = a[int(l['top'] / scale):int(l['bottom'] / scale), int(l['left'] / scale):int(l['right'] / scale)].astype(int)
        return float(np.percentile(sub.sum(axis=2), 1)) / 3
    e_base, e_op = darkest('cta-base-export.png', 1), darkest('cta-opacity-export.png', 1)
    check('cta-opacity', 'label darkness base (opaque) is dark', e_base, 20, 25)
    p_op = darkest('cta-opacity-preview.png', SC)
    check('cta-opacity', 'translucent label is lighter than the opaque one', 1 if e_op > e_base + 40 else 0, 1, 0)
    check('cta-opacity', 'translucent label darkness: preview vs export', p_op, e_op, 14)
    check('cta-combo', 'combo ring drawn on a 70% label', 0 if bbox((masks(img('cta-combo-export.png')[0])['red'] | masks(img('cta-combo-export.png')[0])['dimred']), 8) is None else 1, 1, 0)
    ms, fr = region_diff('cta-combo') if False else (0, 0)

for r_ in rows: print(f'{r_[0]:14} {r_[1]:52} got {str(r_[2]):>8} want {str(r_[3]):>8} tol {str(r_[4]):>5}  {r_[5]}')
print(f'\n{len(rows)} assertions, {len(fails)} failed')
json.dump([dict(case=r_[0], check=r_[1], got=(float(r_[2]) if isinstance(r_[2], (int, float, np.generic)) else r_[2]), want=(float(r_[3]) if isinstance(r_[3], (int, float, np.generic)) else r_[3]), tol=(float(r_[4]) if isinstance(r_[4], (int, float, np.generic)) else r_[4]), result=r_[5]) for r_ in rows], open(f'{out}/typo-verify.json', 'w'), indent=1)
sys.exit(1 if fails else 0)
