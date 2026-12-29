# usage: aspectanalyze.py <aspectDir> : ffprobe + full decode + MP4 frame vs production still (mean abs diff, 0..255) at frames 20 and 80
import sys, json, glob, os, subprocess, numpy as np
from PIL import Image
d = sys.argv[1]; res = {}
for f in sorted(glob.glob(f'{d}/*.mp4')):
    n = os.path.basename(f)[:-4]
    j = json.loads(subprocess.run(['ffprobe','-v','error','-count_frames','-show_streams','-show_format','-of','json',f],capture_output=True,text=True).stdout)
    v = [s for s in j['streams'] if s['codec_type']=='video'][0]; a = [s for s in j['streams'] if s['codec_type']=='audio']
    dec = subprocess.run(['ffmpeg','-v','error','-i',f,'-f','null','-'],capture_output=True,text=True).stderr.strip()
    r = dict(size=f"{v['width']}x{v['height']}", frames=int(v['nb_read_frames']), videoSec=float(v['duration']), audioSec=float(a[0]['duration']) if a else None, fps=v['r_frame_rate'], decodeErrors=dec or 'none', bytes=int(j['format']['size']))
    for fr in (20, 80):
        png = f'{d}/{n}-still-f{fr}.png'
        if not os.path.exists(png): continue
        st = Image.open(png).convert('RGB'); 
        raw = subprocess.run(['ffmpeg','-v','error','-i',f,'-vf',f'select=eq(n\\,{fr})','-vsync','0','-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True).stdout
        im = np.frombuffer(raw,np.uint8).reshape(v['height'],v['width'],3).astype(float)
        sti = np.asarray(st.resize((v['width'],v['height']), Image.LANCZOS)).astype(float)
        r[f'madVsStill_f{fr}'] = round(float(np.abs(im-sti).mean()),2)
    res[n] = r
    print(n, r)
json.dump(res, open(f'{d}/analysis-aspect.json','w'), indent=1)
