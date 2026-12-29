// final50 item 4: camera-shake 21:9: the ancestor chain of the headline box (offset geometry, transform, rect). usage: PORT= CHROMIUM_PATH= node q50-cs.mjs [frame]
import { chromium } from 'playwright'
const frame = +(process.argv[2] ?? 40)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2600, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const info = await page.evaluate((c) => window.__cmpInfo(c), { id: 'camera-shake', aspect: '21:9' })
await page.evaluate((c) => window.__cmpMount(c), { id: 'camera-shake', aspect: '21:9', frame })
console.log(JSON.stringify(info))
console.log(JSON.stringify(await page.evaluate(() => { const st = document.getElementById('stage'); const w = document.createTreeWalker(st, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.data.includes('Same')) break
  const out = []; for (let e = n.parentElement; e && e !== st.parentElement; e = e.parentElement) { const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); out.push({ tag: e.tagName, ot: e.offsetTop, ol: e.offsetLeft, ow: e.offsetWidth, oh: e.offsetHeight, rect: [r.left, r.top, r.width, r.height].map((v) => +v.toFixed(3)), tf: cs.transform, to: cs.transformOrigin, pos: cs.position, bw: cs.borderTopWidth, bg: cs.backgroundColor.slice(0, 30), pad: cs.padding, w: cs.width, h: cs.height }) } return out }), null, 0).replace(/\},\{/g, '},\n{'))
console.log(JSON.stringify(await page.evaluate(() => { const st = document.getElementById('stage'); const w = document.createTreeWalker(st, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.data.includes('Same')) break
  const box = n.parentElement.parentElement; const saved = []; for (let e = box; e && e !== st.parentElement; e = e.parentElement) { saved.push([e, e.style.transform]); e.style.transform = 'none' }
  const r = box.getBoundingClientRect(); const s0 = st.getBoundingClientRect(); const sub = box.nextElementSibling ? box.nextElementSibling.getBoundingClientRect() : null
  for (const [e, t] of saved) e.style.transform = t
  return { layout: [r.left - s0.left, r.top - s0.top, r.width, r.height], subtitle: sub && [sub.left - s0.left, sub.top - s0.top, sub.width, sub.height] } })))
await browser.close()
