# narration (per line, so scene times are exact) + CC0 music + synthesized effects
import json,numpy as np,soundfile as sf,subprocess
from kokoro_onnx import Kokoro
K='/tmp/claude-0/s/884952915608/scratchpad/kk/'
k=Kokoro(K+'kokoro-v1.0.onnx',K+'voices-v1.0.bin')
L=[('a',"Stop! Don't close this page yet!",.30),
('b',"You can make the video.",.25),
('c',"Now what happens when they ask for the photos?",.15),
('d',"The voice?",.15),
('e',"The post?",.40),
('f',"Right now, that's five different apps, and a lost evening.",.45),
('g',"Give me a few minutes,",.10),
('h',"and I'll show you one workspace",.10),
('i',"that takes an idea",.05),
('j',"all the way to published.",.70)]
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
for key in 'bcde': put(T[key][0],pop(),.3); put(T[key][0]-.2,whoosh(),.14)
put(T['a'][0],hit(),.45)
for k in range(5): put(T['f'][0]+.3+k*.38,pop(),.35)
for key in 'gh': put(T[key][0]-.2,whoosh(),.16)
put(T['h'][0],hit(),.3); put(T['j'][0],hit(),.35)
mix=v+m+fx; mix/=max(1,np.abs(mix).max()/0.97)
sf.write('media/mix.wav',mix,SR); print(D,{k:T[k][:2] for k in T if k!='end'})
