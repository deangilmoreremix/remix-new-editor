import { domBox, close } from './q38-dash.mjs'
// connected components of dark pixels -> weighted centroids (offset by -10)
export function comps(p) { const W = p.width, H = p.height, seen = new Uint8Array(W * H), out = []
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (seen[i] || 255 - p.data[i * 4 + 1] < 20) continue
    let sw = 0, sx = 0, sy = 0; const st = [i]; seen[i] = 1
    while (st.length) { const j = st.pop(); const jx = j % W, jy = (j - jx) / W; const v = 255 - p.data[j * 4 + 1]; sw += v; sx += v * (jx + 0.5); sy += v * (jy + 0.5)
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) { const nx = jx + dx, ny = jy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const k = ny * W + nx; if (!seen[k] && 255 - p.data[k * 4 + 1] >= 20) { seen[k] = 1; st.push(k) } } }
    out.push([sx / sw - 10, sy / sw - 10, sw]) }
  return out }
if (process.argv[1].endsWith('q50-dots.mjs')) {
const DB = await import('/tmp/q50-dbm.mjs')
const cases = []
for (const [w, h] of [[300, 200], [333, 177], [240, 135], [160, 100], [217, 143], [400, 260]]) for (const r of [8, 14, 20, 30]) for (const bw of [4, 5, 6, 8]) cases.push({ w, h, r, bw, style: 'dotted', color: '#000' })
for (const c of cases) {
  const p = await domBox(c); const cs = comps(p)
  const inset = Math.floor(c.bw / 2), cw = c.w - 2 * inset, ch = c.h - 2 * inset, cr = Math.max(0, c.r - inset)
  const L = DB.skiaRRectLength(cw, ch, cr)
  // top-side dots (y near inset+bw/2... centre line y=inset)
  const top = cs.filter((d) => Math.abs(d[1] - inset) < 1.5 && d[0] > c.r + 3 && d[0] < c.w - c.r - 3).map((d) => d[0]).sort((a, b) => a - b)
  const pitch = top.length > 1 ? (top[top.length - 1] - top[0]) / (top.length - 1) : 0
  // closed-path start: (inset+cr, inset). phase = first top dot x - start
  const first = cs.filter((d) => Math.abs(d[1] - inset) < 1.5 && d[0] >= inset + cr - 3).map((d) => d[0]).sort((a, b) => a - b)[0]
  console.log(JSON.stringify([c.w, c.h, c.r, c.bw]), 'N', cs.length, 'pitch', pitch.toFixed(4), 'L', L.toFixed(3), 'L/pitch', (L / pitch).toFixed(3), 'N*pitch', (cs.length * pitch).toFixed(3), 'first-x', (first - (inset + cr)).toFixed(3))
}
await close() }
