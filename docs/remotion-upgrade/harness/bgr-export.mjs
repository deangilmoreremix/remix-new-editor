// Usage: PORT=5341 node bgr-export.mjs <bgrDir>   (after bgr.mjs). Draws the ORIGINAL and the CUT-OUT picture as a product-image layer over a solid green backdrop
// through the production still export (captureCompositionFrame) and measures the exported pixels: is the plain background gone?
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
const [dir] = process.argv.slice(2)
const PORT = process.env.PORT ?? 5341
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 900 } })
await page.goto(`http://localhost:${PORT}/ml.html`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
const svg = (w, h, body) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`)}`
const BACK = [45, 106, 79] // #2d6a4f
const results = []
const check = (name, pass, detail) => { results.push({ name, pass: !!pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, JSON.stringify(detail).slice(0, 400)) }
const near = (a, b, t) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= t
for (const name of ['apple']) {
  const orig = 'data:image/png;base64,' + fs.readFileSync(`bgr-fixtures/subject-${name}.png`).toString('base64')
  const cut = 'data:image/png;base64,' + fs.readFileSync(`${dir}/${name}-cutout.png`).toString('base64')
  const still = async (id, url, transparency) => {
    const c = { id, aspect: '16:9', kind: 'headline', hideText: true, layout: 'product-showcase', noDim: true, posterUrl: svg(1920, 1080, `<rect width="1920" height="1080" fill="#2d6a4f"/>`), brand: { productUrl: url }, hints: { [url]: { aspect: 640 / 480, hasTransparency: transparency } }, frame: 30,
      layerPatch: { productImage: { visible: true, x: 0.3, y: 0.15, scale: 0.4, imageStyle: { shape: 'square', radius: 0, fit: 'contain', cropX: 0.5, cropY: 0.5, borderWidth: 0, borderColor: '#fff', shadow: 'none', fill: null, auto: false } } } }
    await page.evaluate((cc) => window.__mount(cc), c)
    const cap = await page.evaluate((cc) => window.__capture(cc), c); if (!cap.ok) throw new Error(cap.error)
    const buf = Buffer.from(cap.png, 'base64'); fs.writeFileSync(`${dir}/${id}.png`, buf); return PNG.sync.read(buf)
  }
  const a = await still(`${name}-export-original`, orig, false), b = await still(`${name}-export-cutout`, cut, true)
  // frame box of the picture = where either differs from the backdrop
  const px = (p, x, y) => { const i = (y * p.width + x) * 4; return [p.data[i], p.data[i + 1], p.data[i + 2]] }
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1
  for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) if (!near(px(a, x, y), BACK, 20)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  const w = x1 - x0 + 1, h = y1 - y0 + 1
  // background-class pixels of the picture: outside the ellipse (centre 320,260 r 150,165 of 640x480) scaled to the box
  const sx = w / 640, sy = h / 480
  let n = 0, origBg = 0, cutBg = 0, subjN = 0, subjSame = 0
  for (let yy = 0; yy < 480; yy += 4) for (let xx = 0; xx < 640; xx += 4) {
    const e = ((xx - 320) / 150) ** 2 + ((yy - 260) / 165) ** 2
    const X = Math.round(x0 + xx * sx), Y = Math.round(y0 + yy * sy)
    if (e > 1.56 && yy > 130) { n++; if (!near(px(a, X, Y), BACK, 30)) origBg++; if (near(px(b, X, Y), BACK, 30)) cutBg++ }
    else if (e < 0.64) { subjN++; if (near(px(a, X, Y), px(b, X, Y), 40)) subjSame++ }
  }
  check(`${name}: exported ORIGINAL picture keeps its plain background (control: >95% of background-class pixels are not the backdrop)`, origBg / n > 0.95, { backgroundSamples: n, notBackdrop: origBg, pictureBox: { x0, y0, x1, y1 } })
  check(`${name}: exported CUT-OUT picture shows the backdrop through the removed background (>99% of background-class pixels equal the backdrop)`, cutBg / n > 0.99, { backgroundSamples: n, equalsBackdrop: cutBg })
  check(`${name}: the subject itself is unchanged by the removal in the export (>97% of subject pixels match the original)`, subjSame / subjN > 0.97, { subjectSamples: subjN, same: subjSame })
}
fs.writeFileSync(`${dir}/bgr-export-report.json`, JSON.stringify(results, null, 1))
console.log('checks', results.length, 'passed', results.filter((r) => r.pass).length)
await browser.close()
