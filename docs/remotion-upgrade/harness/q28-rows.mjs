import {PNG} from 'pngjs'; import fs from 'node:fs'
const [a,b]=process.argv.slice(2); const p=PNG.sync.read(fs.readFileSync(a)), e=PNG.sync.read(fs.readFileSync(b))
const W=p.width,H=p.height; const rows=new Array(H).fill(0)
const out=new PNG({width:W,height:H})
for(let y=0;y<H;y++)for(let x=0;x<W;x++){const k=(y*W+x)*4;const d=Math.abs(p.data[k]-e.data[k])+Math.abs(p.data[k+1]-e.data[k+1])+Math.abs(p.data[k+2]-e.data[k+2]);if(d>40)rows[y]++;out.data[k]=out.data[k+1]=out.data[k+2]=d>40?255:Math.min(80,d);out.data[k+3]=255}
fs.writeFileSync(process.env.DIFFOUT||'/tmp/diff.png',PNG.sync.write(out))
let tot=rows.reduce((s,v)=>s+v,0);console.log('W,H',W,H,'total',tot)
// bands
const big=rows.map((v,y)=>[y,v]).filter(([y,v])=>v>200); console.log('rows>200:',big.map(([y,v])=>y+':'+v).join(' '))
let bands=[],cur=null;for(let y=0;y<H;y++){if(rows[y]>0){if(!cur)cur=[y,y,0];cur[1]=y;cur[2]+=rows[y]}else if(cur){bands.push(cur);cur=null}}if(cur)bands.push(cur)
console.log(bands.filter(b=>b[2]>1500).map(b=>b.join('-')).join(' | '))
