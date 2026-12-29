import { execSync } from 'node:child_process'
import fs from 'node:fs'
import { domBox, canvasBox, diff, close, addScript } from './q38-dash.mjs'
import { comps } from './q50-dots.mjs'

execSync(`../../../node_modules/.bin/esbuild ../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/dashedBorderCanvas.ts --bundle --format=iife --global-name=DB --outfile=/tmp/q50-db.js --log-level=error`)
await addScript(fs.readFileSync('/tmp/q50-db.js','utf8'))
const fn = `(ctx, c) => DB.strokeDashedBorder(ctx, { left: 0, top: 0, width: c.w, height: c.h }, c.r, c.bw, c.style, c.color)`
const cases = process.argv[2] ? JSON.parse(process.argv[2]) : []
if (!cases.length) for (const [w, h] of [[300, 200], [333, 177], [240, 135], [160, 100], [217, 143], [400, 260]]) for (const r of [8, 14, 20, 30]) for (const bw of [4, 5, 6]) cases.push({ w, h, r, bw, style: 'dotted', color: '#000' })
let tot = 0, worst = 0
for (const c of cases) {
  const d = await domBox(c), v = await canvasBox(c, fn); const df = diff(d, v)
  tot += df.n; worst = Math.max(worst, df.n)
  const a = comps(d), b = comps(v)
  // match each dom dot to nearest canvas dot
  let mx = 0, sx = 0, sy = 0; const off = []
  for (const q of a) { let best = 1e9, bq; for (const o of b) { const dd = Math.hypot(o[0]-q[0], o[1]-q[1]); if (dd < best) { best = dd; bq = o } } mx = Math.max(mx, best); sx += bq[0]-q[0]; sy += bq[1]-q[1]; off.push([q, bq]) }
  if (process.argv[3]) console.log(JSON.stringify([c.w,c.h,c.r,c.bw]), 'N dom', a.length, 'cv', b.length, 'diffpx', df.n, 'maxd', mx.toFixed(2))
  else console.log(JSON.stringify([c.w,c.h,c.r,c.bw]), 'N dom', a.length, 'cv', b.length, 'diffpx', df.n, 'maxdot', mx.toFixed(2))
}
console.log('TOTAL', tot, 'mean', (tot/cases.length).toFixed(0), 'worst', worst)
await close()
