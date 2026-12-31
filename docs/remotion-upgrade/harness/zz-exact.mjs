import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const [id, aspect, frame] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame: +frame })
const P = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: info.width, height: info.height } }))
const res = await page.evaluate(async ({ W, H }) => {
  const cards = []
  for (const el of document.getElementById('stage').querySelectorAll('*')) {
    const cs = getComputedStyle(el); if (!cs.backgroundImage.includes('url(') || !/scale\(/.test(el.style.transform)) continue
    const s = el.style.transform; const t = el.style.transform; el.style.transform = 'none'; const b = el.getBoundingClientRect(); el.style.transform = t
    cards.push({ left: b.left, top: b.top, width: b.width, height: b.height, scale: parseFloat(/scale\(([^)]+)\)/.exec(s)[1]), bg: el.style.background, radius: cs.borderRadius, kids: [...el.children].map((c) => { const r = c.getBoundingClientRect(); return [r.left, r.top, r.width, r.height] }) })
  }
  const svgDoc = (c) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject width="${W}" height="${H}"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${W}px;height:${H}px;overflow:hidden;background:#222"><div style="position:absolute;left:${c.left}px;top:${c.top}px;width:${c.width}px;height:${c.height}px;border-radius:${c.radius};overflow:hidden;transform:scale(${c.scale});transform-origin:50% 50%;background:${c.bg.replace(/"/g, '')}"></div></div></foreignObject></svg>`
  const out = []
  for (const c of cards) {
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgDoc(c)); await img.decode()
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d'); x.drawImage(img, 0, 0)
    out.push({ c, png: cv.toDataURL('image/png') })
  }
  return out
}, { W: info.width, H: info.height })
for (const { c, png } of res) {
  const data = PNG.sync.read(Buffer.from(png.split(',')[1], 'base64')).data
  let bad = 0, tot = 0, mx = 0, sad = 0; const hr = {}, hc = {}
  const inKid = (x, y) => c.kids.some(([l, t, w, h]) => x >= l - 2 && x < l + w + 2 && y >= t - 2 && y < t + h + 2)
  const cxm = c.left + c.width / 2, cym = c.top + c.height / 2; for (let y = Math.ceil(cym - c.height * c.scale / 2) + 1; y < Math.floor(cym + c.height * c.scale / 2) - 1; y++) for (let x = Math.ceil(cxm - c.width * c.scale / 2) + 1; x < Math.floor(cxm + c.width * c.scale / 2) - 1; x++) {
    if (inKid(x, y)) continue
    const k = (y * info.width + x) * 4
    const d = Math.abs(P.data[k] - data[k]) + Math.abs(P.data[k + 1] - data[k + 1]) + Math.abs(P.data[k + 2] - data[k + 2]); tot++; sad += d; if (d > 40) { bad++; hr[y] = (hr[y] || 0) + 1; hc[x] = (hc[x] || 0) + 1 }; mx = Math.max(mx, d)
  }
  const top = (h) => Object.entries(h).sort((a, b) => b[1] - a[1]).slice(0, 8).map((e) => e.join(':')).join(' ')
  console.log('  rows', top(hr), 'cols', top(hc))
  console.log('card scale', c.scale.toFixed(4), 'compared', tot, 'bad', bad, 'max', mx, 'meanSAD', (sad / tot).toFixed(3))
}
await browser.close()
