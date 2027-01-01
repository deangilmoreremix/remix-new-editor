import { execSync } from 'node:child_process'
import fs from 'node:fs'
import { domBox, canvasBox, close, addScript } from './q38-dash.mjs'
execSync(`../../../node_modules/.bin/esbuild ../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/dashedBorderCanvas.ts --bundle --format=iife --global-name=DB --outfile=/tmp/q53-db.js --log-level=error`)
await addScript(fs.readFileSync('/tmp/q53-db.js', 'utf8'))
const fn = `(ctx, c) => DB.strokeDashedBorder(ctx, { left: 0, top: 0, width: c.w, height: c.h }, c.r, c.bw, c.style, c.color)`
const c = JSON.parse(process.argv[2]); const [x0, y0, nx, ny] = process.argv[3].split(',').map(Number)
const d = await domBox(c), v = await canvasBox(c, fn)
for (const [nm, p] of [['DOM', d], ['CV', v]]) { console.log(nm); for (let y = y0; y < y0 + ny; y++) { let s = ''; for (let x = x0; x < x0 + nx; x++) s += String(p.data[((y + 10) * p.width + x + 10) * 4 + 1]).padStart(4); console.log(s) } }
await close()
