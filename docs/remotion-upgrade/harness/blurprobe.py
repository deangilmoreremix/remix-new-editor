"""Usage: python3 -I blurprobe.py <dir>. Per variant: preview vs export mean abs difference and the share of bright (>128) pixels (a blurred text has far fewer)."""
import sys, json
import numpy as np
from PIL import Image
d = sys.argv[1]
for v in json.load(open(f'{d}/ids.json')):
    i = v['id']
    p = np.asarray(Image.open(f'{d}/{i}-preview.png').convert('RGB')).astype(int)
    e = np.asarray(Image.open(f'{d}/{i}-export.png').convert('RGB')).astype(int)
    if e.shape != p.shape: e = np.asarray(Image.open(f'{d}/{i}-export.png').convert('RGB').resize((p.shape[1], p.shape[0]))).astype(int)
    mad = np.abs(p - e).mean()
    br = lambda a: float((a.max(axis=2) > 200).mean()) * 100
    print(f'{i:14s} MAD {mad:6.2f}  bright% preview {br(p):5.2f} export {br(e):5.2f}  {v["label"]}')
