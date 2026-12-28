// slice final28: ancestor chain (transform, opacity, will-change, layout offsets) of one text in the preview DOM
import { chromium } from 'playwright'
const [id, aspect, frame, filter] = [process.argv[2], process.argv[3], +process.argv[4], process.argv[5]]
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await b.newPage({ viewport: { width: 2000, height: 2000 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect })
await page.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame })
const out = await page.evaluate((flt) => {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n
  for (n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.includes(flt)) break
  if (!n) return 'nf'
  const lines = []
  for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) {
    const cs = getComputedStyle(p); const r = p.getBoundingClientRect()
    lines.push(`${p.tagName} pos=${cs.position} tr=${cs.transform} op=${cs.opacity} wc=${cs.willChange} filter=${cs.filter} ov=${cs.overflow} top=${cs.top} offTop=${p.offsetTop} rect=(${r.left.toFixed(2)},${r.top.toFixed(2)},${r.width.toFixed(2)},${r.height.toFixed(2)}) disp=${cs.display}`)
  }
  return lines.join('\n')
}, filter)
console.log(out); await b.close()
