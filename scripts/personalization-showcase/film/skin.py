"""Builds src/cards from the recipe library for one product: real screens, real wording, brand colours. Motion code is never touched.
usage: python3 skin.py go|smartvid"""
import re, sys, os, json, shutil, colorsys, glob
app = sys.argv[1]; H = {'go': (189, 155, .90), 'smartvid': (69, 142, 1.0)}[app]
ACC, AC2 = {'go': ('#22d3ee', '#28c98b'), 'smartvid': ('#d9ff00', '#22c55e')}[app]
SRC, DST = 'src/cards_orig', 'src/cards'; NAME = {'go': 'SmartVideo GO', 'smartvid': 'SmartVid'}[app]; UP = NAME.upper()
BIG = UP if len(UP) < 10 else 'SMARTVIDEO'
fixtures = open('src/skin/Fixtures.tsx').read()
LIGHT = set(json.load(open('light.json')))          # demos drawn on white: neutrals are flipped so they sit in the dark product look
TEXT = json.load(open('wording.json')); SCREEN = json.load(open('screens.json'))

def tone(h, l, s):
    a, b, sat = H; h *= 360; target = b if 80 <= h <= 175 else a; off = ((h - 250 + 180) % 360 - 180) * .05 if target == a else 0
    l2 = max(.42, min(.82, l)) if .22 < l < .9 else l
    if app == 'smartvid' and target == a: l2 = max(.5, l2) if l > .22 else l * .7
    return ((target + max(-9, min(9, off))) / 360) % 1, l2, min(1, max(s, .55) * sat) if l > .22 else min(s, .5)
def conv(r, g, b, light):
    h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)[0], *colorsys.rgb_to_hls(r / 255, g / 255, b / 255)[1:]
    chroma = max(r, g, b) - min(r, g, b)
    if light and (chroma < 40 or l > .86): l = .035 + (1 - l) * .95; s = min(s, .12); return [round(x * 255) for x in colorsys.hls_to_rgb(h, l, s)]
    if chroma < 46: return [r, g, b]
    return [round(x * 255) for x in colorsys.hls_to_rgb(*tone(h, l, s))]
def recolour(s, light):
    def hx(m):
        v = m.group(1); w = ''.join(c * 2 for c in v) if len(v) == 3 else v
        return '#%02x%02x%02x' % tuple(conv(*(int(w[i:i + 2], 16) for i in (0, 2, 4)), light))
    s = re.sub(r"#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![0-9a-zA-Z])", hx, s)
    def rg(m):
        r, g, b = (int(x) for x in m.group(2, 3, 4))
        if light and max(r, g, b) < 75: return m.group(0)      # shadows stay shadows
        return f"{m.group(1)}{', '.join(map(str, conv(r, g, b, light)))}"
    return re.sub(r"(rgba?\(\s*)(\d+)\s*,\s*(\d+)\s*,\s*(\d+)", rg, s)

shutil.rmtree(DST, ignore_errors=True); shutil.copytree(SRC, DST); open(f'{DST}/_fixtures/Fixtures.tsx', 'w').write(fixtures)
for f in glob.glob(f'{DST}/*/*/*.tsx'):
    stem = os.path.basename(f)[:-4]; s = open(f).read()
    for a, b in TEXT.get(stem, []):
        b = b.replace('{NAME}', NAME).replace('{UP}', UP).replace('{BIG}', BIG).replace('{RGB}', {'go':'[34, 211, 238]','smartvid':'[217, 255, 0]'}[app]).replace('T_ACCENT_X', ACC).replace('T_ACCENT2_X', AC2).replace('T_ACCENT', f"'{ACC}'").replace('T_DARK', "'#0b0b0b'").replace('T_BG', {'go':'#07090d','smartvid':'#070707'}[app])
        # Whole words only, so a sample word is never replaced inside a constant's name.
        pat = (r'(?<![A-Za-z0-9_])' if a[0].isalnum() else '') + re.escape(a) + (r'(?![A-Za-z0-9_])' if a[-1].isalnum() else '')
        s, n = re.subn(pat, lambda m: b, s)
        if not n: print('text not found', stem, repr(a))
    inject = []
    for comp, (w, h, key, r) in SCREEN.get(stem, {}).items():
        s, n = re.subn(rf"^const {comp}\b", f"const {comp}Placeholder", s, flags=re.M)
        if not n: print('screen not found', stem, comp); continue
        s = s.replace(f"const {comp}Placeholder", f"void 0; const {comp}Placeholder", 1)
        inject.append(f"function {comp}(p: any) {{ return <ScreenFill w={{{w}}} h={{{h}}} k={{{key}}} r={{{r}}} />; }}\nvoid {comp}Placeholder;")
    if stem == 'IntegrationHubMap':
        s = re.sub(r'^const Tile\b', 'const TilePlaceholder', s, flags=re.M)
        s += "\nfunction Tile({ kind, on }: { kind: string; on: number }) { const g = ['✆', '✦', '★', '◔', '▣', '%', '⌂'][(kind.length * 3 + kind.charCodeAt(0)) % 7]; return <div style={{ width: 92, height: 92, borderRadius: 20, background: '#15181c', border: '2px solid ' + (on > 0.3 ? '" + ACC + "' : '#2c3238'), color: '" + ACC + "', fontSize: 46, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{g}</div>; }\nvoid TilePlaceholder;\n"
    s = re.sub(r'hsla\((\d+) ', f"hsla({ {'go': 188, 'smartvid': 70}[app] } ", s)  # fixed hues follow the brand
    s = re.sub(r"(background: G\.ink,\s*(?:borderRadius: [^,]+,\s*)?color: )'#f[^']*'", r'\1G.bg', s)  # light ink chips need dark text
    s = s.replace('[124, 92, 255]', {'go': '[34, 211, 238]', 'smartvid': '[190, 230, 0]'}[app])
    if stem == 'SpotlightHeroCard': s = s.replace('rgba(255,241,214,0.42)', 'rgba(74,74,74,0.42)').replace('rgba(255,241,214,0.10)', 'rgba(74,74,74,0.10)').replace('rgba(255,246,228,0.18)', 'rgba(74,74,74,0.3)')  # the light pool must stay light on a dark page
    if app == 'go':  # the longer name needs its space kept and smaller or shifted type
        if stem == 'LogoShrinkWordmarkLockup': s = s.replace("'SMARTVIDEO'", "'SMARTVIDEO\u00a0GO'").replace('const SHIFT = -68', 'const SHIFT = -150').replace("calc(50% - 40px)", "calc(50% - 122px)")
        if stem == 'WhiteFlashLogoSimplifyCut': s = s.replace('SMARTVIDEO', 'SMARTVIDEO\u00a0GO').replace('900 62px', '900 45px').replace('800 58px', '800 42px')
        if stem == 'IconFlipBloomLogo': s = s.replace('SmartVideo GO', 'SmartVideo\u00a0GO').replace('fontSize: 150', 'fontSize: 138')
    s = recolour(s, stem in LIGHT)
    a0 = H[0]
    s = re.sub(r'(hsla?\()\$\{([^{}]+)\}', lambda m: f'{m.group(1)}${{{a0} + ((({m.group(2)}) % 360) - 250) * 0.1}}', s)
    inject = inject or (['void ScreenFill;'] if 'ScreenFill' in s else [])
    if inject: s = "import { ScreenFill } from '../../_fixtures/Fixtures';\n" + s + '\n' + '\n'.join(inject) + '\n'
    s = s.replace("textures/live/", f"textures/{app}/").replace("`textures/${file}`", f"`textures/{app}/${{file}}`")
    s = re.sub(r'oklch\(([\d.]+)% ([\d.]+) (\d+)', lambda m: f"oklch({(100 - float(m.group(1)) + 6) if float(m.group(2)) < .03 else 86}% {m.group(2) if float(m.group(2)) < .03 else .19 if app == 'smartvid' else .13} {118 if app == 'smartvid' else 210}", s)
    open(f, 'w').write(s)
p = f'{DST}/_fixtures/PageCam2D.tsx'; t = open(p).read().replace('#faf7f2', {'go': '#07090d', 'smartvid': '#070707'}[app]); open(p, 'w').write(t)
print('skinned', app)
