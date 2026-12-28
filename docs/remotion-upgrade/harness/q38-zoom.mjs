import { domBox, close } from './q38-dash.mjs'
import { PNG } from 'pngjs'; import fs from 'node:fs'
const c = JSON.parse(process.argv[2]); const p = await domBox(c); const Z = +process.argv[4] || 5
const o = new PNG({ width: p.width * Z, height: p.height * Z })
for (let y = 0; y < o.height; y++) for (let x = 0; x < o.width; x++) { const s = ((y / Z | 0) * p.width + (x / Z | 0)) * 4, d = (y * o.width + x) * 4; for (let i = 0; i < 4; i++) o.data[d + i] = p.data[s + i] }
fs.writeFileSync(process.argv[3], PNG.sync.write(o)); await close()
