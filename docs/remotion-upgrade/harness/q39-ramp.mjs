// slice final39: read Blink's exact tile geometry off a ramp picture (R = x, G = y): linear regression of the painted values gives scale and offset per axis.
// usage: node q39-ramp.mjs size pos "L,T,W,H" ...
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const [size, pos, ...cs] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 700, height: 500 } })
await page.setContent(`<body style="margin:0;background:#000"></body>`)
const IW = 480, IH = 360
await page.evaluate(([IW, IH]) => new Promise((r) => { const c = document.createElement('canvas'); c.width = IW; c.height = IH; const x = c.getContext('2d'); const d = x.createImageData(IW, IH); for (let j = 0; j < IH; j++) for (let i = 0; i < IW; i++) { const k = (j * IW + i) * 4; d.data[k] = Math.round(i * 255 / (IW - 1)); d.data[k + 1] = Math.round(j * 255 / (IH - 1)); d.data[k + 2] = 0; d.data[k + 3] = 255 } x.putImageData(d, 0, 0); const im = new Image(); im.onload = () => { window.__img = im; r() }; im.src = c.toDataURL() }), [IW, IH])
for (const c of cs) {
  const [L, T, W, H] = c.split(',').map(Number)
  await page.evaluate(({ L, T, W, H, size, pos }) => { document.body.innerHTML = `<div style="position:absolute;left:${L}px;top:${T}px;width:${W}px;height:${H}px;background:url(${window.__img.src}) ${pos} / ${size} no-repeat"></div>` }, { L, T, W, H, size, pos })
  const s = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 700, height: 500 } }))
  const at = (x, y, ch) => s.data[(y * 700 + x) * 4 + ch]
  const sl = Math.round(L), st = Math.round(T), sw = Math.round(L + W) - sl, sh = Math.round(T + H) - st
  const fit = (n, ch, fixed, horiz, size1) => { // regress value vs pixel center over interior pixels
    const pts = []; for (let p = 0; p < n; p++) { const px = (horiz ? sl : st) + p; const v = horiz ? at(px, fixed, ch) : at(fixed, px, ch); pts.push([px + 0.5, v]) }
    const inner = pts.filter((q) => q[1] > 3 && q[1] < 252); if (inner.length < 5) return null
    const m = inner.length; let sx = 0, sy = 0, sxx = 0, sxy = 0; for (const [x, y] of inner) { sx += x; sy += y; sxx += x * x; sxy += x * y }
    const a = (m * sxy - sx * sy) / (m * sxx - sx * sx), b = (sy - a * sx) / m
    // value = (u) * 255/(size1-1), u = (x - X)/tw * size1 - 0.5  => x = X + (u+.5)*tw/size1 ; u = v*(size1-1)/255
    const tw = size1 / (a * (size1 - 1) / 255 * (1) ) * 1 // tw/size1 per unit u => 1/(a*(size1-1)/255) is dest px per src px
    const perSrc = 1 / (a * (size1 - 1) / 255)
    const X = -b / a * 1 // x where v=0: u=0 => x = X + 0.5*perSrc
    return { tile: +(perSrc * size1).toFixed(3), start: +(X - 0.5 * perSrc).toFixed(3), n: inner.length }
  }
  if (process.env.CMP) { const [X, Y, tw, th] = process.env.CMP.split(',').map(Number); const e = await page.evaluate(({ X, Y, tw, th }) => { const cv = document.createElement('canvas'); cv.width = 700; cv.height = 500; const x = cv.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 700, 500); x.drawImage(window.__img, X, Y, tw, th); return cv.toDataURL() }, { X, Y, tw, th }); const e2 = PNG.sync.read(Buffer.from(e.split(',')[1], 'base64')); const my = st + Math.floor(sh / 2); let line = 'row R blink/canvas:'; for (let x = sl; x < sl + sw; x += 12) line += ` ${x}:${at(x, my, 0)}/${e2.data[(my * 700 + x) * 4]}`; console.log(line); const mx = sl + Math.floor(sw / 2); line = 'col G blink/canvas:'; for (let y = st; y < st + sh; y += 8) line += ` ${y}:${at(mx, y, 1)}/${e2.data[(y * 700 + mx) * 4 + 1]}`; console.log(line) }
  if (process.env.FIT) { const sd = Array.from(s.data); const r = await page.evaluate(({ sd, sl, st, sw, sh, L, T, W, H, size, pos }) => { const cv = document.createElement('canvas'); cv.width = 700; cv.height = 500; const x = cv.getContext('2d', { willReadFrequently: true }); const img = window.__img
      const cost = (X, Y, tw, th) => { x.fillStyle = '#000'; x.fillRect(0, 0, 700, 500); x.save(); x.beginPath(); x.rect(sl, st, sw, sh); x.clip(); x.drawImage(img, X, Y, tw, th); x.restore(); const d = x.getImageData(sl, st, sw, sh).data; let c = 0; for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) { const k = (j * sw + i) * 4, q = ((st + j) * 700 + sl + i) * 4; c += Math.abs(d[k] - sd[q]) + Math.abs(d[k + 1] - sd[q + 1]) } return c }
      const pm = pos.split(' ').map((v) => parseFloat(v) / 100); const k = (size === 'cover' ? Math.max : Math.min)(sw / 480, sh / 360)
      let p = [sl + (sw - 480 * k) * pm[0], st + (sh - 360 * k) * pm[1], 480 * k, 360 * k], best = cost(...p)
      for (const step of [1, 0.5, 0.25, 0.125, 0.0625, 0.03125]) for (let it = 0; it < 30; it++) { let imp = false; for (let i = 0; i < 4; i++) for (const sgn of [-1, 1]) { const q = p.slice(); q[i] += sgn * step; const v = cost(...q); if (v < best) { best = v; p = q; imp = true } } if (!imp) break }
      return { p, best, perPx: best / (sw * sh) } }, { sd, sl, st, sw, sh, L, T, W, H, size, pos }); const pmv = pos.split(' ').map((v) => parseFloat(v) / 100), ks = (size === 'cover' ? Math.max : Math.min)(sw / 480, sh / 360), tws = 480 * ks, ths = 360 * ks; console.log('FIT', c, 'snap', [sl, st, sw, sh].join(','), '| fit X,Y,tw,th', r.p.map((v) => v.toFixed(2)).join(','), 'cost', r.perPx.toFixed(2), '| snapTile', tws.toFixed(2), ths.toFixed(2), 'floatPos', (L + (W - tws) * pmv[0]).toFixed(2), (T + (H - ths) * pmv[1]).toFixed(2), 'snapPos', (sl + (sw - tws) * pmv[0]).toFixed(2), (st + (sh - ths) * pmv[1]).toFixed(2)) }
  const midY = st + Math.floor(sh / 2), midX = sl + Math.floor(sw / 2)
  const fx = fit(sw, 0, midY, true, IW), fy = fit(sh, 1, midX, false, IH)
  console.log(`box ${c} snapped ${sl},${st},${sw},${sh} | x: tile ${fx?.tile} start ${fx?.start} | y: tile ${fy?.tile} start ${fy?.start}`)
}
await browser.close()
