import { execSync } from 'node:child_process'
import fs from 'node:fs'
import { domBox, canvasBox, close, addScript } from './q38-dash.mjs'
execSync(`../../../node_modules/.bin/esbuild ../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/dashedBorderCanvas.ts --bundle --format=iife --global-name=DB --outfile=/tmp/q53-db.js --log-level=error`)
await addScript(fs.readFileSync('/tmp/q53-db.js', 'utf8'))
const fn = `(ctx, c) => DB.strokeDashedBorder(ctx, { left: 0, top: 0, width: c.w, height: c.h }, c.r, c.bw, c.style, c.color)`
const c = JSON.parse(process.argv[2])
const d = await domBox(c), v = await canvasBox(c, fn)
const show = (p, x0, y0, n) => { for (let y = y0; y < y0 + n; y++) { let s = ''; for (let x = x0; x < x0 + n; x++) s += p.data[(y * p.width + x) * 4 + 1] > 200 ? '.' : p.data[(y * p.width + x) * 4 + 1] > 100 ? '+' : '#'; console.log(s) } }
const corner = process.argv[3] || 'tl'
const x0 = corner.includes('r') ? 10 + c.w - 14 : 10, y0 = corner.includes('b') ? 10 + c.h - 14 : 10
console.log('DOM'); show(d, x0, y0, 14); console.log('CANVAS'); show(v, x0, y0, 14)
await close()
