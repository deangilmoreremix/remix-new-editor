import subprocess, sys, json
# usage: mux.py <video> <out> <total_s> <clips_dir_map json: list of [file, caption_start]>
video, out, plan = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
def dur(f): return float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f]).decode())
t=0.0; items=[]
for f,cap,force in plan:
    start = force if force is not None else max(cap-0.3, t+0.15)
    start = max(start, t+0.15) if t else start
    d=dur(f); items.append((f,start,d)); t=start+d
    print(f'{f}: {start:.2f}-{t:.2f} (caption {cap})')
args=['ffmpeg','-v','error','-y','-i',video]
for f,_,_ in items: args+=['-i',f]
fc=''.join(f'[{i+1}:a]adelay={int(s*1000)}|{int(s*1000)},volume=1.0[a{i}];' for i,(f,s,_) in enumerate(items))
fc+=''.join(f'[a{i}]' for i in range(len(items)))+f'amix=inputs={len(items)}:normalize=0:duration=longest,loudnorm=I=-18:TP=-1.5:LRA=11,apad[aout]'
args+=['-filter_complex',fc,'-map','0:v','-map','[aout]','-c:v','copy','-c:a','aac','-b:a','128k','-shortest','-movflags','+faststart',out]
subprocess.check_call(args)
