// Usage: PORT=<vite port> CHROMIUM_PATH=... node bidiprobe.mjs [cases.json]
// One line per case: DIFF (pixels) when the browser draws the rewritten paragraph (analyzeRuns + realRuns) differently from the original text.
import { chromium } from 'playwright'
import fs from 'node:fs'
const file = process.argv[2] ?? new URL('./bidiprobe-cases.json', import.meta.url).pathname
const cases = JSON.parse(fs.readFileSync(file, 'utf8'))
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 920, height: 800 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5403}/bidiprobe.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
let bad = 0
const CH = 10
const compare = ([x, y]) => new Promise((resolve) => {
  const load = (u) => new Promise((r) => { const im = new Image(); im.onload = () => r(im); im.src = u })
  Promise.all([load(x), load(y)]).then(([A, B]) => {
    const px = (im) => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, im.width, im.height).data }
    const da = px(A), db = px(B)
    if (da.length !== db.length) return resolve(-1)
    let n = 0
    for (let k = 0; k < da.length; k += 4) if (Math.abs(da[k] - db[k]) > 24) n++
    resolve(n)
  })
})
for (let s = 0; s < cases.length; s += CH) {
  const chunk = cases.slice(s, s + CH)
  await page.evaluate((c) => window.__render(c), chunk)
  await page.evaluate(() => document.fonts.ready)
  for (let i = 0; i < chunk.length; i++) {
    const rows = await page.$$(`.row[data-k="${i}"]`)
    const [a, b, c] = await Promise.all(rows.map((r) => r.screenshot()))
    const d = async (x, y) => (Buffer.compare(x, y) === 0 ? 0 : page.evaluate(compare, ['data:image/png;base64,' + x.toString('base64'), 'data:image/png;base64,' + y.toString('base64')]))
    const diff = await d(a, b)
    const flip = await d(a, c)
    // a real mirroring error is a whole glyph (and the inverted rewrite would be the better match); a sub-pixel residue (kerning lost at an isolate edge) is far smaller than the inverted rewrite's error
    const verdict = diff === 0 ? 'same' : diff <= 150 ? 'residue' : diff < flip * 0.5 ? 'residue' : 'WRONG'
    if (verdict === 'WRONG') bad++
    console.log(verdict.padEnd(7), 'rewrite diff px', String(diff).padStart(5), 'inverted-rewrite diff px', String(flip).padStart(5), JSON.stringify(chunk[i].text), chunk[i].rtl === undefined ? '' : chunk[i].rtl ? 'rtl' : 'ltr')
  }
}
console.log('wrong:', bad, 'of', cases.length)
await browser.close()
