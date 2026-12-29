import { execSync } from 'node:child_process'
import fs from 'node:fs'
import { domBox, canvasBox, close, addScript } from './q38-dash.mjs'
execSync(`../../../node_modules/.bin/esbuild ../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/dashedBorderCanvas.ts --bundle --format=iife --global-name=DB --outfile=/tmp/q53-db.js --log-level=error`)
await addScript(fs.readFileSync('/tmp/q53-db.js', 'utf8'))
const fn = `(ctx, c) => DB.strokeDashedBorder(ctx, { left: 0, top: 0, width: c.w, height: c.h }, c.r, c.bw, c.style, c.color)`
const c = JSON.parse(process.argv[2]); const d = await domBox(c), v = await canvasBox(c, fn); const out = []
for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) { const k = (y * d.width + x) * 4; const a = d.data[k + 1], b = v.data[k + 1]; if (Math.abs(a - b) > 13) out.push(`(${x - 10},${y - 10}) dom ${a} cv ${b}`) }
const by = {}; for (const s of out) { const m = s.match(/\((-?\d+),(-?\d+)\)/); const k = (+m[2] < 20 ? "y" + m[2] : +m[2] > c.h - 20 ? "y" + (+m[2] - c.h) : "x" + (+m[1] < 20 ? m[1] : +m[1] - c.w)); by[k] = (by[k] || 0) + 1 } console.log(out.length, JSON.stringify(by)); await close()
