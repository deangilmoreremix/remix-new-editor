"""Usage: python3 studiocaptypo-verify.py <dir>  (dir from studiocaptypo.mjs). Per-control pixel assertions on the EXPORT frames plus
preview-vs-export mean abs difference. Prints PASS/FAIL lines and writes verify.txt."""
import json, sys
import numpy as np
from PIL import Image, ImageFilter
d = sys.argv[1]
dom = {r['id']: r for r in json.load(open(f'{d}/dom.json'))}
def img(n): return np.asarray(Image.open(f'{d}/{n}.png').convert('RGB')).astype(int)
def prev(n, size): return np.asarray(Image.open(f'{d}/{n}.preview.png').convert('RGB')).astype(int)
def down(a): return np.asarray(Image.fromarray(a.astype('uint8')).resize((960, 540), Image.LANCZOS)).astype(int)
def near(x, rgb, tol=40): return (np.abs(x - np.array(rgb)).max(axis=2) < tol)
def bbox(m):
    ys, xs = np.nonzero(m)
    return None if len(xs) == 0 else (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
res = []
def check(name, ok, detail): res.append((name, bool(ok), detail)); print(('PASS ' if ok else 'FAIL ') + name + ' :: ' + detail)
base = img('base')
bg = base[5, 5]
# preview vs export, mean abs diff, in the caption band, for every case; and baseline-vs-case diff to show the control changes pixels
for n, r in dom.items():
    e = down(img(n)); H, W = e.shape[:2]
    p = prev(n, (W, H))
    u = r['union']; y0, y1 = int(max(0, u['top'] / 2 - 10)), int(min(H, u['bottom'] / 2 + 10))
    blur = lambda a: np.asarray(Image.fromarray(a.astype('uint8')).filter(ImageFilter.GaussianBlur(2))).astype(int)
    mad = np.abs(blur(e)[y0:y1] - blur(p)[y0:y1]).mean()  # blurred: the live view is a 960 px screenshot, the export is 1920 px, so edges differ by anti-aliasing only
    chg = np.abs(img(n) - base).mean() if n != 'base' else 0
    check(f'{n}: preview==export band MAD<=4 (anti-aliasing floor ~2.3)', mad <= 4, f'MAD={mad:.2f} (case vs base MAD over frame {chg:.3f})')
fpx = dom['base']['fontPx']
# font
for n, fam in [('font-anton', 'Anton'), ('font-playfair', 'Playfair')]:
    ok = fam.lower() in dom[n]['family'].lower()
    wb = bbox(near(img(n), (255, 255, 255), 30)); wb0 = bbox(near(base, (255, 255, 255), 30))
    check(f'{n}: DOM family has {fam} and export ink differs from base', ok and wb != wb0, f"family={dom[n]['family'][:50]} ink={wb} base={wb0}")
# size
for n, fs in [('size-12', 12), ('size-5', 5)]:
    check(f'{n}: font px = {fs}% of frame height', abs(dom[n]['fontPx'] - fs / 100 * 1080) < 0.6, f"dom={dom[n]['fontPx']:.1f}px want={fs/100*1080:.1f}")
    b = bbox(near(img(n), (255, 255, 255), 30)); b0 = bbox(near(base, (255, 255, 255), 30))
    check(f'{n}: export ink height scales with size', (b[3]-b[1]) != (b0[3]-b0[1]), f'ink h={b[3]-b[1]} base h={b0[3]-b0[1]} lines={dom[n]["lines"]} base lines={dom["base"]["lines"]}')
# colours
e = img('color-red')
red = near(e, (255, 0, 0), 30).sum(); green = near(e, (0, 255, 0), 30).sum(); white = near(e, (255, 255, 255), 20).sum()
check('color-red: text red + spoken word green in export, no white text', red > 2000 and green > 300 and white < 50, f'red={red} green={green} white={white}')
# outline
cnt = lambda n: int(near(img(n), (0, 0, 255), 30).sum())
t, k, off = cnt('outline-blue-thin'), cnt('outline-blue-thick'), cnt('outline-off')
check('outline: blue pixel count grows with thickness (0.03em < 0.12em)', 0 < t < k, f'thin={t} thick={k}')
check('outline-off: no outline pixels with the blue 12% outline switched off', off == 0, f'blue px={off} (same style with outline on: {k})')
# thickness measure: horizontal run of blue left of the first white pixel on the text's mid row of thick outline
def outline_px(n):
    # Chebyshev distance from the glyph fill to each outline pixel (the outline is built from 8 offset copies, so its extent is Chebyshev).
    x = img(n); w = near(x, (255, 255, 255), 60) | near(x, (255, 255, 0), 60); b = near(x, (0, 0, 255), 30)
    ys, xs = np.nonzero(b); y0, y1, x0, x1 = ys.min() - 2, ys.max() + 3, xs.min() - 2, xs.max() + 3
    w, b = w[y0:y1, x0:x1], b[y0:y1, x0:x1]
    cover = w.copy(); dist = np.zeros(w.shape); k = 0
    while (b & ~cover).any() and k < 40:
        k += 1; p = np.pad(cover, 1); cover = sum(np.roll(np.roll(p, dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1))[1:-1, 1:-1] > 0
        dist[cover & (dist == 0) & ~w] = k
    return float(np.percentile(dist[b], 95))
tp, kp = outline_px('outline-blue-thin'), outline_px('outline-blue-thick')
fpx8 = 0.08 * 1080
check('outline thickness in px ~ strokeWidth*fontPx', abs(kp - 0.12 * fpx8) <= 3 and abs(tp - 0.03 * fpx8) <= 2, f'thin={tp:.1f}px want {0.03*fpx8:.1f}; thick={kp:.1f}px want {0.12*fpx8:.1f}')
# shadow
e = img('shadow-magenta'); m = near(e, (255, 0, 255), 40); w = near(e, (255, 255, 255), 30) | near(e, (255, 225, 77), 40)
if m.sum() > 100:
    mb, wb = bbox(m), bbox(w)
    off = (mb[2] - wb[2], mb[3] - wb[3])  # shadow copy sticks out past the glyphs at the right and bottom by the distance
    check('shadow-magenta: shadow offset to lower right ~ distance*fontPx', abs(off[0] - 0.1 * fpx8) <= 2.5 and abs(off[1] - 0.1 * fpx8) <= 2.5, f'right/bottom overhang dx={off[0]} dy={off[1]} want ~{0.1*fpx8:.1f}')
else: check('shadow-magenta present', False, f'magenta px={m.sum()}')
sn = img('shadow-none'); dark = lambda x: int((x.sum(axis=2) < 120).sum())
check('shadow-none: fewer soft-shadow pixels than base', int(((np.abs(sn - bg).sum(axis=2) > 10) & (np.abs(sn - bg).sum(axis=2) < 200)).sum()) < int(((np.abs(base - bg).sum(axis=2) > 10) & (np.abs(base - bg).sum(axis=2) < 200)).sum()), 'faint-pixel counts compared')
# background
e = img('bg-green'); g = near(e, (0, 160, 0), 60)
b = bbox(g); u = dom['bg-green']['union']
check('bg-green: box drawn around the text', g.sum() > 20000 and b[0] < u['left'] and b[2] > u['right'] and b[1] < u['top'] + 40, f'green px={g.sum()} bbox={b} text union=({u["left"]:.0f},{u["top"]:.0f},{u["right"]:.0f},{u["bottom"]:.0f})')
# letter spacing: width of the first line
def line_width(n):
    r = dom[n]; ws = r['words'] if 'words' in r else None
    return None
ws0 = bbox(near(img('ls-0'), (255, 255, 255), 30)); ws1 = bbox(near(img('ls-15'), (255, 255, 255), 30)); wsn = bbox(near(img('ls-neg'), (255, 255, 255), 30))
chars = len(TXT) if (TXT := 'We fix heating and cooling the same day you call us') else 0
check('letter-spacing: DOM letter-spacing css px', abs(float(dom['ls-15']['letterSpacingCss'].replace('px', '')) - 0.15 * fpx8) < 0.5, f"css={dom['ls-15']['letterSpacingCss']} scale={dom['ls-15']['scale']}")
check('letter-spacing: +15% widens ink, -4% narrows', (ws1[2]-ws1[0]) > (ws0[2]-ws0[0]) and (wsn[2]-wsn[0]) < (ws0[2]-ws0[0]), f'ink widths: -4%={wsn[2]-wsn[0]} 0={ws0[2]-ws0[0]} +15%={ws1[2]-ws1[0]} lines {dom["ls-neg"]["lines"]}/{dom["ls-0"]["lines"]}/{dom["ls-15"]["lines"]}')
# case
for n, want in [('case-upper', 'WE FIX HEATING AND COOLING THE SAME DAY YOU CALL US'), ('case-lower', 'we fix heating and cooling the same day you call us'), ('case-title', 'We Fix Heating And Cooling The Same Day You Call Us')]:
    got = dom[n]['text']
    check(f'{n}: drawn text', got == want, f'{got!r}')
    check(f'{n}: export differs from base' if n != 'case-title' else f'{n}: export differs from base (Title differs only in capitals)', np.abs(img(n) - base).mean() > 0.05, f'mean abs diff {np.abs(img(n) - base).mean():.3f}')
check('combo: DOM family Oswald, uppercase, spacing, red outline pixels in export', 'oswald' in dom['combo']['family'].lower() and dom['combo']['text'].isupper() and near(img('combo'), (225, 29, 72), 30).sum() > 500, f"{dom['combo']['family'][:40]} red-outline px={int(near(img('combo'), (225, 29, 72), 30).sum())}")
open(f'{d}/verify.txt', 'w').write('\n'.join(('PASS ' if ok else 'FAIL ') + n + ' :: ' + dt for n, ok, dt in res) + f'\n{sum(1 for r in res if r[1])}/{len(res)} passed\n')
print(f'{sum(1 for r in res if r[1])}/{len(res)} passed')
