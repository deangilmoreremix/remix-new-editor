import { chromium } from 'playwright'
import { PNG } from 'pngjs'
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await b.newPage({ viewport: { width: 2000, height: 2000 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
await page.evaluate((c) => window.__cmpMount(c), { id: 'social-reel', aspect: '9:16', frame: 28 })
const px = async (label) => { const p = PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 1080, height: 1920 } })); const f = (y) => { const k = (y * 1080 + 540) * 4; return [...p.data.slice(k, k + 3)].join(',') }; console.log(label.padEnd(14), 'row0', f(0), 'row1', f(1), 'row1919', f(1919), 'row1918', f(1918)) }
await px('full')
const info = await page.evaluate(() => { const s = [...document.querySelectorAll('div')].find((d) => d.style.transform.startsWith('scale(1.7')); const r = s.getBoundingClientRect(); return { top: r.top, h: r.height, tr: s.style.transform, top2: s.style.top } })
console.log(info)
await page.evaluate(() => { const s = [...document.querySelectorAll('div')].find((d) => d.style.transform.startsWith('scale(1.7')); s.style.visibility = 'hidden' })
await px('stage hidden')
await b.close()
