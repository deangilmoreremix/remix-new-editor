// Real-Chromium check of the missing-glyph probe (layoutQa.canvasGlyphProbe): characters this machine's fonts draw vs a code point no font has.
import { chromium } from 'playwright'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage()
await page.goto(`http://localhost:${process.env.PORT ?? 5307}/biz.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const cases = [['A', true], ['é', true], ['東', true], ['م', true], ['א', true], ['😀', true], ['$', true], ['\u{10FFFE}', false], ['\u{10FFFD}', false], ['\u{FDD0}', false]]
const out = await page.evaluate((cs) => cs.map(([ch, want]) => ({ ch: ch.codePointAt(0).toString(16), want, got: window.__PL.canvasGlyphProbe(ch, 'sans-serif') })), cases)
const missing = await page.evaluate(() => window.__PL.findMissingGlyphs('Roofing 東京 مرحبا \u{10FFFD}', 'sans-serif', window.__PL.canvasGlyphProbe))
let bad = 0
for (const r of out) { const ok = r.got === r.want; if (!ok) bad++; console.log(r.ch.padStart(6), 'want', r.want, 'got', r.got, ok ? 'ok' : 'MISMATCH') }
console.log('findMissingGlyphs ->', JSON.stringify(missing), missing.length === 1 ? 'ok' : 'MISMATCH')
console.log(`probe: ${out.length - bad}/${out.length} as expected`)
await browser.close()
