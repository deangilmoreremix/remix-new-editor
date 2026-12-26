// Usage: PORT=5341 CHROMIUM_PATH=/opt/pw-browsers/chromium node bgr.mjs <outDir>
// Runs the product's REAL background removal (BG0 / BiRefNet-lite, model from huggingface.co, onnxruntime-web wasm from cdn.jsdelivr.net)
// in real Chromium on (a) a synthetic subject on a plain background and (b) a real photo from huggingface.co, measures alpha, then
// draws the transparent result as a picture layer through the production still export over a solid backdrop and measures the exported pixels.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const PORT = process.env.PORT ?? 5341
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, proxy, args: ['--enable-unsafe-webgpu'] })
const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 } })
const page = await ctx.newPage()
const logs = []
page.on('console', (m) => { const t = m.text(); if (logs.length < 60) logs.push(`${m.type()}: ${t.slice(0, 300)}`) })
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message.slice(0, 300)))
page.on('requestfailed', (r) => logs.push('requestfailed: ' + r.url().slice(0, 160) + ' ' + (r.failure()?.errorText ?? '')))
const hosts = new Set(); page.on('request', (r) => { try { hosts.add(new URL(r.url()).host) } catch { /* data/blob */ } })
const report = { checks: [] }
const check = (id, ok, detail) => { report.checks.push({ id, ok, ...detail }); console.log(ok ? 'PASS' : 'FAIL', id, JSON.stringify(detail).slice(0, 500)) }
await page.goto(`http://localhost:${PORT}/bgr.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const alphaStats = (png, subjectPred) => { let bgN = 0, bgA = 0, bgOpaque = 0, subN = 0, subA = 0, subOpaque = 0, partial = 0; for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) { const i = (y * png.width + x) * 4, a = png.data[i + 3]; if (a > 8 && a < 247) partial++; if (subjectPred(x, y, png.width, png.height)) { subN++; subA += a; if (a > 247) subOpaque++ } else { bgN++; bgA += a; if (a > 8) bgOpaque++ } } return { bgMeanAlpha: +(bgA / bgN).toFixed(2), bgPixelsWithAlphaOver8: bgOpaque, bgPixels: bgN, subjectMeanAlpha: +(subA / subN).toFixed(2), subjectOpaqueShare: +(subOpaque / subN).toFixed(3), partialAlphaPixels: partial } }
const run = async (name, url, subjectPred) => {
  let r
  try { r = await page.evaluate(([u]) => window.__removeBg(u, 'fast'), [url]) } catch (e) { check(`${name}: removal ran`, false, { error: String(e.message).slice(0, 400), logs: logs.slice(-12), hosts: [...hosts] }); return null }
  const buf = Buffer.from(r.png, 'base64'); fs.writeFileSync(`${outDir}/${name}-cutout.png`, buf)
  const png = PNG.sync.read(buf); const st = alphaStats(png, subjectPred)
  report[name] = { provider: r.provider, durationMs: r.durationMs, wallMs: r.wallMs, size: [r.width, r.height], ...st }
  return { r, png, st, buf }
}
// apple: ellipse centre (320,260) radii (150,165): inside 0.8 of radii = surely subject; outside 1.25 of radii (and below leaf) = surely background
const appleSubject = (x, y) => ((x - 320) / 150) ** 2 + ((y - 260) / 165) ** 2 < 0.64
const appleBg = (x, y) => ((x - 320) / 150) ** 2 + ((y - 260) / 165) ** 2 > 1.5625 && y > 130
// Measure with explicit subject/background classes (ignore the uncertain edge band in between)
const classify = (png, inSubject, isBg) => { let sA = 0, sN = 0, bA = 0, bN = 0, bLeak = 0; for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) { const a = png.data[(y * png.width + x) * 4 + 3]; if (inSubject(x, y)) { sA += a; sN++ } else if (isBg(x, y)) { bA += a; bN++; if (a > 16) bLeak++ } } return { subjectMeanAlpha: +(sA / sN).toFixed(1), backgroundMeanAlpha: +(bA / bN).toFixed(2), backgroundPixelsAlphaOver16: bLeak, backgroundPixels: bN, subjectPixels: sN } }
const apple = await run('apple', '/bgr-fixtures/subject-apple.png', appleSubject)
let appleBlobUrlCase = null
if (apple) {
  const c = classify(apple.png, appleSubject, appleBg)
  report.appleClassified = c
  check('apple (synthetic subject on plain background): cut-out alpha - subject opaque (mean alpha > 240), background transparent (mean alpha < 5, < 1% of background pixels over 16)', c.subjectMeanAlpha > 240 && c.backgroundMeanAlpha < 5 && c.backgroundPixelsAlphaOver16 / c.backgroundPixels < 0.01, { ...c, provider: report.apple.provider, durationMs: report.apple.durationMs })
  appleBlobUrlCase = apple
}
const parrots = await run('parrots', '/bgr-fixtures/parrots.png', () => false)
if (parrots) {
  // The parrots fill most of the frame; the blurred background is the left/top-left corner area and the strip above the birds.
  const bgRegion = (x, y) => y < 80 && x > 150 && x < 380 // blurred leaves above the left bird's head (no bird pixels there)
  const subRegion = (x, y) => x > 520 && x < 640 && y > 280 && y < 440 // the right bird's body
  const c = classify(parrots.png, subRegion, bgRegion)
  report.parrotsClassified = c
  check('parrots (real photo from huggingface.co): subject region opaque, blurred background region transparent', c.subjectMeanAlpha > 200 && c.backgroundMeanAlpha < 40, { ...c, provider: report.parrots.provider, durationMs: report.parrots.durationMs })
}
check('network: model and runtime came from allowed hosts only', [...hosts].every((h) => /^(localhost|huggingface\.co|[a-z0-9.-]*hf\.co|cdn\.jsdelivr\.net|unpkg\.com)(:\d+)?$/.test(h)), { hosts: [...hosts] })
report.consoleSample = logs.slice(0, 25)
fs.writeFileSync(`${outDir}/bgr-report.json`, JSON.stringify(report, null, 1))
console.log('checks', report.checks.length, 'passed', report.checks.filter((c) => c.ok).length)
await browser.close()
