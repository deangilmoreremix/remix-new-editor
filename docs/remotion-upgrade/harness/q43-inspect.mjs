import { chromium } from 'playwright'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const info = await page.evaluate((c) => window.__cmpInfo(c), { id: 'q33-masonry-cardbs', aspect: '1:1', overlay: { scale: 0.8 } })
await page.evaluate((c) => window.__cmpMount(c), { id: 'q33-masonry-cardbs', aspect: '1:1', frame: 60, overlay: { scale: 0.8 } })
const r = await page.evaluate(() => { const st = document.getElementById('stage'); const out = []; for (const el of st.querySelectorAll('div')) { const cs = getComputedStyle(el); if (cs.borderTopWidth !== '0px' && cs.borderTopStyle === 'solid') { const b = el.getBoundingClientRect(); out.push({ rect: [b.left, b.top, b.width, b.height], bg: cs.backgroundImage.slice(0, 120), bgColor: cs.backgroundColor, transform: cs.transform, bw: cs.borderTopWidth, ov: cs.overflow, rad: cs.borderRadius, kids: [...el.children].map((k) => { const kc = getComputedStyle(k); const kb = k.getBoundingClientRect(); return [k.tagName, kb.left, kb.top, kb.width, kb.height, kc.position, kc.objectFit] }) , shadow: cs.boxShadow}) } } return out })
console.log(JSON.stringify(r.slice(0, 2), null, 1))
await browser.close()
