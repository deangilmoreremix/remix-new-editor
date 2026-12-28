import subprocess, sys, struct, math, json
def pcm(path, sr=48000):
    raw = subprocess.run(['ffmpeg','-v','error','-i',path,'-vn','-ac','1','-ar',str(sr),'-f','s16le','-'],capture_output=True).stdout
    n=len(raw)//2
    return [v/32768 for v in struct.unpack('<%dh'%n, raw[:n*2])], sr
def rms_win(x, sr, t0, t1):
    a,b=int(t0*sr),int(t1*sr); seg=x[a:b]
    return math.sqrt(sum(v*v for v in seg)/max(1,len(seg)))
def onset(x, sr, thr=0.05, win=0.002, after=0.0):
    w=int(win*sr)
    i=int(after*sr)
    while i+w<len(x):
        if math.sqrt(sum(v*v for v in x[i:i+w])/w)>thr: return i/sr
        i+=w//2
    return None
if __name__=='__main__':
    p=sys.argv[1]
    x,sr=pcm(p)
    info=subprocess.run(['ffprobe','-v','error','-show_entries','stream=codec_name,codec_type,start_time,duration','-of','csv=p=0',p],capture_output=True,text=True).stdout
    print(info.strip())
    print('len',len(x)/sr)
    print('onset',onset(x,sr))
    for t in range(0,6): print(t, round(rms_win(x,sr,t+0.05,t+0.95),4))
