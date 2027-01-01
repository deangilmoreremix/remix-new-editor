import { chromium } from 'playwright'
const [id, aspect, frame] = [process.argv[2], process.argv[3], Number(process.argv[4])]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 2000 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
await page.setViewportSize({ width: info.width + 40, height: info.height + 40 })
await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
const rows = await page.evaluate(() => {
  const out = []
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const cv = document.createElement('canvas').getContext('2d')
  let n
  while ((n = w.nextNode())) {
    if (!n.textContent.trim() || !n.parentElement) continue
    const el = n.parentElement
    if (el.closest('script,style')) continue
    const cs = getComputedStyle(el)
    const r = document.createRange(); r.selectNodeContents(n)
    const rects = r.getClientRects(); if (!rects.length) continue
    const rect = rects[0]
    cv.font = `${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize)}px ${cs.fontFamily}`
    const m = cv.measureText('x')
    const fbA = m.fontBoundingBoxAscent, fbD = m.fontBoundingBoxDescent
    let ratio = 1; { const pb = el.getBoundingClientRect(); if (el.offsetHeight > 0 && pb.height > 0) ratio = pb.height / el.offsetHeight }
    const lead = rect.height / ratio - (fbA + fbD)
    const yR = rect.top + ratio * (fbA + lead / 2)
    const probe = document.createElement('span'); probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'
    n.parentNode.insertBefore(probe, n)
    const pr = probe.getBoundingClientRect(); const yB = pr.bottom; probe.remove()
    out.push({ t: n.textContent.trim().slice(0, 18), fs: cs.fontSize, lh: cs.lineHeight, ratio: +ratio.toFixed(3), rh: +rect.height.toFixed(2), fbA: +fbA.toFixed(3), fbD: +fbD.toFixed(3), yR: +yR.toFixed(2), yB: +yB.toFixed(2), d: +(yB - yR).toFixed(2), tf: cs.transform !== 'none' })
  }
  return out
})
for (const r of rows) console.log(JSON.stringify(r))
await browser.close()
