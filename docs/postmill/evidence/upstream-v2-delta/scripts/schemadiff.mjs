import {readFileSync,writeFileSync} from 'node:fs'
function parse(f){const t=readFileSync(f,'utf8');const out={model:{},enum:{}};const re=/^(model|enum)\s+(\w+)\s*\{([\s\S]*?)^\}/gm;let m;while((m=re.exec(t))){const body=m[3].split('\n').map(s=>s.trim()).map(s=>s.replace(/\s*\/\/.*$/,'').replace(/\s+/g,' ')).filter(s=>s&&!s.startsWith('//'));out[m[1]][m[2]]=body}return out}
const a=parse(process.argv[2]),b=parse(process.argv[3]);const r={};
for(const k of ['model','enum']){const A=a[k],B=b[k];r['new_'+k]=Object.keys(B).filter(x=>!(x in A));r['dropped_'+k]=Object.keys(A).filter(x=>!(x in B));r['altered_'+k]={};
 for(const n of Object.keys(B)) if(n in A){const sa=new Set(A[n]),sb=new Set(B[n]);const add=B[n].filter(x=>!sa.has(x)),del=A[n].filter(x=>!sb.has(x));if(add.length||del.length)r['altered_'+k][n]={added:add,removed:del}}}
writeFileSync(process.argv[4],JSON.stringify(r,null,1))
console.log('models pin',Object.keys(a.model).length,'v2',Object.keys(b.model).length,'new',r.new_model.length,'dropped',r.dropped_model.length,'altered',Object.keys(r.altered_model).length)
console.log('enums pin',Object.keys(a.enum).length,'v2',Object.keys(b.enum).length,'new',r.new_enum.length,'dropped',r.dropped_enum.length,'altered',Object.keys(r.altered_enum).length)
console.log('NEW',r.new_model.join(','));console.log('NEWENUM',r.new_enum.join(','));console.log('DROPPED',r.dropped_model,r.dropped_enum)
let rem=0;for(const [n,v] of Object.entries(r.altered_model)){for(const x of v.removed){ if(!/^@@/.test(x)) {rem++}}}
console.log('removed-lines',rem)
for(const [n,v] of Object.entries(r.altered_enum))console.log('ENUM',n,JSON.stringify(v))
for(const [n,v] of Object.entries(r.altered_model)){const rm=v.removed.filter(x=>true);if(rm.length)console.log('MODEL',n,'REMOVED',JSON.stringify(rm))}
