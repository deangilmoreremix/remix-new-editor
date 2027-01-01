#!/usr/bin/env python3
"""Usage: alphacheck.py <file> [seconds]  - decodes a transparent video with libvpx (the decoder that reads the alpha plane), composites frame
`seconds` over magenta and prints codec/pix_fmt/alpha_mode plus the share of pixels that stayed magenta (transparent) and that turned opaque."""
import subprocess, sys, json, os
from PIL import Image
f = sys.argv[1]; t = sys.argv[2] if len(sys.argv) > 2 else '2.5'
codec = subprocess.run(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=codec_name,pix_fmt:stream_tags=alpha_mode','-of','json',f],capture_output=True,text=True).stdout
s = json.loads(codec)['streams'][0]
dec = 'libvpx-vp9' if s['codec_name'] == 'vp9' else 'libvpx' if s['codec_name'] == 'vp8' else None
out = f.rsplit('.',1)[0] + '-overmagenta.png'
if dec is None: print(f, s['codec_name'], 'no alpha decoder'); sys.exit(1)
rgba = f.rsplit('.',1)[0] + '-rgba.png'
subprocess.run(['ffmpeg','-v','error','-y','-c:v',dec,'-ss',t,'-i',f,'-vf','format=yuva420p','-frames:v','1',rgba],check=True)
im = Image.open(rgba).convert('RGBA'); w, h = im.size
Image.alpha_composite(Image.new('RGBA', im.size, (255, 0, 255, 255)), im).convert('RGB').save(out)
px = Image.open(out).load()
n = m = 0
for x in range(0, w, 4):
    for y in range(0, h, 4):
        n += 1; r, g, b = px[x, y]
        if r > 200 and g < 60 and b > 200: m += 1
amax = im.split()[3].getextrema()[1]
print(json.dumps({'file': os.path.basename(f), 'codec_name': s['codec_name'], 'pix_fmt': s['pix_fmt'], 'alpha_mode': s.get('tags', {}).get('alpha_mode'), 'at_seconds': t, 'alpha_max': amax, 'transparent_share': round(m / n, 3), 'opaque_share': round(1 - m / n, 3)}))
