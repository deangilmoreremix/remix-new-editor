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
        if pad <= 4 and h <= 20:
            # one-line count text on a smooth banner: replace it with a row-wise gradient between the pixels just left and right of it
            x0, x1, y0, y1 = (x - pad) * 2, (x + w + pad) * 2, (y - pad) * 2, (y + h + pad) * 2
            for yy in range(max(0, y0), min(im.height, y1)):
                l = [im.getpixel((max(0, x0 - k), yy)) for k in range(1, 5)]; r_ = [im.getpixel((min(im.width - 1, x1 + k), yy)) for k in range(1, 5)]
                lc = tuple(sum(c[i] for c in l) // 4 for i in range(3)); rc = tuple(sum(c[i] for c in r_) // 4 for i in range(3))
                for xx in range(max(0, x0), min(im.width, x1)):
                    t = (xx - x0) / max(1, x1 - x0); im.putpixel((xx, yy), tuple(int(lc[i] + (rc[i] - lc[i]) * t) for i in range(3)))
            continue
        x0, y0, x1, y1 = max(0, (x-pad)*2), max(0, (y-pad)*2), min(im.width, (x+w+pad)*2), min(im.height, (y+h+pad)*2)
        if x1 <= x0 or y1 <= y0: continue
        box = im.crop((x0, y0, x1, y1)).filter(ImageFilter.GaussianBlur(28))
        dark = Image.new('RGB', box.size, (5, 7, 11)); box = Image.blend(box, dark, 0.82)
        im.paste(box, (x0, y0))
    im.save(f); print('baked', page, len(rects))
