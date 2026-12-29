// slice final53: fractional box sizes. DOM box (fractional w/h at an integer origin) vs canvas drawn on the pixel-snapped box. usage: node q53-frac.mjs [snap|raw] [seed]
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import { domBox, canvasBox, diff, close, addScript } from './q38-dash.mjs'
execSync(`../../../node_modules/.bin/esbuild ../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/dashedBorderCanvas.ts --bundle --format=iife --global-name=DB --outfile=/tmp/q53-db.js --log-level=error`)
await addScript(fs.readFileSync('/tmp/q53-db.js', 'utf8'))
const mode = process.argv[2] || 'snap'
const fn = mode === 'snap' ? `(ctx, c) => DB.strokeDashedBorder(ctx, { left: 0, top: 0, width: Math.round(10 + c.w) - 10, height: Math.round(10 + c.h) - 10 }, c.r, c.bw, c.style, c.color)`
  : `(ctx, c) => DB.strokeDashedBorder(ctx, { left: 0, top: 0, width: c.w, height: c.h }, c.r, c.bw, c.style, c.color)`
let s = +(process.argv[3] || 7); const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648 }
const cases = []
for (let i = 0; i < 48; i++) cases.push({ w: +(60 + rnd() * 300).toFixed(2), h: +(60 + rnd() * 200).toFixed(2), r: [0, 0, 10, 24][i % 4], bw: [1, 2, 3, 4, 5, 6][Math.floor(i / 4) % 6], style: 'dotted', color: '#000' })
let tot = 0, worst = 0; const by = {}
for (const c of cases) { const d = diff(await domBox(c), await canvasBox(c, fn)); tot += d.n; worst = Math.max(worst, d.n); const k = (c.r ? 'round' : 'square') + ' bw' + c.bw; (by[k] ||= []).push(d.n); if (process.argv[4]) console.log(JSON.stringify([c.w, c.h, c.r, c.bw]), d.n) }
for (const k of Object.keys(by).sort()) console.log(k, 'n', by[k].length, 'mean', (by[k].reduce((a, b) => a + b, 0) / by[k].length).toFixed(0), 'max', Math.max(...by[k]))
console.log('TOTAL', tot, 'mean', (tot / cases.length).toFixed(0), 'worst', worst, mode)
await close()
