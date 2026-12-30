// slice final53: Blink thin (<=3 px) dotted/dashes on square boxes: DOM dash runs per side vs pixel-snapped prediction (start = ceil(k*pitch) if gap > width else floor)
import { domBox, close } from './q38-dash.mjs'
const runs = (get, n) => { const out = []; let s = -1; for (let i = 0; i <= n; i++) { const on = i < n && get(i) < 128; if (on && s < 0) s = i; if (!on && s >= 0) { out.push([s - 10, i - s]); s = -1 } } return out }
export function fit(len, dash, gap) { const a = len + gap, minN = Math.floor(a / (dash + gap)), maxN = minN + 1
  const g0 = (len - minN * dash) / (minN - 1), g1 = (len - maxN * dash) / (maxN - 1)
  return Math.abs(g0 - gap) < Math.abs(g1 - gap) ? [minN, g0] : [maxN, g1] }
export function predict(len, bw, rev, rule) { const L = Math.floor(len); const [n, g] = fit(L, bw, bw); const o = []
  for (let k = 0; k < n; k++) { const x = k * (bw + g); const s = rule(x, g, bw); o.push(rev ? [len - s - bw, bw] : [s, bw]) } return rev ? o.reverse() : o }
const E = 1e-4
export const RULES = { cf: (x, g, bw) => (g > bw ? Math.ceil(x - E) : Math.floor(x + E)), floor: (x) => Math.floor(x + E), round: (x) => Math.round(x) }
if (process.argv[1].endsWith('q53-thin.mjs')) {
  const tally = {}; let n = 0; const sizes = []
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a))
  for (let i = 0; i < 24; i++) sizes.push([rnd(60, 400), rnd(50, 300)])
  for (const [w, h] of sizes) for (const bw of [1, 2, 3]) {
    const p = await domBox({ w, h, r: 0, bw, style: 'dotted', color: '#000' }); const e = Math.floor(bw / 2) + 10
    const sides = { top: [w, runs(i => p.data[(e * p.width + i) * 4 + 1], p.width)], bottom: [w, runs(i => p.data[((h - 1 - Math.floor(bw / 2) + 10) * p.width + i) * 4 + 1], p.width)],
      left: [h, runs(i => p.data[(i * p.width + e) * 4 + 1], p.height)], right: [h, runs(i => p.data[(i * p.width + (w - 1 - Math.floor(bw / 2) + 10)) * 4 + 1], p.height)] }
    for (const [name, [len, got]] of Object.entries(sides)) {
      // compare interior dashes only (corner dashes merge with the neighbour side): drop runs touching either end
      const inner = got.filter((r) => r[0] > 0 && r[0] + r[1] < len)
      for (const [m, rule] of Object.entries(RULES)) for (const rev of [false, true]) { const pr = predict(len, bw, rev, rule).filter((r) => r[0] > 0 && r[0] + r[1] < len)
        const ok = pr.length === inner.length && pr.every((r, i) => r[0] === inner[i][0] && r[1] === inner[i][1]); const key = `${bw}:${name}:${m}${rev ? ':rev' : ''}`; tally[key] = (tally[key] || 0) + (ok ? 1 : 0) }
      if (!process.env.QUIET) {} }
    n++ }
  console.log('boxes', n / 1); for (const k of Object.keys(tally).sort()) console.log(k, tally[k], '/', n / 3 | 0 ? '' : ''); await close() }
