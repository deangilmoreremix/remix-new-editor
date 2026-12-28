import { domBox, close } from './q38-dash.mjs'
function cen(p, line, horiz) { const n = horiz ? p.width : p.height; const cov = []; for (let i = 0; i < n; i++) { const k = horiz ? (line * p.width + i) * 4 : (i * p.width + line) * 4; cov.push((255 - p.data[k + 1]) / 255) }
  const out = []; let i = 0; while (i < n) { if (cov[i] > 0.04) { let j = i, sw = 0, sx = 0; while (j < n && cov[j] > 0.04) { sw += cov[j]; sx += cov[j] * (j + 0.5); j++ } out.push(+(sx / sw - 10).toFixed(2)); i = j } else i++ } return out }
const c = JSON.parse(process.argv[2]); const p = await domBox(c); const m = 10 + Math.floor(c.bw / 2) // centre line
const far = (v) => 10 + v - 1 - Math.floor(c.bw / 2)
const rep = (name, a) => { const d = a.slice(1).map((v, i) => +(v - a[i]).toFixed(2)); console.log(name, 'n', a.length, 'first', a[0], 'last', a[a.length - 1], 'diffs', d.slice(2, -2).join(' ')) }
rep('top', cen(p, m, true)); rep('bot', cen(p, far(c.h), true)); rep('left', cen(p, m, false)); rep('right', cen(p, far(c.w), false)); await close()
