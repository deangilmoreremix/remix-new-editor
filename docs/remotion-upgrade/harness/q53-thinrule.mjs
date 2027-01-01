// final53: thin dash start rule check against DOM over many lengths
import { domBox, close } from './q38-dash.mjs'
import { fit } from './q53-thin.mjs'
const runs = (get, n) => { const out = []; let s = -1; for (let i = 0; i <= n; i++) { const on = i < n && get(i) < 128; if (on && s < 0) s = i; if (!on && s >= 0) { out.push([s, i - s]); s = -1 } } return out }
export function thinStarts(len, bw) { const L = Math.floor(len); const [n] = fit(L, bw, bw); const p = 2 * bw; const R = (L - bw) - (n - 1) * p
  const A = p + (R > 0 ? 1 : R < 0 ? -1 : 0)
  if (R <= -bw && bw >= 3) { const g = n - 3; const o = [0]; for (let j = 0; j < g; j++) o.push(p + 1 + p * j); o.push(L - bw - 1, L - bw); return o }
  const o = [0]; for (let j = 0; j < n - 2; j++) o.push(A + p * j); o.push(L - bw); return o }
// merged runs from starts
function runsOf(starts, bw) { const o = []; for (const s of starts) { const l = o[o.length - 1]; if (l && s <= l[0] + l[1]) l[1] = Math.max(l[1], s + bw - l[0]); else o.push([s, bw]) } return o }
if (process.argv[1].endsWith('q53-thinrule.mjs')) { let bad = 0, tot = 0; const fails = []
  for (const bw of [1, 2, 3]) for (let len = 30 + (+process.argv[2] || 0); len < 420; len += 1 + (bw - 1) * 0) { if (len % 3 === 0 && bw === 1 && false) continue
    const p = await domBox({ w: len, h: 40, r: 0, bw, style: 'dotted', color: '#000' }); const e = Math.floor(bw / 2) + 10
    const got = runs(i => p.data[(e * p.width + i) * 4 + 1], p.width).map(r => [r[0] - 10, r[1]])
    const pr = runsOf(thinStarts(len, bw), bw); tot++
    // ignore the first and last run (corner merges)
    const a = got.slice(1, -1), b = pr.slice(1, -1); const ok = a.length === b.length && a.every((r, i) => r[0] === b[i][0] && r[1] === b[i][1]); if (!ok) { bad++; fails.push(`${bw}:${len}`) } }
  console.log('total', tot, 'bad', bad, fails.filter(f=>!f.startsWith("1:")).slice(0, 80).join(' ')); await close() }
