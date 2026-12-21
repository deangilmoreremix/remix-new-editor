import re,sys,json,glob,os
res={}
for f in sorted(glob.glob(sys.argv[1]+'/'+sys.argv[2]+'-*.txt')):
    name=os.path.basename(f)[len(sys.argv[2])+1:-4]
    cur=None; files={}
    for line in open(f):
        m=re.match(r'(checking file|patching file) (.*)',line)
        if m: cur=m.group(2).strip(); files.setdefault(cur,{'clean':0,'offset':0,'fuzz':0,'failed':0,'missing':False}); continue
        m=re.match(r"can't find file to patch",line) or re.match(r'The text leading up',line)
        if line.startswith("can't find file") : continue
        if cur is None: continue
        if re.match(r'Hunk #\d+ FAILED',line): files[cur]['failed']+=1
        elif re.match(r'Hunk #\d+ succeeded at \d+ with fuzz',line): files[cur]['fuzz']+=1
        elif re.match(r'Hunk #\d+ succeeded at \d+ \(offset',line): files[cur]['offset']+=1
        elif re.search(r'No such file|file to patch|Skipping patch',line): files[cur]['missing']=True
    # count clean files
    s={'files':len(files),'files_clean':0,'files_offset_only':0,'files_fuzz':0,'files_failed':0,'files_missing':0,'failed_files':[]}
    for k,v in files.items():
        if v['missing']: s['files_missing']+=1; s['failed_files'].append(k+' (MISSING)')
        elif v['failed']: s['files_failed']+=1; s['failed_files'].append(f"{k} ({v['failed']} hunk(s) FAILED)")
        elif v['fuzz']: s['files_fuzz']+=1
        elif v['offset']: s['files_offset_only']+=1
        else: s['files_clean']+=1
    res[name]=s
json.dump(res,open(sys.argv[3],'w'),indent=1)
for n,s in res.items(): print(n,{k:v for k,v in s.items() if k!='failed_files'}); [print('   ',x) for x in s['failed_files']]
