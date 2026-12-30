import { chromium } from 'playwright'
const [id, aspect, frame] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame: +frame })
const r = await page.evaluate(() => {
  const out = []
  for (const el of document.getElementById('stage').querySelectorAll('*')) {
    const cs = getComputedStyle(el)
    if (!cs.backgroundImage.includes('url(')) continue
    const b = el.getBoundingClientRect()
    let t = [], a = el
    while (a && a.id !== 'stage') { const c = getComputedStyle(a); if (c.transform !== 'none') t.push(c.transform); a = a.parentElement }
    const card = el.parentElement; out.push({ wc: [getComputedStyle(el).willChange, getComputedStyle(el.parentElement).willChange, getComputedStyle(el.parentElement.parentElement).willChange], tag: el.tagName + (el.parentElement.getAttribute("style")||"").slice(0,300), rect: [b.x, b.y, b.width, b.height].map((v) => +v.toFixed(4)), off: [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight], size: cs.backgroundSize, pos: cs.backgroundPosition, t })
  }
  return out
})
for (const x of r) console.log(JSON.stringify(x))
await browser.close()
