import { domBox, canvasBox, close } from './q38-dash.mjs'
const dom = await domBox({ w: 300, h: 200, r: 14, bw: 5, style: 'dotted', color: '#000' })
const ref = (x, y) => dom.data[((y + 10) * dom.width + x + 10) * 4 + 1]
const X0 = 60, NX = 8, NY = 6
const V = {}
for (const ang of [0, 1, 2, 3, 4, 5, 6, 7]) for (const ccw of [false, true]) V[`arc${ang}${ccw ? 'c' : ''}`] = (cx) => `(ctx)=>{ctx.fillStyle='#000';ctx.beginPath();ctx.arc(${cx},2,2.5,${ang * Math.PI / 4},${ang * Math.PI / 4 + (ccw ? -1 : 1) * 2 * Math.PI},${ccw});ctx.fill()}`
for (const [k, f] of Object.entries(V)) { let best = [1e9, 0]
  for (let cx = 63.9; cx <= 64.2; cx += 0.01) { const p = await canvasBox({ w: 100, h: 40 }, f(cx.toFixed(3))); let s = 0
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) s += Math.abs(ref(X0 + x, y) - p.data[((y + 10) * p.width + X0 + x + 10) * 4 + 1]); if (s < best[0]) best = [s, cx] }
  console.log(k, 'best L1', best[0], 'cx', best[1].toFixed(2)) }
await close()
