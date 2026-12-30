// Usage: PORT=<vite port> CHROMIUM_PATH=... node glyphprobe.mjs <outJson> [caseFilter]
// Exact stroke placement: for EVERY character of an outlined text, the live DOM position of the real glyph (Range rect) against the position of the
// same character in the SVG stroke copy (getExtentOfChar through the screen CTM). Prints max / mean offset in px and the worst characters.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outJson, filter] = process.argv.slice(2)
const HIDE = { businessName: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const AR = 'خدمات التدفئة والتبريد الموثوقة لكل منزل في كل موسم'
const P1 = 'Smart Home، مرحبا! ' + AR
const P2 = 'Smart Home, "Heating" (HVAC) خدمات التدفئة 24-7 والتبريد - الموثوقة؛ Smart-Home: لكل منزل. في كل موسم 1,200'
const P3 = 'مرحبا، Smart Home! "خدمات" (التدفئة) HVAC-24/7 و3 والتبريد الموثوقة'
const P4 = '«Smart Home» مرحبا بكم - 2024 (الموثوقة) Heating، Cooling؟ لكل منزل'
const P5 = 'اتصل على +971 4 555-0100 أو (555) 010-0100 Smart Home - 24/7؟ "مرحبا" و«Hello» Fast-Repair, Smart Home!'
const PUNCT = 'Smart Home، مرحبا! "خدمات التدفئة" (HVAC) و 24-7 رقم 1,200 الموثوقة Smart-Home, Heating خدمات التدفئة والتبريد الموثوقة لكل منزل في كل موسم'
const RED = { color: '#ff0000', width: 0.06 }
const head = (id, patch, text, aspect = '16:9') => ({ id, base: id, aspect, frame: 90, brand: { businessName: '', headline: text }, layerPatch: { ...HIDE, headline: { color: '#ffffff', x: 0.5, y: 0.4, scale: 0.05, animation: 'none', ...patch } } })
const J = { textAlign: 'justify', x: 0.5 }
const cases = [
  head('p1-static', { typography: { outline: RED } }, P1), head('p1-just', { ...J, typography: { outline: RED } }, P1),
  head('p2-static', { typography: { outline: RED } }, P2), head('p2-just', { ...J, typography: { outline: RED } }, P2),
  head('p3-static', { typography: { outline: RED } }, P3), head('p3-just', { ...J, typography: { outline: RED } }, P3),
  head('p4-static', { typography: { outline: RED } }, P4), head('p4-just', { ...J, typography: { outline: RED } }, P4),
  head('p2-stag', { animation: 'slide-up', motion: { stagger: 'word', staggerFrames: 3 }, typography: { outline: RED } }, P2),
  head('p3-word', { animation: 'slide-up', typography: { outline: RED } }, P3),
  head('p5-static', { typography: { outline: RED } }, P5), head('p5-just', { ...J, typography: { outline: RED } }, P5),
  head('p5-just-stag', { ...J, animation: 'slide-up', motion: { stagger: 'word', staggerFrames: 3 }, typography: { outline: RED } }, P5),
  head('p5-just-word', { ...J, animation: 'slide-up', typography: { outline: RED } }, P5),
  head('p5-just-wide', { ...J, scale: 0.09, typography: { outline: RED } }, P5),
  head('p2-just-narrow', { ...J, scale: 0.07, typography: { outline: RED } }, P2),
]
cases.push(
  head('pp-static', { typography: { outline: RED } }, PUNCT), head('pp-just', { ...J, typography: { outline: RED } }, PUNCT),
  head('pp-just-ar', { ...J, typography: { outline: RED } }, 'مرحبا، Smart Home! ' + PUNCT), head('pp-stag', { animation: 'slide-up', motion: { stagger: 'word', staggerFrames: 3 }, typography: { outline: RED } }, PUNCT),
)
const todo = filter ? cases.filter((c) => c.id.includes(filter)) : cases
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 1 })
await page.goto(`http://localhost:${process.env.PORT ?? 5344}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const out = []
for (const c of todo) {
  await page.evaluate((cc) => window.__mount(cc), c)
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(900)
  const r = await page.evaluate(() => {
    const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio)
    const under = player.querySelector('[data-testid="text-outline-underlay"]')
    if (!under) return { error: 'no underlay' }
    // real glyph positions: text nodes outside the underlay and outside any svg
    const real = []
    const w = document.createTreeWalker(under.parentElement, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (under.contains(n) || n.parentElement.closest('svg')) continue
      const t = n.textContent
      if (!t.trim()) continue
      const cs = getComputedStyle(n.parentElement)
      if (cs.color === 'rgba(0, 0, 0, 0)' && cs.webkitTextFillColor === 'rgba(0, 0, 0, 0)') continue
      for (let i = 0; i < t.length; i++) {
        if (/[\s\u200e\u200f\u061c\u2066-\u2069]/.test(t[i])) continue
        const rg = document.createRange(); rg.setStart(n, i); rg.setEnd(n, i + 1)
        const b = rg.getBoundingClientRect(); if (b.width === 0 && b.height === 0) continue
        real.push({ ch: t[i], x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2, w: b.width })
      }
    }
    const stroke = []
    for (const tx of under.querySelectorAll('svg text')) {
      const s = tx.textContent; const ctm = tx.getScreenCTM()
      for (let i = 0; i < s.length; i++) {
        if (/[\s\u200e\u200f\u061c\u2066-\u2069]/.test(s[i])) continue
        const e = tx.getExtentOfChar(i)
        const x0 = ctm.a * e.x + ctm.e, x1 = ctm.a * (e.x + e.width) + ctm.e, y0 = ctm.d * e.y + ctm.f, y1 = ctm.d * (e.y + e.height) + ctm.f
        stroke.push({ ch: s[i], x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: Math.abs(x1 - x0) })
      }
    }
    return { real, stroke }
  })
  if (r.error) { console.log(c.id, r.error); continue }
  const n = Math.min(r.real.length, r.stroke.length)
  const diffs = []
  for (let i = 0; i < n; i++) diffs.push({ i, ch: r.real[i].ch, sch: r.stroke[i].ch, dw: r.stroke[i].w - r.real[i].w, dx: r.stroke[i].x - r.real[i].x, dy: r.stroke[i].y - r.real[i].y })
  // final10: the real text writes a right-to-left bracket as its mirror image (a different character in the same place), so those characters are compared as a group by position.
  const MIRRORED = new Set('()[]{}<>«»‹›'.split(''))
  const swapped = diffs.filter((d) => d.ch !== d.sch && MIRRORED.has(d.ch) && MIRRORED.has(d.sch))
  if (swapped.length) {
    const rx = swapped.map((d) => r.real[d.i].x).sort((a, b) => a - b), sx = swapped.map((d) => r.stroke[d.i].x).sort((a, b) => a - b)
    const order = swapped.map((d, k) => [d, k])
    swapped.sort((a, b) => r.real[a.i].x - r.real[b.i].x)
    swapped.forEach((d, k) => { d.dx = sx[k] - rx[k]; d.sch = d.ch })
  }
  const mism = diffs.filter((d) => d.ch !== d.sch).length
  const mx = Math.max(0, ...diffs.map((d) => Math.abs(d.dx))), my = Math.max(0, ...diffs.map((d) => Math.abs(d.dy)))
  const worst = [...diffs].sort((a, b) => Math.abs(b.dx) - Math.abs(a.dx)).slice(0, 4).map((d) => `${d.ch}:${d.dx.toFixed(1)},${d.dy.toFixed(1)}`)
  // the stroke copy is the same size as the real text; glyph extents differ a little by font metrics, so an offset beyond 2 px is a real displacement
  const bad = diffs.filter((d) => Math.abs(d.dx) > 2 || Math.abs(d.dy) > 2).length
  console.log(c.id.padEnd(16), `chars real ${r.real.length} stroke ${r.stroke.length} | char-mismatch ${mism} | max|dx| ${mx.toFixed(2)} max|dy| ${my.toFixed(2)} | >2px: ${bad} | worst ${worst.join(' ')}`)
  if (process.env.WIDTH) console.log('   width diff > 1.5:', diffs.filter((d) => Math.abs(d.dw) > 1.5).map((d) => `${d.i}${d.ch}(dw ${d.dw.toFixed(1)} dx ${d.dx.toFixed(1)})`).join(' '))
  if (process.env.DETAIL) console.log('   off:', diffs.filter((d) => Math.abs(d.dx) > 2 || Math.abs(d.dy) > 2).map((d) => `${d.i}${d.ch}(${d.dx.toFixed(0)})`).join(' '))
  out.push({ id: c.id, real: r.real.length, stroke: r.stroke.length, mism, maxDx: +mx.toFixed(2), maxDy: +my.toFixed(2), over2px: bad, worst })
}
fs.writeFileSync(outJson, JSON.stringify(out, null, 1))
await browser.close()
