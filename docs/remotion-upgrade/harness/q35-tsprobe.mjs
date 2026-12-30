import { chromium } from 'playwright'
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await b.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
await page.evaluate(() => window.__rotSnap("all"))
const info = await page.evaluate((c) => window.__cmpInfo(c), { id: 'rve-title-split', aspect: '16:9' })
for (const frame of [19, 25, 40, 56, 93]) {
  await page.evaluate((c) => window.__cmpMount(c), { id: 'rve-title-split', aspect: '16:9', frame })
  const r = await page.evaluate(() => { const hs = [...document.querySelectorAll('h1')]; return hs.map((h) => { const cs = getComputedStyle(h); const keep = h.style.transform; h.style.transform = 'none'; const r = h.getBoundingClientRect(); h.style.transform = keep; const r2 = h.getBoundingClientRect(); return { t: cs.transform, topNoTf: +r.top.toFixed(4), topTf: +r2.top.toFixed(4), h: +r.height.toFixed(3) } }) })
  console.log(frame, JSON.stringify(r))
}
await b.close()
