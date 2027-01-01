#!/usr/bin/env python3
"""Usage: probefiles.py <dir> [results.json]  - ffprobe + full ffmpeg decode of every video in <dir>; prints a markdown table
(codec_name, pix_fmt, size, container, video bitrate computed from the packets, requested bitrate from results.json when known)."""
import subprocess, sys, json, os, glob
d = sys.argv[1]
req = {}
if len(sys.argv) > 2 and os.path.exists(sys.argv[2]):
    for k, v in json.load(open(sys.argv[2])).items():
        req[k] = (v.get('options') or {}).get('videoBitrate') or (v.get('requested') or {}).get('videoBitrate')
rows = []
for f in sorted(glob.glob(os.path.join(d, '*.*'))):
    if f.endswith(('.json', '.png')): continue
    j = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', f], capture_output=True, text=True).stdout or '{}')
    v = next((s for s in j.get('streams', []) if s['codec_type'] == 'video'), None)
    if not v: continue
    pk = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=size', '-of', 'csv=p=0', f], capture_output=True, text=True).stdout.split()
    dur = float(j['format'].get('duration', 0)) or 1
    vbr = sum(int(x) for x in pk if x.isdigit()) * 8 / dur
    dec = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-f', 'null', '-'], capture_output=True, text=True)
    name = os.path.splitext(os.path.basename(f))[0]
    r = req.get(name)
    rows.append((os.path.basename(f), j['format']['format_name'].split(',')[0], v['codec_name'], v['pix_fmt'], f"{v['width']}x{v['height']}", f"{dur:.2f}s", f"{vbr/1000:.0f} kbps", f"{r/1000:.0f} kbps" if r else '-', 'clean' if not dec.stderr.strip() else 'ERRORS'))
print('| file | container | codec_name | pix_fmt | size | duration | video bitrate (packets) | requested | full decode |')
print('|---|---|---|---|---|---|---|---|---|')
for r in rows: print('| ' + ' | '.join(r) + ' |')
