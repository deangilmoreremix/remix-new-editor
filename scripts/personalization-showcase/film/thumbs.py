# python3 thumbs.py <app> <recorder OUT folder>: crops the real screenshots into the pictures the film uses.
import glob, sys
from PIL import Image
app, out = sys.argv[1:3]
__import__('os').makedirs(f'public/{app}', exist_ok=True)
# picture: (screenshot, left, top, width) as fractions; the crop keeps 16:9
C = {
 'find': ('find-local-business-02', 0, .2, .8), 'website': ('website-discovery-02', 0, .17, .75), 'photos': ('photo-picker-01', .2, .2, .62),
 'gallery': ('demo-gallery-01', .03, .4, .6), 'colors': ('brand-colors-02', 0, .3, .62), 'layouts': ('layouts-02', 0, .3, .62),
 'wording': ('suggest-wording-01', 0, .2, .7), 'voice': ('spoken-lines-01', 0, .3, .68), 'captions': ('caption-studio-02', .02, .04, .8),
 'library': ('animation-library-01', .02, .2, .78), 'editor': ('layer-editor-01', 0, .2, .68), 'audio': ('audio-mix-02', 0, .2, .68),
 'compare': ('compare-preview-02', .12, .14, .66), 'check': ('layout-check-01', 0, .2, .72), 'render': ('approve-render-02', 0, .35, .6),
 'shapes': ('shapes-graphics-02', 0, .2, .68), 'page-a': ('compare-preview-02', 0, 0, 1), 'page-b': ('layer-editor-02', 0, 0, 1),
 'found-l': ('photo-picker-01', 0, 0, 1), 'library-l': ('animation-library-01', 0, 0, 1), 'editor-l': ('layer-editor-01', 0, 0, 1),
 'portrait': ('layer-editor-01', .03, .22, .4 if app == 'smartvid' else .4),
}
for k, (s, x, y, w) in C.items():
    im = Image.open(sorted(glob.glob(f'{out}/shots/{s}*.png'))[0]).convert('RGB'); W, H = im.size
    y = min(y, 1 - w)
    im = im.crop((int(x * W), int(y * H), int((x + w) * W), int((y + w) * H)))
    if not k.endswith('-l'): im = im.resize((1920, 1080), Image.LANCZOS)
    im.save(f'public/{app}/{k}.png')
media = next(d for d in ('../media', '../kit/media') if glob.glob(f'{d}/p04.jpg')); Image.open(f'{media}/p04.jpg').save(f'public/{app}/burger.png')
# The screen recordings, and how long each one is (live.ts never seeks past the end).
import json, os, subprocess
os.makedirs(f'public/{app}/video', exist_ok=True); lengths = json.load(open('src/clip-lengths.json')); lengths[app] = {}
for f in sorted(glob.glob(f'{out}/video/*.mp4')):
    # A keyframe every third of a second: the film renderer jumps around in these.
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-g', '10', '-bf', '0', '-an', f'public/{app}/video/{os.path.basename(f)}'], check=True)
    lengths[app][os.path.basename(f)[:-4]] = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]))
json.dump(lengths, open('src/clip-lengths.json', 'w'), indent=1)
