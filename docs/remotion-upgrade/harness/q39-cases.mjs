// slice final39: per-case table for structured fractional boxes (one parameter at a time) vs the canvas candidates.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
const [imgArg = 'checker'] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 500, height: 400 } })
let src
if (imgArg === 'checker') src = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 480; c.height = 360; const x = c.getContext('2d'); x.fillStyle = '#246'; x.fillRect(0, 0, 480, 360); x.fillStyle = '#fc4'; for (let i = 0; i < 480; i += 30) for (let j = 0; j < 360; j += 30) if (((i + j) / 30) % 2 === 0) x.fillRect(i, j, 30, 30); x.strokeStyle = '#fff'; x.lineWidth = 5; x.strokeRect(10, 10, 460, 340); return c.toDataURL() })
else src = 'data:image/png;base64,' + fs.readFileSync(imgArg).toString('base64')
await page.setContent(`<body style="margin:0;background:#808080"></body>`)
await page.evaluate((s) => new Promise((r) => { const i = new Image(); i.onload = () => { window.__img = i; r() }; i.src = s }), src)
const cases = [
  [20, 20, 240, 180], [20, 20, 240, 100], [20, 20, 200, 100], [20.5, 20, 240, 180], [20, 20.5, 240, 180], [20, 20, 240.5, 180], [20, 20, 240, 180.5], [20.3, 20.3, 240, 180],
  [20, 20, 200.4, 100], [20, 20, 200, 100.4], [20, 20, 200.6, 100.6], [20.3, 20.3, 200.4, 100.4], [20.5, 20.5, 200.5, 100.5], [20, 20, 300, 100.5], [20, 20, 100.5, 300],
]
const hyp = {
  // name: (box) -> [X,Y,tw,th] in px given unsnapped box and image
  A_float: (b, iw, ih, pm, cover) => { const k = (cover ? Math.max : Math.min)(b.W / iw, b.H / ih); const tw = iw * k, th = ih * k; return [b.L + (b.W - tw) * pm[0], b.T + (b.H - th) * pm[1], tw, th] },
  B_snapArea: (b, iw, ih, pm, cover) => { const k = (cover ? Math.max : Math.min)(b.sw / iw, b.sh / ih); const tw = iw * k, th = ih * k; return [b.sl + (b.sw - tw) * pm[0], b.st + (b.sh - th) * pm[1], tw, th] },
  C_snapArea_roundTile: (b, iw, ih, pm, cover) => { const k = (cover ? Math.max : Math.min)(b.sw / iw, b.sh / ih); const tw = Math.round(iw * k), th = Math.round(ih * k); return [b.sl + (b.sw - tw) * pm[0], b.st + (b.sh - th) * pm[1], tw, th] },
  D_snapArea_snapRect: (b, iw, ih, pm, cover) => { const k = (cover ? Math.max : Math.min)(b.sw / iw, b.sh / ih); const tw = iw * k, th = ih * k; const X = b.sl + (b.sw - tw) * pm[0], Y = b.st + (b.sh - th) * pm[1]; const x1 = Math.round(X + tw), y1 = Math.round(Y + th); const x0 = Math.round(X), y0 = Math.round(Y); return [x0, y0, x1 - x0, y1 - y0] },
  E_float_snapRect: (b, iw, ih, pm, cover) => { const k = (cover ? Math.max : Math.min)(b.W / iw, b.H / ih); const tw = iw * k, th = ih * k; const X = b.L + (b.W - tw) * pm[0], Y = b.T + (b.H - th) * pm[1]; const x0 = Math.round(X), y0 = Math.round(Y); return [x0, y0, Math.round(X + tw) - x0, Math.round(Y + th) - y0] },
  G_snapA_roundT_roundP: (b, iw, ih, pm, cover) => { const k = (cover ? Math.max : Math.min)(b.sw / iw, b.sh / ih); const tw = Math.round(iw * k), th = Math.round(ih * k); return [Math.round(b.sl + (b.sw - tw) * pm[0]), Math.round(b.st + (b.sh - th) * pm[1]), tw, th] },
  H_snapA_floorT_roundP: (b, iw, ih, pm, cover) => { const k = (cover ? Math.max : Math.min)(b.sw / iw, b.sh / ih); const tw = Math.floor(iw * k), th = Math.floor(ih * k); return [Math.round(b.sl + (b.sw - tw) * pm[0]), Math.round(b.st + (b.sh - th) * pm[1]), tw, th] },
  I_floatA_roundT_roundP: (b, iw, ih, pm, cover) => { const k = (cover ? Math.max : Math.min)(b.W / iw, b.H / ih); const tw = Math.round(iw * k), th = Math.round(ih * k); return [Math.round(b.L + (b.W - tw) * pm[0]), Math.round(b.T + (b.H - th) * pm[1]), tw, th] },
  J_snapA_roundT_floorP: (b, iw, ih, pm, cover) => { const k = (cover ? Math.max : Math.min)(b.sw / iw, b.sh / ih); const tw = Math.round(iw * k), th = Math.round(ih * k); return [Math.floor(b.sl + (b.sw - tw) * pm[0]), Math.floor(b.st + (b.sh - th) * pm[1]), tw, th] },
  L_tileSnapA_posFloatA: (b, iw, ih, pm, cover) => { const k = (cover ? Math.max : Math.min)(b.sw / iw, b.sh / ih); const tw = Math.round(iw * k), th = Math.round(ih * k); return [Math.round(b.L + (b.W - tw) * pm[0]), Math.round(b.T + (b.H - th) * pm[1]), tw, th] },
  M_tileSnapA_posSnapOrigin: (b, iw, ih, pm, cover) => { const k = (cover ? Math.max : Math.min)(b.sw / iw, b.sh / ih); const tw = Math.round(iw * k), th = Math.round(ih * k); return [Math.round(b.sl + (b.W - tw) * pm[0]), Math.round(b.st + (b.H - th) * pm[1]), tw, th] },
  N_floatTileSnapA_rect: (b, iw, ih, pm, cover) => { const k = (cover ? Math.max : Math.min)(b.sw / iw, b.sh / ih); const tw = iw * k, th = ih * k; const X = b.L + (b.W - tw) * pm[0], Y = b.T + (b.H - th) * pm[1]; const x0 = Math.round(X), y0 = Math.round(Y); return [x0, y0, Math.round(X + tw) - x0, Math.round(Y + th) - y0] },
  O_floatTileSnapA_rectSO: (b, iw, ih, pm, cover) => { const k = (cover ? Math.max : Math.min)(b.sw / iw, b.sh / ih); const tw = iw * k, th = ih * k; const X = b.sl + (b.W - tw) * pm[0], Y = b.st + (b.H - th) * pm[1]; const x0 = Math.round(X), y0 = Math.round(Y); return [x0, y0, Math.round(X + tw) - x0, Math.round(Y + th) - y0] },
  F_floatTile_snapPos: (b, iw, ih, pm, cover) => { const k = (cover ? Math.max : Math.min)(b.W / iw, b.H / ih); const tw = iw * k, th = ih * k; const X = b.sl + (b.sw - tw) * pm[0], Y = b.st + (b.sh - th) * pm[1]; return [X, Y, tw, th] },
}
const names = Object.keys(hyp)
console.log('box | ' + names.map((n) => n.slice(0, 7)).join(' | '))
for (const [L, T, W, H] of cases) for (const size of ['contain']) {
  await page.evaluate(({ L, T, W, H, size }) => { document.body.innerHTML = `<div style="position:absolute;left:${L}px;top:${T}px;width:${W}px;height:${H}px;background:url(${window.__img.src}) 20% 80% / ${size} no-repeat"></div>` }, { L, T, W, H, size })
  const shot = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 500, height: 400 } }))
  const res = await page.evaluate(({ L, T, W, H, size, shot, names, fns }) => {
    const img = window.__img, iw = img.naturalWidth, ih = img.naturalHeight
    const sl = Math.round(L), st = Math.round(T), sw = Math.round(L + W) - sl, sh = Math.round(T + H) - st
    const b = { L, T, W, H, sl, st, sw, sh }
    const cv = document.createElement('canvas'); cv.width = 500; cv.height = 400; const x = cv.getContext('2d', { willReadFrequently: true })
    const H2 = {}; for (const n of names) H2[n] = eval('(' + fns[n] + ')')
    const out = {}
    for (const n of names) { const hyp = H2; const [X, Y, tw, th] = H2[n](b, iw, ih, [0.2, 0.8], size === 'cover'); x.fillStyle = '#808080'; x.fillRect(0, 0, 500, 400); x.save(); x.beginPath(); x.rect(sl, st, sw, sh); x.clip(); x.imageSmoothingQuality = window.__q || 'low'; x.drawImage(img, X, Y, tw, th); x.restore(); const d = x.getImageData(0, 0, 500, 400).data; let px = 0; for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - shot[k]) + Math.abs(d[k + 1] - shot[k + 1]) + Math.abs(d[k + 2] - shot[k + 2]) > 40) px++; out[n] = px }
    return out
  }, { L, T, W, H, size, shot: Array.from(shot.data), names, fns: Object.fromEntries(names.map((n) => [n, hyp[n].toString().replace(/hyp\./g, 'hyp.')])) })
  console.log(`${L},${T} ${W}x${H} | ` + names.map((n) => String(res[n]).padStart(6)).join(' | '))
}
await browser.close()
