// slice final38: per-box mismatch of the canvas dashed/dotted border (dashedBorderCanvas.ts) vs Chromium's own, over many sizes / radii / widths / colours.
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import { domBox, canvasBox, diff, close, addScript } from './q38-dash.mjs'
const src = '../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/dashedBorderCanvas.ts'
execSync(`../../../node_modules/.bin/esbuild ${src} --bundle --format=iife --global-name=DB --outfile=/tmp/claude-0/s/642985684886/scratchpad/q38/db.js --log-level=error`)
await addScript(fs.readFileSync('/tmp/claude-0/s/642985684886/scratchpad/q38/db.js', 'utf8'))
const fn = `(ctx, c) => DB.strokeDashedBorder(ctx, { left: 0, top: 0, width: c.w, height: c.h }, c.r, c.bw, c.style, c.color)`
const sizes = [[100, 60], [160, 100], [240, 135], [300, 200], [97, 61], [333, 177], [60, 60], [200, 40]]
const radii = [0, 3, 6, 8, 10, 14, 20, 35]; const widths = [1, 2, 3, 4, 6]; const colors = ['#000', '#c0392b']; const styles = ['dashed', 'dotted']
const only = process.argv[2] ? JSON.parse(process.argv[2]) : {}
let worst = 0, total = 0, count = 0; const rows = []
for (const style of only.styles ?? styles) for (const [w, h] of sizes) for (const r of only.radii ?? radii) for (const bw of only.widths ?? widths) {
  if (2 * bw >= Math.min(w, h)) continue
  const c = { w, h, r, bw, style, color: colors[(w + bw) % 2], scale: process.env.SCALE ? +process.env.SCALE : undefined }
  const a = await domBox(c); const b = await canvasBox(c, fn); const d = diff(a, b)
  rows.push({ ...c, n: d.n, s: d.s }); worst = Math.max(worst, d.n); total += d.n; count++
}
rows.sort((x, y) => y.n - x.n)
for (const r of rows.slice(0, +(process.env.TOP ?? 12))) console.log(JSON.stringify(r))
console.log('cases', count, 'worst px', worst, 'mean px', (total / count).toFixed(1))
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify({ cases: count, worst, mean: total / count, rows }, null, 0))
await close()
