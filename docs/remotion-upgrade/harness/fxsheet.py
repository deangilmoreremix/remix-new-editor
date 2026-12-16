"""Usage: python3 fxsheet.py <dir> <mode> <outDir>: contact sheets of preview | export per case, grouped, for the evidence folder."""
import json, sys
from PIL import Image, ImageDraw
d, mode, out = sys.argv[1:4]
m = json.load(open(f'{d}/{mode}-metrics.json'))['rows']
def group(r):
    if mode == 'probes': return r.get('group') or 'other'
    i = r['id']
    return i.split('-')[0] if '-' in i else i
groups = {}
for r in m:
    if 'parity' in r: groups.setdefault(group(r), []).append(r)
W, H = 480, 270
for g, rows in groups.items():
    sheet = Image.new('RGB', (2 * W, (H + 18) * len(rows)), '#111')
    dr = ImageDraw.Draw(sheet)
    for k, r in enumerate(rows):
        y = k * (H + 18)
        for j, kind in enumerate(('preview', 'export')):
            sheet.paste(Image.open(f"{d}/{r['id']}-{kind}.png").convert('RGB').resize((W, H)), (j * W, y + 18))
        dr.text((4, y + 3), f"{r['id']}  |  left: live preview, right: export  |  parity {r['parity']}  effect preview {r['effect_preview']} export {r['effect_export']}", fill='#d9ff00')
    sheet.save(f'{out}/{mode}-{g.replace(" ", "-")}.jpg', quality=82)
    print(g, len(rows))
