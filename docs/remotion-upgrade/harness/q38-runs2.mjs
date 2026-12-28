import { domBox, canvasBox, close } from './q38-dash.mjs'
import fs from 'node:fs'
import { addScript } from './q38-dash.mjs'
await addScript(fs.readFileSync('/tmp/claude-0/s/642985684886/scratchpad/q38/db.js', 'utf8'))
// subpixel dash edges along 4 centrelines: runs with coverage interpolation
function edges(p, line, horizontal) { const n = horizontal ? p.width : p.height; const cov = []; for (let i = 0; i < n; i++) { const k = horizontal ? (line * p.width + i) * 4 : (i * p.width + line) * 4; cov.push((255 - p.data[k + 1]) / 255) }
  const out = []; let i = 0
  while (i < n) { if (cov[i] > 0.04) { let j = i; let sum = 0; while (j < n && cov[j] > 0.04) { sum += cov[j]; j++ } const st = i + (1 - cov[i]); const en = j - (1 - cov[j - 1]); out.push([+st.toFixed(2), +en.toFixed(2)]); i = j } else i++ }
  return out }
const c = JSON.parse(process.argv[2]); const fnSrc = process.argv[3] ? fs.readFileSync(process.argv[3], 'utf8') : null
const m = 10 + Math.floor(c.bw / 2), far = (v) => 10 + v - 1 - Math.floor(c.bw / 2)
for (const [name, p] of [['dom', await domBox(c)], ...(fnSrc ? [['cv', await canvasBox(c, fnSrc)]] : [])]) {
  console.log(name, 'top', JSON.stringify(edges(p, m, true).map(([s, l]) => [+(s - 10).toFixed(2), +(l - 10).toFixed(2)])))
  console.log(name, 'bot', JSON.stringify(edges(p, far(c.h), true).map(([s, l]) => [+(s - 10).toFixed(2), +(l - 10).toFixed(2)])))
  console.log(name, 'left', JSON.stringify(edges(p, m, false).map(([s, l]) => [+(s - 10).toFixed(2), +(l - 10).toFixed(2)])))
  console.log(name, 'right', JSON.stringify(edges(p, far(c.w), false).map(([s, l]) => [+(s - 10).toFixed(2), +(l - 10).toFixed(2)])))
}
await close()
