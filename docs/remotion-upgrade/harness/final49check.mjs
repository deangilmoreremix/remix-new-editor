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
const L1 = 'Same day repairs'
const L5 = 'Same day repairs\nTrusted by your neighbours\nCall us today\nOpen seven days\nFree quotes always'
const bg = (o, r) => ({ typography: { background: { color: '#0000ff', opacity: o, padding: 0.4, radius: r } } })
const cases = []
for (const [lt, text] of [['1', L1], ['3', P3], ['5', L5]]) for (const o of [1, 0.85, 0.5]) for (const r of [0, 0.16, 1]) cases.push(c(`l${lt}-o${o * 100}-r${r * 100}`, text, bg(o, r)))
for (const al of ['left', 'center', 'right', 'justify']) cases.push(c(`al-${al}`, LONG, { textAlign: al, x: al === 'left' ? 0.1 : al === 'right' ? 0.9 : 0.5, ...bg(0.85, 0.35) }))
cases.push(c('rtl-he', HE, bg(0.85, 0.35)), c('rtl-ar', AR, bg(0.5, 1)), c('he-right', HE, { textAlign: 'right', x: 0.9, ...bg(1, 0.16) }))
const ps = (o = {}) => ({ typography: { paragraphSpacing: 0.6, ...o } })
const ctaP = (id, patch) => ({ id, aspect: ASPECT, frame: 90, layout: 'special-offer', brand: { businessName: '', headline: '', cta: 'Book now\nToday only' }, layerPatch: { ...HIDE, cta: { visible: true, color: '#22c55e', x: 0.5, y: 0.3, scale: 0.06, ...patch } } })
if (process.env.SET === 'ps') {
  cases.length = 0
  cases.push(
    c('j-ps', LONG, { textAlign: 'justify', ...ps() }),
    c('j-ps0', LONG, { textAlign: 'justify' }),
    c('j-ps-bg', LONG, { textAlign: 'justify', ...ps({ background: { color: '#0000ff', opacity: 1, padding: 0.4, radius: 0.35 } }) }),
    c('j-ps-outline', LONG, { textAlign: 'justify', ...ps({ outline: { color: '#ff0000', width: 0.05 } }) }),
    c('j-ps-word', LONG, { textAlign: 'justify', animation: 'slide-up', ...ps() }),
    c('j-ps-uchar', LONG, { textAlign: 'justify', motion: { stagger: 'char' }, ...ps() }),
    c('j-ps-grad', LONG, { textAlign: 'justify', ...ps({ gradient: { from: '#ff0000', to: '#0000ff', angle: 90 } }) }),
    c('j-he', HE + '\nשירות מהיר ואמין לכל בית ולכל עונה בשנה', { textAlign: 'justify', ...ps() }),
    c('j-grad0', LONG, { textAlign: 'justify', typography: { gradient: { from: '#ff0000', to: '#0000ff', angle: 90 } } }),
    c('j-grad-single', LONG.replace('\\n', ' '), { textAlign: 'justify', typography: { gradient: { from: '#ff0000', to: '#0000ff', angle: 90 } } }),
    ctaP('cta-ps0', {}),
    ctaP('cta-ps', ps()),
    ctaP('cta-ps-outline', ps({ outline: { color: '#ff0000', width: 0.04 } })),
    ctaP('cta-ps-bg', ps({ background: { color: '#0000ff', opacity: 1, padding: 0.4, radius: 0.35 } })),
  )
}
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
