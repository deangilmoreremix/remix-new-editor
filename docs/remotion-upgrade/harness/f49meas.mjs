// Usage: PORT=.. node f49meas.mjs  : engine height (text background svg, = layout) vs the DOM height of the drawn justified paragraphs, at 3 aspects.
import { chromium } from 'playwright'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const HIDE = { businessName: { visible: false }, headline: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const LONG = 'Reliable comfort for every home and every season of the year, installed by certified local technicians\nBook a visit this week and save'
for (const aspect of ['16:9', '9:16', '1:1']) for (const gap of [0, 0.6]) {
  const k = { id: 'm', aspect, frame: 90, brand: { businessName: '', headline: LONG, offer: '', cta: '' }, layerPatch: { ...HIDE, headline: { visible: true, color: '#fff', x: 0.5, y: 0.3, scale: 0.05, textAlign: 'justify', typography: { paragraphSpacing: gap || undefined, background: { color: '#00f', opacity: 1, padding: 0, radius: 0 } } } } }
  await page.evaluate((c) => window.__mount(c), k); await page.waitForTimeout(700)
  const r = await page.evaluate(() => { const ps = [...document.querySelectorAll('[data-testid="text-paragraph"]')]; const svg = document.querySelector('[data-testid="text-background-svg"]').getBoundingClientRect(); const t = ps.map((p) => p.getBoundingClientRect()); return { paragraphs: ps.length, domH: Math.max(...t.map((x) => x.bottom)) - Math.min(...t.map((x) => x.top)), boxH: svg.height } })
  console.log(aspect, 'gap', gap, JSON.stringify(r))
}
await browser.close()
