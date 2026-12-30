import { domBox, close } from './q38-dash.mjs'
import { fit } from './q53-thin.mjs'
const runs = (get, n) => { const out = []; let s = -1; for (let i = 0; i <= n; i++) { const on = i < n && get(i) < 128; if (on && s < 0) s = i; if (!on && s >= 0) { out.push([s - 10, i - s]); s = -1 } } return out }
const bw = +process.argv[2]
for (let len = +process.argv[3]; len < +process.argv[4]; len++) {
  const p = await domBox({ w: len, h: 40, r: 0, bw, style: 'dotted', color: '#000' }); const e = Math.floor(bw / 2) + 10
  // use a middle row of the LEFT-free area: top side sampled at row e; ignore corner merge by reading y= e from x
  const got = runs(i => p.data[(e * p.width + i) * 4 + 1], p.width)
  const iv = []; for (let i = 1; i < got.length; i++) iv.push(got[i][0] - got[i - 1][0])
  const [n, g] = fit(Math.floor(len), bw, bw)
  // compress
  const rl = []; for (const v of iv) { if (rl.length && rl[rl.length - 1][0] === v) rl[rl.length - 1][1]++; else rl.push([v, 1]) }
  console.log(String(len).padStart(4), 'N', n, 'g', g.toFixed(3), 'lens', [...new Set(got.map(r => r[1]))].join(','), rl.map(a => a.join('x')).join(' '))
}
await close()
