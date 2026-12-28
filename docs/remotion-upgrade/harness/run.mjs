// Usage: node run.mjs <outDir> <label>   (vite dev server must be running on :5199)
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const [outDir, label = 'run'] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const LONG = 'The International Association of Certified Heating, Ventilation and Air Conditioning Contractors of Greater Metropolitan Springfield'
const cases = [
  { id: 'short', aspect: '16:9', brand: { businessName: 'Acme', headline: 'Fast roofing', cta: 'Call now' } },
  { id: 'medium', aspect: '16:9', brand: { businessName: 'Smith & Sons Plumbing and Heating', headline: 'Same-day repairs you can trust', offer: '20% off this week', cta: 'Book online today' } },
  { id: 'long-169', aspect: '16:9', brand: { businessName: LONG, headline: 'Reliable comfort for every home and every season of the year', offer: 'Save $250 on any new system installed before the end of the month', cta: 'Request your free in-home estimate today' } },
  { id: 'long-916', aspect: '9:16', brand: { businessName: LONG, headline: 'Reliable comfort for every home and every season of the year', offer: 'Save $250 on any new system installed before the end of the month', cta: 'Request your free in-home estimate today' } },
  { id: 'url', aspect: '16:9', brand: { businessName: 'Acme', headline: 'www.averyveryverylongcompanynamedotcomforroofingandsiding.com/schedule-your-appointment', cta: 'Call +44 (0)20 7946 0958 ext 1234' } },
  { id: 'rtl', aspect: '16:9', brand: { businessName: 'مؤسسة النور للمقاولات العامة والصيانة', headline: 'שירות מהיר ואמין לכל בית', cta: 'اتصل الآن' } },
  { id: 'cjk', aspect: '16:9', brand: { businessName: '東京都千代田区丸の内株式会社山田工務店', headline: '地域で選ばれて三十年、安心の施工をお約束します', cta: '無料見積もり' } },
  { id: 'endcard-long', aspect: '16:9', endCard: true, frame: 999, brand: { businessName: LONG, phone: '+1 (555) 010-9999', website: 'www.averyveryverylongcompanynamedotcomforroofingandsiding.com', cta: 'Request your free in-home estimate today', contactExtra: '1234 Extremely Long Boulevard Name, Suite 5600, Springfield, Massachusetts 01103' } },
  { id: 'endcard-916', aspect: '9:16', endCard: true, frame: 999, brand: { businessName: LONG, phone: '+1 (555) 010-9999', website: 'www.averyveryverylongcompanynamedotcomforroofingandsiding.com', cta: 'Request your free in-home estimate today', contactExtra: '1234 Extremely Long Boulevard Name, Suite 5600, Springfield, Massachusetts 01103' } },
]
const MULTI = 'Reliable comfort for every home and every season of the year, installed by certified local technicians you can trust'
cases.push(
  { id: 'align-left', aspect: '16:9', brand: { businessName: 'Acme', headline: MULTI }, layerPatch: { headline: { textAlign: 'left', x: 0.5 } } },
  { id: 'align-right', aspect: '16:9', brand: { businessName: 'Acme', headline: MULTI }, layerPatch: { headline: { textAlign: 'right', x: 0.5 } } },
  { id: 'align-justify', aspect: '16:9', brand: { businessName: 'Acme', headline: MULTI }, layerPatch: { headline: { textAlign: 'justify', x: 0.5 } } },
  { id: 'align-start-rtl', aspect: '16:9', brand: { businessName: 'Acme', headline: 'שירות מהיר ואמין לכל בית ולכל עסק בכל רחבי הארץ, עם אחריות מלאה' }, layerPatch: { headline: { textAlign: 'start', x: 0.5 } } },
  { id: 'vertical-bottom', aspect: '16:9', brand: { businessName: 'Acme', headline: MULTI }, layerPatch: { headline: { verticalAlign: 'bottom', y: 0.5, x: 0.5 } } },
  { id: 'maxlines-2', aspect: '16:9', brand: { businessName: 'Acme', headline: MULTI }, layerPatch: { headline: { maxLines: 2, x: 0.5 } } },
)
for (const id of ['long-169', 'long-916']) { const b = cases.find((x) => x.id === id); cases.push({ ...b, id: `${id}-reflow`, reflow: true }) }
for (const [id, aspect] of [['cap-cta-169', '16:9'], ['cap-cta-916', '9:16']]) for (const mode of ['plain-pinned', 'plain']) cases.push({ id: `${id}-${mode}`, aspect, layout: 'special-offer', captions: mode, brand: { businessName: 'Acme', headline: 'Reliable comfort for every home', offer: 'Save $250 on any new system', cta: 'Request your free in-home estimate today' } })
for (const [id, aspect, layout] of [['img-prod-169', '16:9', 'product-showcase'], ['img-svc-169', '16:9', 'service-promotion'], ['img-logo-11', '1:1', 'product-showcase'], ['img-prod-916', '9:16', 'product-showcase']]) for (const reflow of [false, true]) cases.push({ id: `${id}${reflow ? '-reflow' : ''}`, aspect, layout, images: true, reflow, brand: { businessName: 'Northwind Heating and Cooling', headline: 'Reliable comfort for every home and every season of the year', offer: 'Save $250 on any new system installed this month', tagline: 'Since 1985', cta: 'Book online' } })
const only = process.env.ONLY ? process.env.ONLY.split(',') : null
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5199}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = []
for (const c of cases.filter((x) => !only || only.includes(x.id))) {
  await page.evaluate((cc) => window.__mount(cc), c)
  const m = await page.evaluate(() => {
    const stage = document.querySelector('#root > div > div') // player outer
    const frame = document.querySelector('#root')
    const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio) ?? stage
    const fr = player.getBoundingClientRect()
    // Text leaves: elements with their own text nodes, drawn inside the player.
    const out = []
    const walker = document.createTreeWalker(player, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n.textContent.trim(); if (!t) continue
      const range = document.createRange(); range.selectNodeContents(n)
      const rects = [...range.getClientRects()]
      if (!rects.length) continue
      const l = Math.min(...rects.map((r) => r.left)), r = Math.max(...rects.map((r) => r.right)), tp = Math.min(...rects.map((r) => r.top)), b = Math.max(...rects.map((r) => r.bottom))
      const cs = getComputedStyle(n.parentElement)
      out.push({ text: t.slice(0, 40), left: +(l - fr.left).toFixed(1), right: +(r - fr.left).toFixed(1), top: +(tp - fr.top).toFixed(1), bottom: +(b - fr.top).toFixed(1), lines: rects.length, fontSize: cs.fontSize, textAlign: cs.textAlign, color: cs.color })
    }
    // Overlay text only (not the harness placeholder): one rect per drawn line, so two layers drawn on top of each other show up as overlapping lines.
    const lines = [...player.querySelectorAll('[data-testid="text-line"]')].map((e) => { const r = e.getBoundingClientRect(); return { left: r.left - fr.left, right: r.right - fr.left, top: r.top - fr.top, bottom: r.bottom - fr.top } })
    let lineOverlaps = 0
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i], b = lines[j]
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      if (w > 1 && h > 3) lineOverlaps++
    }
    // Captions drawn over any overlay text line or the CTA pill.
    const caps = [...player.querySelectorAll('[data-testid="caption-line"]')].map((e) => e.getBoundingClientRect())
    let capOverlaps = 0
    for (const c of caps) for (const l of lines) {
      const w = Math.min(c.right - fr.left, l.right) - Math.max(c.left - fr.left, l.left), h = Math.min(c.bottom - fr.top, l.bottom) - Math.max(c.top - fr.top, l.top)
      if (w > 1 && h > 3) capOverlaps++
    }
    return { capOverlaps, capCount: caps.length, lineOverlaps, lineCount: lines.length, frame: { w: +fr.width.toFixed(1), h: +fr.height.toFixed(1) }, texts: out }
  })
  const fw = m.frame.w, fh = m.frame.h
  // Text blocks drawn on top of each other: any two text runs whose boxes share more than 4 px2.
  let textOverlaps = 0
  for (let i = 0; i < m.texts.length; i++) for (let j = i + 1; j < m.texts.length; j++) {
    const a = m.texts[i], b = m.texts[j]
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
    if (w > 1 && h > 2 && w * h > 4) textOverlaps++
  }
  const overflow = m.texts.filter((t) => t.left < -0.5 || t.right > fw + 0.5 || t.top < -0.5 || t.bottom > fh + 0.5)
  await page.screenshot({ path: path.join(outDir, `${label}-${c.id}-preview.png`), clip: { x: 0, y: 0, width: 1000, height: Math.ceil(fh) + 10 } })
  const cap = await page.evaluate((cc) => window.__capture(cc), c)
  let exportNote = cap.ok ? `${cap.width}x${cap.height}` : `FAILED: ${cap.error}`
  if (cap.ok) fs.writeFileSync(path.join(outDir, `${label}-${c.id}-export.png`), Buffer.from(cap.png, 'base64'))
  report.push({ id: c.id, aspect: c.aspect, frame: m.frame, overflowCount: overflow.length, lineOverlaps: m.lineOverlaps, lineCount: m.lineCount, capOverlaps: m.capOverlaps, capCount: m.capCount, overflow, texts: m.texts, export: exportNote })
  console.log(c.id.padEnd(14), 'texts', m.texts.length, 'overflowing', overflow.length, 'overlay-line-overlaps', m.lineOverlaps, 'of', m.lineCount, 'caption-overlaps', m.capOverlaps, 'captions', m.capCount, 'export', exportNote)
}
fs.writeFileSync(path.join(outDir, `${label}-report.json`), JSON.stringify(report, null, 2))
await browser.close()
