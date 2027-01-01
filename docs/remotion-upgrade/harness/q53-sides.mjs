import { domBox, close } from './q38-dash.mjs'
import { thinStarts } from './q53-thinrule.mjs'
const runs = (get, n) => { const out = []; let s = -1; for (let i = 0; i <= n; i++) { const on = i < n && get(i) < 128; if (on && s < 0) s = i; if (!on && s >= 0) { out.push([s, i - s]); s = -1 } } return out }
function runsOf(starts, bw) { const o = []; for (const s of [...starts].sort((a, b) => a - b)) { const l = o[o.length - 1]; if (l && s <= l[0] + l[1]) l[1] = Math.max(l[1], s + bw - l[0]); else o.push([s, bw]) } return o }
const res = {}
for (let t = 0; t < 120; t++) { const w = 40 + Math.floor(Math.random() * 300), h = 40 + Math.floor(Math.random() * 300), bw = 1 + (t % 3)
  const p = await domBox({ w, h, r: 0, bw, style: 'dotted', color: '#000' }); const e = Math.floor(bw / 2)
  const S = { top: [w, runs(i => p.data[((10 + e) * p.width + i) * 4 + 1], p.width)], bottom: [w, runs(i => p.data[((10 + h - 1 - e) * p.width + i) * 4 + 1], p.width)],
    left: [h, runs(i => p.data[(i * p.width + 10 + e) * 4 + 1], p.height)], right: [h, runs(i => p.data[(i * p.width + 10 + w - 1 - e) * 4 + 1], p.height)] }
  for (const [name, [len, got]] of Object.entries(S)) for (const rev of [0, 1]) {
    let st = thinStarts(len, bw); if (rev) st = st.map(s => len - bw - s)
    const pr = runsOf(st, bw).map(r => [r[0] + 10, r[1]]); const a = got.slice(1, -1), b = pr.slice(1, -1)
    const ok = a.length === b.length && a.every((r, i) => r[0] === b[i][0] && r[1] === b[i][1]); const k = `${name}${rev ? ':rev' : ''}`; res[k] = (res[k] || 0) + (ok ? 1 : 0) } }
console.log(res); await close()
