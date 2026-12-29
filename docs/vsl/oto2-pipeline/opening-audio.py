# narration (per line, so scene times are exact) + CC0 music + synthesized effects
import json,numpy as np,soundfile as sf,subprocess
from kokoro_onnx import Kokoro
K='/tmp/claude-0/s/884952915608/scratchpad/kk/'
k=Kokoro(K+'kokoro-v1.0.onnx',K+'voices-v1.0.bin')
L=[('a',"Hey Sarah!",.35),
('b',"Yes, you, Sarah, at the flower shop.",.20),
('c',"I made this for you.",.55),
('d',"Still watching? Of course you are. It said your name.",.35),
('e',"Now picture every business on your list opening a video that does that.",.40),
('f',"Great videos don't pay anybody until the right person sees them.",.35),
('g',"In the next few minutes, I'll show you how to get yours",.05),
('h',"seen,",.15),
('i',"opened",.15),
('j',"and answered.",.70)]
sr=24000; t=0.15; vo=[]; T={}
for key,text,gap in L:
    s,_=k.create(text,voice='am_michael',speed=1.12,lang='en-us')
    i=np.where(np.abs(s)>.01)[0]; s=s[max(i[0]-600,0):i[-1]+1800]
    T[key]=[round(t,2),round(t+len(s)/sr,2),text]; vo.append((t,s)); t+=len(s)/sr+gap
D=round(t,2); T['end']=D; json.dump(T,open('t.json','w'))
def rs(x): return np.interp(np.arange(0,len(x),sr/48000),np.arange(len(x)),x)
SR=48000; N=int(D*SR); v=np.zeros(N)
for a,s in vo:
    s=rs(s); i=int(a*SR); v[i:i+len(s)]+=s[:N-i]
v*=0.8/np.abs(v).max()
subprocess.run(['ffmpeg','-v','error','-y','-stream_loop','1','-i','/home/user/deangilmoreremix/openhiggsbolt/video/personalized-gallery/public/music/cyberpunk-moonlight-sonata.mp3','-t',str(D),'-ar','48000','-ac','1','m.wav'],check=True)
m,_=sf.read('m.wav'); m=np.pad(m[:N],(0,max(0,N-len(m))))
env=np.convolve((np.abs(v)>.02).astype(float),np.ones(9600)/9600,'same')
m*=0.8/np.abs(m).max(); m*=0.42-0.27*np.clip(env*2,0,1)
m[:2400]*=np.linspace(0,1,2400); m[-SR:]*=np.linspace(1,0,SR)
rng=np.random.default_rng(1); fx=np.zeros(N)
def put(a,x,g):
    i=max(int(a*SR),0); x=x[:N-i]; fx[i:i+len(x)]+=x*g
def whoosh():
    n=int(.35*SR); x=rng.standard_normal(n); x=np.convolve(x,np.ones(24)/24,'same'); return x*np.sin(np.linspace(0,np.pi,n))**3*2.5
def hit():
    t=np.arange(int(.5*SR))/SR; return np.sin(2*np.pi*(90*t-60*t*t))*np.exp(-t*9)+rng.standard_normal(len(t))*np.exp(-t*60)*.3
def pop():
    t=np.arange(int(.09*SR))/SR; return np.sin(2*np.pi*1150*t)*np.exp(-t*45)
put(T['a'][0],hit(),.3); put(T['a'][0],pop(),.35)
for k in range(5): put(T['e'][0]+k*.62,pop(),.3); put(T['e'][0]+k*.62-.15,whoosh(),.12)
for key in 'fg': put(T[key][0]-.2,whoosh(),.16)
for key in 'hij': put(T[key][0],hit(),.3)
mix=v+m+fx; mix/=max(1,np.abs(mix).max()/0.97)
sf.write('media/mix.wav',mix,SR); print(D,{k:T[k][:2] for k in T if k!='end'})
