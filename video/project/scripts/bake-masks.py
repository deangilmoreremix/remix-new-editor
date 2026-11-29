# Bakes the claim masks into the page textures. Originals are kept as <page>-raw.png.
import re, shutil, sys, os, json
from PIL import Image, ImageFilter
base = os.path.join(os.path.dirname(__file__), '..', 'public', 'textures', 'live')
src = open(os.path.join(os.path.dirname(__file__), '..', 'src', 'sc', 'masks.ts')).read()
masks = {}
for m in re.finditer(r"^\s*(?:'([^']+)'|(\w+)):\s*\[(.*?)\],?\s*(?://.*)?$", src, re.M):
    page = m.group(1) or m.group(2)
    masks[page] = [tuple(int(v) if v else 10 for v in r) for r in re.findall(r"R\((\d+),\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*(\d+))?\)", m.group(3))]
for page, rects in masks.items():
    f = os.path.join(base, f'{page}-full.png'); raw = os.path.join(base, f'{page}-raw.png')
    if not os.path.exists(f): continue
    if not os.path.exists(raw): shutil.copy(f, raw)
    im = Image.open(raw).convert('RGB')
    for (x, y, w, h, pad) in rects:
        x0, y0, x1, y1 = max(0, (x-pad)*2), max(0, (y-pad)*2), min(im.width, (x+w+pad)*2), min(im.height, (y+h+pad)*2)
        if x1 <= x0 or y1 <= y0: continue
        box = im.crop((x0, y0, x1, y1)).filter(ImageFilter.GaussianBlur(28))
        dark = Image.new('RGB', box.size, (5, 7, 11)); box = Image.blend(box, dark, 0.82)
        im.paste(box, (x0, y0))
    im.save(f); print('baked', page, len(rects))
