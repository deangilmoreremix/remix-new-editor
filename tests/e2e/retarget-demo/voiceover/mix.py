import subprocess, os, sys
from align import plan, SPEC, VO, CLIPS
os.makedirs('out', exist_ok=True)
# the video streams are copied from the clips; any audio already on them is not mapped (run this on the silent originals to be safe)
for k in SPEC:
    clip, segs, placed = plan(k)
    take = f'{VO}/{k}.mp3'
    n = len(placed)
    parts = [f'[1:a]asplit={n}' + ''.join(f'[s{i}]' for i in range(n))]
    for i, sg in enumerate(placed):
        d = sg['dur'] / sg['tempo']
        chain = f"[s{i}]atrim=start={sg['s']:.3f}:end={sg['e']:.3f},asetpts=PTS-STARTPTS"
        if sg['tempo'] > 1.001: chain += f",atempo={sg['tempo']:.3f}"
        chain += f",afade=t=in:d=0.03,afade=t=out:st={max(0,d-0.08):.3f}:d=0.08,adelay={int(sg['start']*1000)}:all=1[p{i}]"
        parts.append(chain)
    parts.append(''.join(f'[p{i}]' for i in range(n)) + f'amix=inputs={n}:normalize=0:dropout_transition=0,loudnorm=I=-16:TP=-1.5:LRA=11,apad[a]')
    cmd = ['ffmpeg','-y','-loglevel','error','-i',f'{CLIPS}/{k}.mp4','-i',take,'-filter_complex',';'.join(parts),
           '-map','0:v','-map','[a]','-c:v','copy','-c:a','aac','-b:a','64k','-ar','44100','-ac','1','-shortest','-movflags','+faststart',f'out/{k}.mp4']
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode: print(k, 'FAILED', r.stderr[:400]); sys.exit(1)
    dur = float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f'out/{k}.mp4']))
    print(f'{k}: {clip:.2f}s -> {dur:.2f}s, {os.path.getsize("out/"+k+".mp4")} bytes')
