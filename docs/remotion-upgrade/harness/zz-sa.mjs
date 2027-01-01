import { chromium } from 'playwright'
import { PNG } from 'pngjs'
export async function setup() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  const page = await browser.newPage({ viewport: { width: 1000, height: 1000 }, deviceScaleFactor: 1 })
  await page.setContent('<html><body style="margin:0;background:#000"></body></html>')
  const url = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 480; c.height = 360; const x = c.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,480,360); return c.toDataURL() })
  return { browser, page, url }
}
// returns coverage ratio: observed edge-pixel coverage / expected single clip coverage (quarter-quantised in y), for L and T edges
export async function edges(page, css, left, top, w, h, s) {
  await page.evaluate((c) => { document.body.innerHTML = `<div style="${c}"></div>` }, css)
  const p = PNG.sync.read(await page.screenshot())
  const g = (x, y) => p.data[(y * 1000 + x) * 4] / 255
  const sl = Math.round(left), sr = Math.round(left + w), st = Math.round(top), sb = Math.round(top + h)
  const cx = (sl + sr) / 2, cy = (st + sb) / 2
  const L = cx - (sr - sl) / 2 * s, T = cy - (sb - st) / 2 * s, Rr = cx + (sr - sl) / 2 * s, B = cy + (sb - st) / 2 * s
  const mx = Math.round(cx), my = Math.round(cy)
  return { L: [1 - (L - Math.floor(L)), g(Math.floor(L), my)], T: [1 - (T - Math.floor(T)), g(mx, Math.floor(T))], R: [Rr - Math.floor(Rr), g(Math.floor(Rr), my)], B: [B - Math.floor(B), g(mx, Math.floor(B))] }
}
