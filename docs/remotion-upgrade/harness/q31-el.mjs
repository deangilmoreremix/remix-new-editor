// slice final31: describe the transformed (scale) elements of one design frame: style attribute, will-change, position chain
import { chromium } from 'playwright'
const [id, aspect, frame] = [process.argv[2], process.argv[3], +process.argv[4]]
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await b.newPage({ viewport: { width: 2000, height: 2200 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
await page.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
console.log(JSON.stringify(await page.evaluate(() => {
  const out = []
  for (const el of document.body.querySelectorAll('*')) { const cs = getComputedStyle(el); const t = cs.transform
    if (t === 'none' || /^matrix\(1, 0, 0, 1, [^)]*\)$/.test(t)) continue
    out.push({ tag: el.tagName, style: (el.getAttribute('style') || '').slice(0, 300), wc: cs.willChange, pos: cs.position, disp: cs.display, origin: cs.transformOrigin, t, par: el.parentElement && (el.parentElement.getAttribute("style") || "").slice(0, 400) + " || bf=" + getComputedStyle(el.parentElement).backdropFilter + " f=" + getComputedStyle(el.parentElement).filter, kids: [...el.children].map((c) => c.tagName).join(',') }) }
  return out }), null, 1))
await b.close()
