// Usage: PORT=<vite port> CHROMIUM_PATH=... ASPECT=16:9 node final47check.mjs <outDir> [filter]  then  python3 -I final27-verify.py <outDir>
// final47: font weight, italic and paragraph spacing (text layer typography): the production composition in the live Player (preview) vs the
// production export still (captureCompositionFrame), including outline / background / gradient / per-word and per-character entrance / RTL / justify.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir, filter] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const ASPECT = process.env.ASPECT ?? '16:9'
const HIDE = { businessName: { visible: false }, headline: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const P3 = 'Same day repairs\nTrusted by your neighbours\nCall us today'
const HE = 'שלום עולם\nשירות מהיר ואמין\nהתקשרו היום'
const AR = 'خدمات سريعة\nموثوقة لكل منزل\nاتصل بنا اليوم'
const LONG = 'Reliable comfort for every home and every season of the year, installed by certified local technicians\nBook a visit this week and save'
const c = (id, text, patch = {}, extra = {}) => ({ id, ...(process.env.PLAYERW ? { playerWidth: Number(process.env.PLAYERW) } : {}), aspect: ASPECT, frame: 90, brand: { businessName: '', headline: text, offer: '', cta: '' }, layerPatch: { ...HIDE, headline: { visible: true, color: '#ffffff', x: 0.5, y: 0.3, scale: 0.06, ...patch } }, ...extra })
const T = (t) => ({ typography: t })
const cases = [
  c('base', P3),
  c('w300', P3, T({ fontWeight: 300 })),
  c('w400', P3, T({ fontWeight: 400 })),
  c('w900', P3, T({ fontWeight: 900 })),
  c('it', P3, T({ italic: true })),
  c('w300it', P3, T({ fontWeight: 300, italic: true })),
  c('ps', P3, T({ paragraphSpacing: 0.6 })),
  c('ps-left', P3, { textAlign: 'left', x: 0.1, ...T({ paragraphSpacing: 0.6 }) }),
  c('ps-right', P3, { textAlign: 'right', x: 0.9, ...T({ paragraphSpacing: 0.6 }) }),
  c('ps-long', LONG, T({ paragraphSpacing: 0.5 })),
  c('ps-outline', P3, T({ paragraphSpacing: 0.6, outline: { color: '#ff0000', width: 0.05 } })),
  c('ps-bg', P3, T({ paragraphSpacing: 0.6, background: { color: '#0000ff', opacity: 1, padding: 0.4, radius: 0.35 } })),
  c('ps-bg-left', LONG, { textAlign: 'left', x: 0.1, ...T({ paragraphSpacing: 0.6, background: { color: '#0000ff', opacity: 1, padding: 0.4, radius: 0.35 } }) }),
  c('ps-grad', P3, T({ paragraphSpacing: 0.6, gradient: { from: '#ff0000', to: '#0000ff', angle: 90 } })),
  c('ps-shadow', P3, T({ paragraphSpacing: 0.6, shadow: { color: '#00ff00', distance: 0.1, softness: 0 } })),
  c('ps-word', P3, { animation: 'slide-up', ...T({ paragraphSpacing: 0.6 }) }),
  c('ps-uchar', P3, { motion: { stagger: 'char' }, ...T({ paragraphSpacing: 0.6 }) }),
  c('ps-uword-outline', P3, { motion: { stagger: 'word' }, ...T({ paragraphSpacing: 0.6, outline: { color: '#ff0000', width: 0.05 } }) }),
  c('ps-justify', LONG, { textAlign: 'justify', ...T({ paragraphSpacing: 0.6 }) }),
  c('ps-vmid', P3, { verticalAlign: 'middle', y: 0.5, ...T({ paragraphSpacing: 0.6 }) }),
  c('ps-anchor-br', P3, { x: 0.9, y: 0.9, ...T({ paragraphSpacing: 0.6, anchor: 'bottom-right' }) }),
  c('ps-rot', P3, { rotation: 8, ...T({ paragraphSpacing: 0.6 }) }),
  c('he-ps', HE, T({ paragraphSpacing: 0.6 })),
  c('he-ps-w300', HE, T({ paragraphSpacing: 0.6, fontWeight: 300 })),
  c('he-ps-outline', HE, T({ paragraphSpacing: 0.6, outline: { color: '#ff0000', width: 0.05 } })),
  c('he-ps-bg', HE, T({ paragraphSpacing: 0.6, background: { color: '#0000ff', opacity: 1, padding: 0.4, radius: 0.35 } })),
  c('he-ps-justify', HE, { textAlign: 'justify', ...T({ paragraphSpacing: 0.6 }) }),
  c('ar-ps', AR, T({ paragraphSpacing: 0.6 })),
  c('ar-ps-it', AR, T({ paragraphSpacing: 0.6, italic: true, fontWeight: 400 })),
  c('he-start', HE, { textAlign: 'start', ...T({ paragraphSpacing: 0.6 }) }),
  c('he-end', HE, { textAlign: 'end', x: 0.5, ...T({ paragraphSpacing: 0.6 }) }),
  c('w700-outline-it', P3, T({ fontWeight: 700, italic: true, outline: { color: '#ff0000', width: 0.05 } })),
  c('bg-only', P3, T({ background: { color: '#0000ff', opacity: 1, padding: 0.4, radius: 0.35 } })),
  c('outline-only', P3, T({ outline: { color: '#ff0000', width: 0.05 } })),
  c('w700-outline', P3, T({ fontWeight: 700, outline: { color: '#ff0000', width: 0.05 } })),
  c('it-outline', P3, T({ italic: true, outline: { color: '#ff0000', width: 0.05 } })),
  c('w300-bg', P3, T({ fontWeight: 300, background: { color: '#0000ff', opacity: 1, padding: 0.4, radius: 0.35 } })),
]
cases.push(
  c('w300-outline', P3, T({ fontWeight: 300, outline: { color: '#ff0000', width: 0.05 } })),
  c('w400-outline', P3, T({ fontWeight: 400, outline: { color: '#ff0000', width: 0.05 } })),
  c('w800-outline', P3, T({ fontWeight: 800, outline: { color: '#ff0000', width: 0.05 } })),
  c('w900-outline', P3, T({ fontWeight: 900, outline: { color: '#ff0000', width: 0.05 } })),
)
const cta = (id, patch) => ({ id, aspect: ASPECT, frame: 90, layout: 'special-offer', brand: { businessName: '', headline: '', cta: 'Book now' }, layerPatch: { ...HIDE, cta: { visible: true, color: '#22c55e', x: 0.5, y: 0.3, scale: 0.06, ...patch } } })
cases.push(
  cta('cta-base', {}),
  cta('cta-w300', T({ fontWeight: 300 })),
  cta('cta-it', T({ italic: true })),
  cta('cta-it-outline', T({ italic: true, outline: { color: '#ff0000', width: 0.04 } })),
  cta('cta-w400-outline', T({ fontWeight: 400, outline: { color: '#ff0000', width: 0.04 } })),
)
const todo = filter ? cases.filter((x) => filter.split(',').includes(x.id)) : cases
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: Number(process.env.VPW ?? 1000), height: Number(process.env.VPH ?? 1800) }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5503}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = []
for (const k of todo) {
  await page.evaluate((cc) => window.__mount(cc), k)
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(700)
  const m = await page.evaluate(() => { const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio); const fr = player.getBoundingClientRect(); const rows = [...player.querySelectorAll('[data-testid="text-line"]')].map((e) => { const r = e.getBoundingClientRect(); return { top: Math.round((r.top - fr.top) * 10) / 10, h: Math.round(r.height * 10) / 10 } }); return { x: fr.left, y: fr.top, w: fr.width, h: fr.height, rows } })
  await page.screenshot({ path: `${outDir}/${k.id}-preview.png`, clip: { x: m.x, y: m.y, width: m.w, height: m.h } })
  const cp = await page.evaluate((cc) => window.__capture(cc), k)
  if (!cp.ok) { console.log(k.id, 'export FAILED', cp.error); continue }
  fs.writeFileSync(`${outDir}/${k.id}-export.png`, Buffer.from(cp.png, 'base64'))
  report.push({ id: k.id, w: m.w, h: m.h, rows: m.rows })
  console.log(k.id, 'ok', m.rows.length)
}
fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 1))
await browser.close()
