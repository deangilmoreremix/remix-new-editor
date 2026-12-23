// Usage: PORT=<vite port> CHROMIUM_PATH=... node stroke2check.mjs <outDir> [caseFilter]
// True-stroke outline for word-entrance, stagger (char/word/line), RTL, justified and CTA pill text: production composition in the live Player vs the
// export-still path, at an ENTRANCE frame and a SETTLED frame. Writes <id>@<frame>-preview.png / -export.png and report.json; stroke2-verify.py measures them.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [outDir, filter] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const HIDE = { businessName: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const SHARP = 'WKYVXZ AXNMe Wow'
const MULTI = 'Reliable comfort for every home and every season of the year, installed fast'
const AR = 'خدمات التدفئة والتبريد الموثوقة لكل منزل في كل موسم'
const HE = 'שירותי חימום וקירור אמינים לכל בית בכל עונה'
const MIX_AR = 'خدمات التدفئة HVAC والتبريد الموثوقة Smart Home لكل منزل في كل موسم'
const MIX_LT = 'Same day Heating خدمات التدفئة والتبريد and cooling for every home'
const JUST = 'Reliable heating and cooling service for every home, every season of the year, with a same day visit and a clear written price before any work starts'
const MIX_JUST = 'Reliable heating and cooling service خدمات التدفئة والتبريد الموثوقة for every home, every season of the year, with a same day visit and a clear written price'
const MIX_JUST_AR = AR + ' HVAC ' + AR + ' Smart Home ' + AR
const PUNCT = 'Smart Home، مرحبا! "خدمات التدفئة" (HVAC) و 24-7 رقم 1,200 الموثوقة Smart-Home, Heating خدمات التدفئة والتبريد الموثوقة لكل منزل في كل موسم'
const RED = { color: '#ff0000', width: 0.06 }
const GRAD = { from: '#ffffff', to: '#ffff00', angle: 90 }
const head = (id, frames, patch, text = SHARP, aspect = '16:9') => frames.map((frame) => ({ id: `${id}@${frame}`, base: id, aspect, frame, brand: { businessName: '', headline: text }, layerPatch: { ...HIDE, headline: { color: '#ffffff', x: 0.5, y: 0.4, scale: 0.1, animation: 'none', ...patch } } }))
const cta = (id, frames, patch, text = 'Book a free quote today') => frames.map((frame) => ({ id: `${id}@${frame}`, base: id, aspect: '16:9', frame, layout: 'special-offer', brand: { businessName: '', headline: '', cta: text }, layerPatch: { ...HIDE, headline: { visible: false }, cta: { visible: true, color: '#22c55e', x: 0.5, y: 0.5, scale: 0.08, animation: 'none', ...patch } } }))
const E = 5, S = 90
const cases = [
  ...head('word-slide-up', [E, S], { animation: 'slide-up', typography: { outline: RED } }, MULTI),
  ...head('word-fade', [E, S], { animation: 'fade', typography: { outline: RED, shadow: { color: '#00ff00', distance: 0.08, softness: 0.05 } } }, MULTI),
  ...head('stagger-char', [E, S], { animation: 'fade', motion: { stagger: 'char', staggerFrames: 2 }, typography: { outline: RED } }, SHARP),
  ...head('stagger-word', [E, S], { animation: 'slide-up', motion: { stagger: 'word', staggerFrames: 4 }, typography: { outline: RED } }, MULTI),
  ...head('stagger-line', [E, S], { animation: 'fade', motion: { stagger: 'line', staggerFrames: 8 }, typography: { outline: RED } }, MULTI),
  ...head('rtl-ar-static', [S], { typography: { outline: RED } }, AR),
  ...head('rtl-ar-word', [E, S], { animation: 'slide-up', typography: { outline: RED } }, AR),
  ...head('rtl-ar-char', [E, S], { animation: 'fade', motion: { stagger: 'char', staggerFrames: 2 }, typography: { outline: RED } }, AR),
  ...head('rtl-he-static', [S], { typography: { outline: RED } }, HE),
  ...head('rtl-he-word', [E, S], { animation: 'slide-up', typography: { outline: RED } }, HE),
  ...head('mixed-rtl-static', [S], { typography: { outline: RED } }, MIX_AR),
  ...head('mixed-ltr-static', [S], { typography: { outline: RED } }, MIX_LT),
  ...head('mixed-rtl-word', [E, S], { animation: 'slide-up', typography: { outline: RED } }, MIX_AR),
  ...head('mixed-ltr-word', [E, S], { animation: 'fade', typography: { outline: RED } }, MIX_LT),
  ...head('rtl-ar-grad', [S], { typography: { gradient: GRAD, outline: RED } }, AR),
  ...head('gs-char', [S], { animation: 'fade', motion: { stagger: 'char', staggerFrames: 2 }, typography: { gradient: GRAD } }, MULTI),
  ...head('gs-char-early', [5, 30], { animation: 'fade', motion: { stagger: 'char', staggerFrames: 2 }, typography: { gradient: GRAD } }, MULTI),
  ...head('gs-settled-char', [140], { animation: 'fade', motion: { stagger: 'char', staggerFrames: 1 }, typography: { gradient: GRAD } }, MULTI),
  ...head('gs-settled-word', [140], { animation: 'slide-up', motion: { stagger: 'word', staggerFrames: 2 }, typography: { gradient: GRAD } }, MULTI),
  ...head('gs-char-outline', [S], { animation: 'fade', motion: { stagger: 'char', staggerFrames: 2 }, typography: { gradient: GRAD, outline: RED } }, MULTI),
  ...head('gs-word', [S], { animation: 'slide-up', motion: { stagger: 'word', staggerFrames: 4 }, typography: { gradient: GRAD } }, MULTI),
  ...head('gs-line', [S], { animation: 'fade', motion: { stagger: 'line', staggerFrames: 8 }, typography: { gradient: GRAD } }, MULTI),
  ...head('gw-plain', [S], { animation: 'slide-up', typography: { gradient: GRAD } }, MULTI),
  ...head('gw-outline', [S], { animation: 'slide-up', typography: { gradient: GRAD, outline: RED } }, MULTI),
  ...head('gjust', [S], { textAlign: 'justify', x: 0.5, scale: 0.05, typography: { gradient: GRAD } }, JUST),
  ...head('mixed-grad', [S], { typography: { gradient: GRAD, outline: RED } }, MIX_AR),
  ...head('mixed-stag-char', [E, S], { animation: 'fade', motion: { stagger: 'char', staggerFrames: 2 }, typography: { outline: RED } }, MIX_AR),
  ...head('mixed-stag-word', [E, S], { animation: 'slide-up', motion: { stagger: 'word', staggerFrames: 4 }, typography: { outline: RED } }, MIX_AR),
  ...head('mixed-stag-line', [E, S], { animation: 'fade', motion: { stagger: 'line', staggerFrames: 8 }, typography: { outline: RED } }, MIX_LT),
  ...head('mixed-just', [S], { textAlign: 'justify', x: 0.5, scale: 0.05, typography: { outline: RED } }, MIX_JUST),
  ...head('mixed-just-ar', [S], { textAlign: 'justify', scale: 0.05, typography: { outline: RED } }, MIX_JUST_AR),
  ...head('mixed-lift-char', [E, 12, S], { animation: 'slide-up', motion: { stagger: 'char', staggerFrames: 2 }, typography: { outline: RED } }, MIX_AR),
  ...head('mixed-lift-line', [E, 12, S], { animation: 'slide-up', motion: { stagger: 'line', staggerFrames: 8 }, typography: { outline: RED } }, MIX_LT),
  ...head('mixed-lift-word2', [12], { animation: 'slide-up', motion: { stagger: 'word', staggerFrames: 4 }, typography: { outline: RED } }, MIX_AR),
  ...head('mixed-just-word', [E, 12, S], { animation: 'slide-up', textAlign: 'justify', x: 0.5, scale: 0.05, typography: { outline: RED } }, MIX_JUST_AR),
  ...head('mixed-just-stag', [E, 12, S], { animation: 'slide-up', motion: { stagger: 'word', staggerFrames: 3 }, textAlign: 'justify', x: 0.5, scale: 0.05, typography: { outline: RED } }, MIX_JUST),
  ...head('mixed-just-grad', [S], { textAlign: 'justify', x: 0.5, scale: 0.05, typography: { gradient: GRAD, outline: RED } }, MIX_JUST_AR),
  ...head('mixed-just-shadow', [S], { textAlign: 'justify', x: 0.5, scale: 0.05, typography: { outline: RED, shadow: { color: '#00ff00', distance: 0.08, softness: 0.05 } } }, MIX_JUST),
  ...head('mixed-blur-char', [5, 9, S], { animation: 'blur-in', motion: { stagger: 'char', staggerFrames: 2 }, typography: { outline: RED } }, MIX_AR),
  ...head('mixed-blur-word', [8, 14, S], { animation: 'blur-in', motion: { stagger: 'word', staggerFrames: 4 }, typography: { outline: RED } }, MIX_AR),
  ...head('mixed-blur-line', [8, 14, S], { animation: 'blur-in', motion: { stagger: 'line', staggerFrames: 8 }, typography: { outline: RED } }, MIX_LT),
  ...head('mixed-blur-shadow', [14, S], { animation: 'blur-in', motion: { stagger: 'word', staggerFrames: 4 }, typography: { outline: RED, shadow: { color: '#00ff00', distance: 0.08, softness: 0.05 } } }, MIX_AR),
  ...head('mixed-travel-char', [5, 9, S], { animation: 'slide-up', motion: { stagger: 'char', staggerFrames: 2, direction: 'left' }, typography: { outline: RED } }, MIX_AR),
  ...head('mixed-travel-word', [8, 14, S], { animation: 'slide-up', motion: { stagger: 'word', staggerFrames: 4, direction: 'right' }, typography: { outline: RED } }, MIX_AR),
  ...head('mixed-travel-line', [8, 14, S], { animation: 'slide-up', motion: { stagger: 'line', staggerFrames: 8, direction: 'left' }, typography: { outline: RED } }, MIX_LT),
  // Baselines for the early-frame blur differences: the same entrance on plain Latin text with no mixed direction (not touched by this work), with and without the outline.
  ...head('base-blur-char', [5, 9], { animation: 'blur-in', motion: { stagger: 'char', staggerFrames: 2 } }, 'Reliable comfort for every home and every season'),
  ...head('base-blur-char-outline', [5, 9], { animation: 'blur-in', motion: { stagger: 'char', staggerFrames: 2 }, typography: { outline: RED } }, 'Reliable comfort for every home and every season'),
  ...head('base-blur-line', [8], { animation: 'blur-in', motion: { stagger: 'line', staggerFrames: 8 } }, 'Reliable comfort for every home and every season'),
  // final10: whole-block blur-in (no stagger), the block's own blur: plain, outlined, wrapped over several lines, mixed direction.
  ...head('block-blur', [4, 8], { animation: 'blur-in' }, 'Reliable comfort for every home and every season'),
  ...head('block-blur-outline', [4, 8], { animation: 'blur-in', typography: { outline: RED } }, 'Reliable comfort for every home and every season'),
  ...head('block-blur-multi-outline', [4, 8], { animation: 'blur-in', typography: { outline: RED } }, MULTI),
  ...head('block-blur-mixed-outline', [4, 8], { animation: 'blur-in', typography: { outline: RED } }, MIX_AR),
  ...head('base-blur-word-outline', [5, 9], { animation: 'blur-in', motion: { stagger: 'word', staggerFrames: 4 }, typography: { outline: RED } }, 'Reliable comfort for every home and every season'),
  ...head('base-blur-line-outline', [8], { animation: 'blur-in', motion: { stagger: 'line', staggerFrames: 8 }, typography: { outline: RED } }, MULTI),
  ...head('mixed-travel-blur', [8, 14, S], { animation: 'blur-in', motion: { stagger: 'word', staggerFrames: 4, direction: 'right' }, typography: { outline: RED } }, MIX_AR),
  ...head('mixed-punct-static', [S], { scale: 0.05, typography: { outline: RED } }, PUNCT),
  ...head('mixed-punct-just', [S], { textAlign: 'justify', x: 0.5, scale: 0.05, typography: { outline: RED } }, PUNCT),
  ...head('mixed-punct-just-ar', [S], { textAlign: 'justify', scale: 0.05, typography: { outline: RED } }, 'مرحبا، Smart Home! ' + PUNCT),
  ...head('mixed-punct-stag', [S], { animation: 'slide-up', scale: 0.05, motion: { stagger: 'word', staggerFrames: 3 }, typography: { outline: RED } }, PUNCT),
  ...head('static-ref', [S], { typography: { outline: RED } }, SHARP),
  ...head('justify', [S], { textAlign: 'justify', x: 0.5, scale: 0.05, typography: { outline: RED } }, JUST),
  ...head('justify-ar', [S], { textAlign: 'justify', scale: 0.05, typography: { outline: RED } }, AR + ' ' + AR),
  ...head('grad-word', [S], { animation: 'slide-up', typography: { gradient: GRAD, outline: RED } }, MULTI),
  ...cta('cta', [S], { typography: { outline: { color: '#ff0000', width: 0.05 } } }),
  ...cta('cta-shadow', [S], { typography: { outline: { color: '#ff0000', width: 0.05 }, shadow: { color: '#00ff00', distance: 0.08, softness: 0.04 } } }),
  ...cta('cta-ar', [S], { typography: { outline: { color: '#ff0000', width: 0.05 } } }, 'احجز عرض سعر مجاني'),
]
// EXTRA='[{"id":..,"frames":[90],"patch":{..},"text":".."}]' adds one-off cases (probing).
if (process.env.EXTRA) for (const x of JSON.parse(process.env.EXTRA)) cases.push(...head(x.id, x.frames ?? [S], x.patch ?? {}, x.text))
const todo = filter ? cases.filter((c) => c.id.includes(filter)) : cases
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5344}${process.env.BASEPATH ?? "/"}`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const report = []
for (const c of todo) {
  await page.evaluate((cc) => window.__mount(cc), c)
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(900)
  const m = await page.evaluate(() => {
    const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio)
    const fr = player.getBoundingClientRect()
    const line = player.querySelector('[data-testid="text-line"],[data-testid="motion-unit"],[data-testid="entrance-word"]')
    const under = player.querySelector('[data-testid="text-outline-underlay"]')
    const ops = [...player.querySelectorAll('[data-testid="entrance-word"],[data-testid="motion-unit"]')].map((e) => +getComputedStyle(e).opacity)
    return { x: fr.left, y: fr.top, w: fr.width, h: fr.height, fontPx: line ? parseFloat(getComputedStyle(line).fontSize) : (() => { const u = player.querySelector('[data-testid="text-outline-underlay"] svg text'); return u ? parseFloat(getComputedStyle(u).fontSize) : null })(), underlay: under ? under.getAttribute('data-outline-kind') ?? 'ring' : null, svgTexts: under ? under.querySelectorAll('svg text').length : 0, opMin: ops.length ? Math.min(...ops) : null, opMax: ops.length ? Math.max(...ops) : null }
  })
  await page.screenshot({ path: `${outDir}/${c.id}-preview.png`, clip: { x: m.x, y: m.y, width: m.w, height: m.h } })
  const cap = await page.evaluate((cc) => window.__capture(cc), c)
  if (!cap.ok) { console.log(c.id, 'export FAILED', cap.error); continue }
  fs.writeFileSync(`${outDir}/${c.id}-export.png`, Buffer.from(cap.png, 'base64'))
  const typo = (c.layerPatch.headline.typography ?? c.layerPatch.cta?.typography) ?? null
  report.push({ id: c.id, base: c.base, frame: c.frame, ...m, exportSize: [cap.width, cap.height], outline: typo?.outline ?? null, gradient: Boolean(typo?.gradient) })
  console.log(c.id.padEnd(26), 'underlay', m.underlay, 'svgTexts', m.svgTexts, 'op', m.opMin, m.opMax, 'fontPx', m.fontPx)
}
const prev = fs.existsSync(`${outDir}/report.json`) && filter ? JSON.parse(fs.readFileSync(`${outDir}/report.json`)).filter((r) => !report.some((n) => n.id === r.id)) : []
fs.writeFileSync(`${outDir}/report.json`, JSON.stringify([...prev, ...report], null, 1))
await browser.close()
