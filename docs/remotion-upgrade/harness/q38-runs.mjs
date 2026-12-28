import { domBox, close } from './q38-dash.mjs'
function runs(p, line, horizontal) { const out = []; let cur = null; const n = horizontal ? p.width : p.height
  for (let i = 0; i < n; i++) { const k = horizontal ? (line * p.width + i) * 4 : (i * p.width + line) * 4; const v = 255 - p.data[k + 1]; if (v > 128) { if (!cur) cur = { s: i, v: [] }; cur.v.push(v) } else if (cur) { out.push([cur.s, i - cur.s]); cur = null } }
  return out }
for (const c of JSON.parse(process.argv[2])) { const p = await domBox(c); const m = Math.floor(10 + c.bw / 2)
  console.log(JSON.stringify(c)); console.log(' top', JSON.stringify(runs(p, m, true).map(([s, l]) => [s - 10, l]))); console.log(' left', JSON.stringify(runs(p, m, false).map(([s, l]) => [s - 10, l]))) }
await close()
