import { execSync } from 'node:child_process'
import fs from 'node:fs'
import { domBox, close, addScript } from './q38-dash.mjs'
const DB = await import('/tmp/claude-0/s/642985684886/scratchpad/q38/dbm.mjs')
// weighted centroids of dots along a band of rows [y0,y1)
function dots(p, y0, y1, x0, x1) { const col = []; for (let x = x0; x < x1; x++) { let s = 0; for (let y = y0; y < y1; y++) s += 255 - p.data[(y * p.width + x) * 4 + 1]; col.push(s) }
  const out = []; let cur = null; for (let i = 0; i < col.length; i++) { if (col[i] > 40) { if (!cur) cur = { w: 0, m: 0 }; cur.w += col[i]; cur.m += col[i] * (i + x0) } else if (cur) { out.push(cur.m / cur.w + 0.5); cur = null } } return out }
const cases = []
for (const [w, h] of [[300, 200], [333, 177], [240, 135], [160, 100]]) for (const r of [8, 14, 20]) for (const bw of [4, 6]) cases.push({ w, h, r, bw, style: 'dotted', color: '#000' })
for (const c of cases) {
  const p = await domBox(c)
  const inset = Math.floor(c.bw / 2)
  const top = dots(p, 10, 10 + c.bw, 10 + c.r + 4, 10 + c.w - c.r - 4).map((x) => x - 10)
  // regress pitch on straight part
  const n = top.length; const pitch = (top[n - 1] - top[0]) / (n - 1)
  const cw = c.w - 2 * inset, ch = c.h - 2 * inset, cr = c.r - inset
  const L = DB.skiaRRectLength(cw, ch, cr)
  const pat = DB.dashPattern('dotted', c.bw, L)
  const Lg = Math.PI // placeholder
  console.log(JSON.stringify({ w: c.w, h: c.h, r: c.r, bw: c.bw }), 'DOM pitch', pitch.toFixed(4), 'ours', pat.intervals[1].toFixed(4), 'L', L.toFixed(2), 'N', (L / pat.intervals[1]).toFixed(2), 'DOM L=pitch*N', (pitch * Math.round(L / pat.intervals[1])).toFixed(2), 'diff', (L - pitch * Math.round(L / pat.intervals[1])).toFixed(2))
}
await close()
