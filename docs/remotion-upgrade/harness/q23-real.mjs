// slice final23: layout geometry + edge profiles of the real masonry cards (preview vs export) at one frame
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const [id, aspect, frame] = [process.argv[2], process.argv[3] ?? '16:9', +(process.argv[4] ?? 19)]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT ?? 5425}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
await page.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
const cards = await page.evaluate(() => [...document.querySelectorAll('[data-remotion-design] [data-remotion-design-canvas] div')].filter((e) => e.style.transform.startsWith('scale(')).map((e) => {
  const t = e.style.transform; e.style.transform = 'none'; const L = e.getBoundingClientRect(); e.style.transform = t; const T = e.getBoundingClientRect()
  return { L: [L.left, L.top, L.right, L.bottom], T: [T.left, T.top, T.right, T.bottom], tr: t }
}))
const p = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: info.width, height: info.height } }))
const r = await page.evaluate((c) => window.__cmpCapture(c), { id, aspect, frame }); const e = PNG.sync.read(Buffer.from(r.png, 'base64'))
const px = (im, x, y) => { const i = (y * im.width + x) * 4; return [im.data[i], im.data[i + 1], im.data[i + 2]].join(',') }
for (const c of cards.slice(0, 6)) {
  const cx = Math.round((c.T[0] + c.T[2]) / 2) + 40, ty = Math.floor(c.T[1])
  console.log(c.tr, 'layout', c.L.map((v) => +v.toFixed(2)).join(','), 'T', c.T.map((v) => +v.toFixed(2)).join(','))
  for (let y = ty - 1; y <= ty + 2; y++) console.log('   top row', y, 'prev', px(p, cx, y), 'exp', px(e, cx, y))
  const by = Math.floor(c.T[3])
  for (let y = by - 1; y <= by + 2; y++) console.log('   bot row', y, 'prev', px(p, cx, y), 'exp', px(e, cx, y))
}
await browser.close()
