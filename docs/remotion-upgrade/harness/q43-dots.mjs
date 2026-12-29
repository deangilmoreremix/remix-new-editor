import { execSync } from 'node:child_process'
import fs from 'node:fs'
import { domBox, canvasBox, close, addScript } from './q38-dash.mjs'
const src = '../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/dashedBorderCanvas.ts'
execSync(`../../../node_modules/.bin/esbuild ${src} --bundle --format=iife --global-name=DB --outfile=/tmp/claude-0/s/642985684886/scratchpad/q38/db.js --log-level=error`)
await addScript(fs.readFileSync('/tmp/claude-0/s/642985684886/scratchpad/q38/db.js', 'utf8'))
const fn = `(ctx, c) => DB.strokeDashedBorder(ctx, { left: 0, top: 0, width: c.w, height: c.h }, c.r, c.bw, c.style, c.color)`
function runs(p, line, horizontal) { const out = []; let cur = null; const n = horizontal ? p.width : p.height
  for (let i = 0; i < n; i++) { const k = horizontal ? (line * p.width + i) * 4 : (i * p.width + line) * 4; const v = 255 - p.data[k + 1]; if (v > 128) { if (!cur) cur = i; } else if (cur !== null) { out.push((cur + i) / 2 - 10); cur = null } }
  return out }
for (const c of JSON.parse(process.argv[2])) {
  const d = await domBox(c), v = await canvasBox(c, fn); const m = Math.floor(10 + c.bw / 2)
  for (const [nm, line, h] of [['top', m, true], ['left', m, false], ['bottom', 10 + c.h - Math.ceil(c.bw / 2) , true], ['right', 10 + c.w - Math.ceil(c.bw / 2), false]]) {
    const a = runs(d, line, h), b = runs(v, line, h)
    console.log(JSON.stringify(c), nm, 'DOM n', a.length, 'canvas n', b.length)
    console.log(' dom', a.map((x) => x.toFixed(1)).join(' ')); console.log(' cv ', b.map((x) => x.toFixed(1)).join(' '))
  }
}
await close()
