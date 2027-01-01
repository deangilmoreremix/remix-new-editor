import re,os,glob,json,sys
PD='/home/user/remix-new-editor/services/postmill/patches'
W=sys.argv[1]
alias={'@postmill-ai/nestjs-libraries/':'libraries/nestjs-libraries/src/','@postmill-ai/backend/':'apps/backend/src/','@postmill-ai/frontend/':'apps/frontend/src/','@postmill-ai/helpers/':'libraries/helpers/src/','@postmill-ai/react/':'libraries/react-shared-libraries/src/'}
newfiles=[]
for p in sorted(glob.glob(PD+'/*.patch')):
    t=open(p).read()
    for m in re.finditer(r'^--- (?:/dev/null|a/\S+)\t1970-01-01[^\n]*\n\+\+\+ b/(\S+)|^--- /dev/null[^\n]*\n\+\+\+ b/(\S+)',t,re.M): newfiles.append((os.path.basename(p),(m.group(1) or m.group(2))))
def resolve(base):
    for ext in ('','.ts','.tsx','/index.ts','/index.tsx','.js','.json','.d.ts'):
        if os.path.exists(base+ext) and (ext!='' or os.path.isfile(base)): return True
    return False
bad=[]
tot=0
for pn,f in newfiles:
    fp=os.path.join(W,f)
    if not os.path.exists(fp) or not f.endswith(('.ts','.tsx')): continue
    src=open(fp).read()
    for m in re.finditer(r"""(?:from|import\()\s*['"]([^'"]+)['"]""",src):
        s=m.group(1); tot+=1
        if s.startswith('.'):
            ok=resolve(os.path.normpath(os.path.join(os.path.dirname(fp),s)))
        else:
            ok=True
            for a,b in alias.items():
                if s.startswith(a): ok=resolve(os.path.join(W,b+s[len(a):])); break
            else:
                m2=re.match(r'@postmill-ai/provider-kernel',s)
        if not ok: bad.append((pn,f,s))
print('new files from patches',len(newfiles),'imports checked',tot,'unresolved',len(bad))
for b in bad: print(b)

# named-import symbol presence (crude: identifier must appear in the resolved file)
miss=[]
def find(base):
    for ext in ('.ts','.tsx','/index.ts','/index.tsx',''):
        if os.path.isfile(base+ext): return base+ext
for pn,f in newfiles:
    fp=os.path.join(W,f)
    if not os.path.exists(fp) or not f.endswith(('.ts','.tsx')): continue
    src=open(fp).read()
    for m in re.finditer(r"import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['\"]([^'\"]+)['\"]",src):
        names=[n.strip().split(' as ')[0].replace('type ','').strip() for n in m.group(1).split(',') if n.strip()]
        s=m.group(2)
        if s.startswith('.'): tgt=find(os.path.normpath(os.path.join(os.path.dirname(fp),s)))
        else:
            tgt=None
            for a,b in alias.items():
                if s.startswith(a): tgt=find(os.path.join(W,b+s[len(a):]))
        if not tgt: continue
        t=open(tgt).read()
        for n in names:
            if not re.search(r'\b'+re.escape(n)+r'\b',t): miss.append((f,s,n))
print('named symbols not found in target module:',len(miss))
for x in miss: print(x)
