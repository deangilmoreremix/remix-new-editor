import {PNG} from 'pngjs'; import fs from 'node:fs'
const [a,b,x,y0,y1]=process.argv.slice(2); const p=PNG.sync.read(fs.readFileSync(a)), e=PNG.sync.read(fs.readFileSync(b))
for(let y=+y0;y<=+y1;y++){const k=(y*p.width+ +x)*4;console.log(y,'prev',[...p.data.slice(k,k+3)].join(','),'exp',[...e.data.slice(k,k+3)].join(','))}
