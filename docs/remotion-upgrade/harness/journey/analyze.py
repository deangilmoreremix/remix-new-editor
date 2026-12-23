import sys, json, subprocess, numpy as np
mp4, src, meas = sys.argv[1], sys.argv[2], sys.argv[3]
def probe(f):
    j = json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries','stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames,duration','-of','json',f]))
    return j['streams']
def pcm(f):
    b = subprocess.check_output(['ffmpeg','-v','error','-i',f,'-vn','-ac','1','-ar','48000','-f','f32le','-'])
    return np.frombuffer(b, dtype='<f4')
def onsets(x, sr=48000):
    # high-pass by differencing, 5ms RMS envelope; click = 3kHz burst far above the 1kHz background
    d = np.diff(x, prepend=0); w = int(sr*0.005); n = len(d)//w
    env = np.sqrt((d[:n*w].reshape(n, w)**2).mean(1))
    thr = max(env.max()*0.35, 1e-4); out = []; i = 0
    while i < n:
        if env[i] > thr:
            # refine within the window: first sample above 25% of local peak
            seg = np.abs(d[i*w:(i+4)*w]); k = int(np.argmax(seg > seg.max()*0.25)); out.append((i*w+k)/sr); i += int(0.2*sr/w)
        else: i += 1
    return out
res = {'streams': probe(mp4)}
v = [s for s in res['streams'] if s['codec_type']=='video'][0]
fps = eval(v['r_frame_rate']); res['fps'] = fps; res['frame_ms'] = 1000/fps
so, oo = onsets(pcm(src)), onsets(pcm(mp4))
res['source_onsets_s'] = [round(t,4) for t in so]; res['output_onsets_s'] = [round(t,4) for t in oo]
res['nominal_s'] = [1.0,2.5,4.0]
if len(so)==len(oo)==3:
    res['delta_vs_source_ms'] = [round((b-a)*1000,2) for a,b in zip(so,oo)]
    res['delta_vs_nominal_ms'] = [round((b-a)*1000,2) for a,b in zip([1.0,2.5,4.0],oo)]
    res['audio_sync_within_one_frame'] = bool(all(abs(x) <= res['frame_ms'] for x in res['delta_vs_source_ms']))
else: res['audio_sync_within_one_frame'] = False; res['note']='onset count mismatch'
# geometry: pixel diff of output frame vs the source frame at t=2.0s inside the measured text/handle rects
W,H = v['width'], v['height']
def frame(f, t, scale=None):
    vf = f'scale={W}:{H}'
    b = subprocess.check_output(['ffmpeg','-v','error','-ss',str(t),'-i',f,'-frames:v','1','-vf',vf,'-f','rawvideo','-pix_fmt','rgb24','-'])
    return np.frombuffer(b, dtype=np.uint8).reshape(H,W,3).astype(int)
m = json.load(open(meas))['final']; k = m['compScale']; sx = W/1920
rects = {}
for h in m['handles']:
    if h['label'] in ('Move Headline','Move Business name'):
        rects[h['label']] = [h['left']*k*sx, h['top']*k*sx, h['right']*k*sx, h['bottom']*k*sx]
geo = {}
for t in (2.0, 3.0):
    o = frame(mp4,t); s = frame(src,t); diff = (abs(o-s).sum(2) > 90)
    ys, xs = np.nonzero(diff)
    geo[str(t)] = {'changed_fraction': round(float(diff.mean()),4)}
    for name, r in rects.items():
        x0,y0,x1,y1 = [int(max(0,round(v))) for v in (r[0],r[1],min(W,r[2]),min(H,r[3]))]
        def ink(img):
            sub = img[y0:y1, x0:x1]; return round(float(((sub.min(2) >= 235) | (sub.max(2) <= 25)).mean()), 3) if sub.size else None
        geo[str(t)][name] = {'rect_px':[x0,y0,x1,y1], 'inside_frame': bool(r[0]>=-1 and r[1]>=-1 and r[2]<=W+1 and r[3]<=H+1), 'extreme_luma_px_output': ink(o), 'extreme_luma_px_source': ink(s)}
res['geometry'] = geo
print(json.dumps(res, indent=1))
