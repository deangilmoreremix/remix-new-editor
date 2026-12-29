import { domBox, close } from './q38-dash.mjs'
import { fit } from './q53-thin.mjs'
const runs = (get, n) => { const out = []; let s = -1; for (let i = 0; i <= n; i++) { const on = i < n && get(i) < 128; if (on && s < 0) s = i; if (!on && s >= 0) { out.push([s - 10, i - s]); s = -1 } } return out }
const bw = +process.argv[2]
for (let len = +process.argv[3]; len < +process.argv[4]; len += +(process.argv[5] || 1)) {
  const p = await domBox({ w: len, h: 40, r: 0, bw, style: 'dotted', color: '#000' }); const e = Math.floor(bw / 2) + 10
  const got = runs(i => p.data[(e * p.width + i) * 4 + 1], p.width)
  const [n, g] = fit(len, bw, bw)
  // per k: observed start minus k*pitch
  const out = []; let gi = 0
  for (let k = 1; k < n - 1; k++) { const x = k * (bw + g); const m = got.find(r => Math.abs(r[0] - x) < 1.2); out.push(m ? (m[0] - x).toFixed(2) : '?') }
  const lo = Math.min(...out.filter(v => v !== '?').map(Number)), hi = Math.max(...out.filter(v => v !== '?').map(Number))
  console.log(len, 'N', n, 'gap', g.toFixed(4), 'runs', got.length, 'delta range', lo, hi, 'len last', got[got.length-1], 'first3', JSON.stringify(got.slice(0,4)))
}
await close()
