import json,sys
for f in sys.argv[1:]:
    d=json.load(open(f)); s=d['samples']; out=[]
    for i in range(2,len(s)-2):
        t=s[i]['t']
        if 0.5<t<5.4:
            nb=max(s[i-2]['rms'],s[i+2]['rms'])
            if s[i]['rms']<0.2*nb and nb>0.004: out.append(round(t,2))
    print(f.split('/')[-1],out)
