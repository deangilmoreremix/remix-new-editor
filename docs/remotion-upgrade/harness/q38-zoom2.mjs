import { domBox, canvasBox, diff, close, addScript } from './q38-dash.mjs'
import { PNG } from 'pngjs'; import fs from 'node:fs'
await addScript(fs.readFileSync('/tmp/claude-0/s/642985684886/scratchpad/q38/db.js', 'utf8'))
const fnSrc = fs.readFileSync(process.argv[4], 'utf8')
const c = JSON.parse(process.argv[2]); const a = await domBox(c); const b = await canvasBox(c, fnSrc); const Z = 6
console.log(diff(a, b))
const W = a.width, H = a.height; const o = new PNG({ width: W * Z, height: H * Z })
for (let y = 0; y < o.height; y++) for (let x = 0; x < o.width; x++) { const s = ((y / Z | 0) * W + (x / Z | 0)) * 4, d = (y * o.width + x) * 4; const da = 255 - a.data[s + 1], db = 255 - b.data[s + 1]; o.data[d] = 255 - da; o.data[d + 1] = 255 - Math.max(da, db) * 0 - (da + db) / 2 * 0; o.data[d] = 255 - db; o.data[d + 1] = 255 - da; o.data[d + 2] = 255 - Math.max(da, db) * 0 - 0; o.data[d + 2] = 255 - Math.min(da, db); o.data[d + 3] = 255 }
fs.writeFileSync(process.argv[3], PNG.sync.write(o)); await close()
