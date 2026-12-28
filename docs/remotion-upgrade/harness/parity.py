"""Preview-vs-export geometry check.

For each case: the DOM rectangles of the white text in the live preview (from <label>-report.json, in preview px) are scaled to export px and
compared with the bounding box of near-white pixels decoded from the exported PNG (the production web-renderer still).
Usage: python3 parity.py <outDir> <label>
"""
import json, sys
from PIL import Image
import numpy as np

out, label = sys.argv[1], sys.argv[2]
rows = []
for c in json.load(open(f"{out}/{label}-report.json")):
    img = np.asarray(Image.open(f"{out}/{label}-{c['id']}-export.png").convert("RGB")).astype(int)
    H, W = img.shape[:2]
    scale = W / c["frame"]["w"]
    white = [t for t in c["texts"] if t.get("color") == "rgb(255, 255, 255)" or t.get("color", "").startswith("rgb(2") and t["color"] != "rgb(255, 255, 255)" and False]
    if not white:
        rows.append((c["id"], "no white text in DOM", "", "")); continue
    dom = [min(t["left"] for t in white) * scale, min(t["top"] for t in white) * scale, max(t["right"] for t in white) * scale, max(t["bottom"] for t in white) * scale]
    mask = (img.min(axis=2) >= 245)
    ys, xs = np.where(mask)
    if len(xs) == 0:
        rows.append((c["id"], "no white pixels in export", "", "")); continue
    px = [xs.min(), ys.min(), xs.max(), ys.max()]
    d = [round(px[i] - dom[i], 1) for i in range(4)]
    rows.append((c["id"], [round(v) for v in dom], px, d))
print(f"{'case':16} {'DOM box (export px)':28} {'export white-pixel box':28} delta (l,t,r,b)")
for r in rows: print(f"{r[0]:16} {str(r[1]):28} {str(r[2]):28} {r[3]}")
