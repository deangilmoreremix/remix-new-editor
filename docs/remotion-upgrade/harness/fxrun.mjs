// Usage: PORT=5303 CHROMIUM_PATH=/opt/pw-browsers/chromium node fxrun.mjs probes|product <outDir> [id,id]
import { chromium } from 'playwright'
import fs from 'node:fs'
import { CASES, VIDEO_CASES } from './fx-cases.mjs'
const [mode, outDir, ids] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const only = ids ? ids.split(',') : null
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5303}/fx.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
if (mode === 'probes') {
  const list = await page.evaluate(() => window.__probeIds)
  const report = []
  for (const p of list.filter((x) => !only || only.includes(x.id))) {
    await page.evaluate((id) => window.__probeMount(id), p.id)
    await page.locator('#probe').screenshot({ path: `${outDir}/${p.id}-preview.png` })
    const r = await page.evaluate((id) => window.__probeExport(id), p.id)
    if (!r.ok) { console.log(p.id, 'EXPORT FAILED', r.error); report.push({ ...p, exportError: r.error }); continue }
    fs.writeFileSync(`${outDir}/${p.id}-export.png`, Buffer.from(r.png, 'base64'))
    report.push(p)
    console.log(p.id, 'ok')
  }
  fs.writeFileSync(`${outDir}/probes.json`, JSON.stringify(report, null, 1))
} else if (mode === 'video') {
  for (const c of VIDEO_CASES.filter((x) => !only || only.includes(x.id))) {
    const r = await page.evaluate((cc) => window.__fxExportVideo(cc), c)
    if (!r.ok) { console.log(c.id, 'EXPORT FAILED', r.reason, r.error); continue }
    fs.writeFileSync(`${outDir}/${c.id}.${r.ext}`, Buffer.from(r.b64, 'base64'))
    console.log(c.id, JSON.stringify({ ...r, b64: undefined }))
    // The same frames as stills through the still-export path, to compare with the decoded MP4 frames.
    for (const f of [15, 60, 120]) {
      const s = await page.evaluate((a) => window.__fxCapture({ ...a.c, frame: a.f }), { c, f })
      if (s.ok) fs.writeFileSync(`${outDir}/${c.id}-still-${f}.png`, Buffer.from(s.png, 'base64'))
    }
  }
} else {
  const report = []
  for (const c of CASES.filter((x) => !only || only.includes(x.id))) {
    await page.evaluate((cc) => window.__fxMount(cc), c)
    await page.locator('#stage').screenshot({ path: `${outDir}/${c.id}-preview.png` })
    const r = await page.evaluate((cc) => window.__fxCapture(cc), c)
    if (!r.ok) { console.log(c.id, 'EXPORT FAILED', r.error); report.push({ id: c.id, label: c.label, exportError: r.error }); continue }
    fs.writeFileSync(`${outDir}/${c.id}-export.png`, Buffer.from(r.png, 'base64'))
    report.push({ id: c.id, label: c.label })
    console.log(c.id, 'ok', r.width, r.height)
  }
  fs.writeFileSync(`${outDir}/product.json`, JSON.stringify(report, null, 1))
}
await browser.close()
