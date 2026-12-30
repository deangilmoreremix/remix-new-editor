import { chromium } from 'playwright'
const [id, aspect, frame] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame: +frame })
const r = await page.evaluate(() => {
  const el = [...document.getElementById('stage').querySelectorAll('*')].find((e) => getComputedStyle(e).backgroundImage.includes('url('))
  const out = []; let a = el
  while (a && a.id !== 'stage') { const c = getComputedStyle(a); out.push({ tag: a.tagName, op: c.opacity, ov: c.overflow, br: c.borderRadius, tr: c.transform, to: c.transformOrigin, fl: c.filter, bs: c.boxShadow, pos: c.position, iso: c.isolation, mb: c.mixBlendMode, cp: c.clipPath, ct: c.contain, left: c.left, top: c.top, w: c.width, h: c.height }); a = a.parentElement }
  return out
})
for (const x of r) console.log(JSON.stringify(x))
await browser.close()
