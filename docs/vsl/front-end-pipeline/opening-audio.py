# narration (per line, so scene times are exact) + CC0 music + synthesized effects
import json,numpy as np,soundfile as sf,subprocess
from kokoro_onnx import Kokoro
K='/tmp/claude-0/s/884952915608/scratchpad/kk/'
k=Kokoro(K+'kokoro-v1.0.onnx',K+'voices-v1.0.bin')
L=[('a',"Monday morning. A coffee shop owner sits down with her first cup.",.10),
('b',"Forty messages. All saying the same thing!",.12),
('c',"Delete. Delete. Delete!",.30),
('d',"If that's your pitch, you just got deleted.",.45),
('e',"So don't send a pitch. Send her HER video!",.15),
('f',"Her name!",.05),('g',"Her colors!",.05),('h',"Her offer!",.20),
('i',"Now, which message would you open?",.35),
('j',"Stay with me! Find the business.",.05),
('k',"Pull in its brand.",.10),
('l',"Make their video. No camera. No filming!",.60)]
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
b=T['b']
for n in range(12): put(b[0]+n*(b[1]-b[0])/12,pop(),.22)
c=T['c']
for n in range(3): put(c[0]+n*(c[1]-c[0])/3,hit(),.35)
for key in 'deijkl': put(T[key][0]-.2,whoosh(),.16)
for key in 'efgh': put(T[key][0],hit(),.22)
mix=v+m+fx; mix/=max(1,np.abs(mix).max()/0.97)
sf.write('media/mix.wav',mix,SR); print(D,{k:T[k][:2] for k in T if k!='end'})
