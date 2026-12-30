"""Usage: python3 final46-lottie-diff.py <outDir>. Decodes the exported MP4 frames (ffmpeg) and compares each to the Player preview
(scaled to the video size): mean abs diff WITH lotties (should be small) vs the preview WITHOUT lotties (control: should be clearly larger)."""
import json, subprocess, sys
from PIL import Image
import numpy as np
out = sys.argv[1]
rep = json.load(open(f"{out}/final46-lottie-report.json"))
rows = []
for c in rep:
    if 'error' in c: continue
    for f in c['frames']:
        png = f"{out}/lottie-{c['tag']}-f{f}-export.png"
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f"{out}/lottie-{c['tag']}.{c['ext']}", '-vf', f"select=eq(n\\,{f})", '-vframes', '1', png], check=True)
        ex = np.asarray(Image.open(png).convert('RGB')).astype(float)
        def load(lbl):
            im = Image.open(f"{out}/lottie-{c['tag']}-f{f}-preview-{lbl}.png").convert('RGB').resize((ex.shape[1], ex.shape[0]), Image.LANCZOS)
            return np.asarray(im).astype(float)
        a, b = load('with'), load('without')
        dw, dwo = np.abs(a - ex).mean(), np.abs(b - ex).mean()
        # Lottie-only region: where the control differs from the export.
        mask = np.abs(b - ex).max(axis=2) > 40
        reg = float(np.abs(a - ex)[mask].mean()) if mask.any() else 0.0
        regc = float(np.abs(b - ex)[mask].mean()) if mask.any() else 0.0
        rows.append({'aspect': c['aspect'], 'frame': f, 'size': f"{ex.shape[1]}x{ex.shape[0]}", 'diff_with_lottie': round(dw, 3), 'diff_without_lottie_control': round(dwo, 3), 'lottie_pixels': int(mask.sum()), 'region_diff_with': round(reg, 2), 'region_diff_control': round(regc, 2)})
        print(rows[-1])
json.dump(rows, open(f"{out}/final46-lottie-metrics.json", 'w'), indent=1)
