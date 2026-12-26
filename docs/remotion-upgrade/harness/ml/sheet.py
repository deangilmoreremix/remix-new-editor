# Usage: python3 ml/sheet.py <evidenceDir> <outPng> [aspect=16x9] [kind=headline]
# Contact sheet of the exported stills (cropped to the text area) so the pixels can be read by eye.
import sys, json, os
from PIL import Image, ImageDraw
d, out = sys.argv[1], sys.argv[2]
aspect = sys.argv[3] if len(sys.argv) > 3 else '16x9'
kinds = (sys.argv[4] if len(sys.argv) > 4 else 'businessName,headline,cta').split(',')
rows = json.load(open(os.path.join(d, 'ml-report.json')))
langs = []
for r in rows:
    if r['lang'] not in langs: langs.append(r['lang'])
tiles = []
for l in langs:
    ims = []
    for k in kinds:
        f = os.path.join(d, f'{l}-{aspect}-{k}.png')
        if not os.path.exists(f): continue
        im = Image.open(f).convert('RGB')
        if aspect == '16x9': im = im.crop((0, 200, 1920, 540)).resize((960, 170))
        else: im = im.crop((0, 100, 1080, 900)).resize((270, 200))
        ims.append(im)
    if not ims: continue
    w = sum(i.width for i in ims); h = max(i.height for i in ims)
    t = Image.new('RGB', (w + 60, h + 14), (30, 30, 30)); dr = ImageDraw.Draw(t); dr.text((2, 2), l, fill=(255, 220, 80))
    x = 60
    for i in ims: t.paste(i, (x, 14)); x += i.width
    tiles.append(t)
W = max(t.width for t in tiles); cols = 2 if aspect == '16x9' else 2
cols = 2 if aspect == '16x9' else 3
rowsN = (len(tiles) + cols - 1) // cols
H = max(t.height for t in tiles)
sheet = Image.new('RGB', (W * cols, H * rowsN), (30, 30, 30))
for i, t in enumerate(tiles): sheet.paste(t, ((i % cols) * W, (i // cols) * H))
sheet.save(out)
print(out, sheet.size)
