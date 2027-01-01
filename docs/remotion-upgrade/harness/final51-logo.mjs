// Usage: PORT=5532 CHROMIUM_PATH=/opt/pw-browsers/chromium node final51-logo.mjs <outDir>
// Missing-logo state: the batch panel passes the template's logo to every recipient (no per-contact logo field), so a business with no logo is
// the template with `brand.logoUrl = null` (what prepareRecipientInput gives when mediaFor / the template has none). Renders the real composition
// at 16:9, 9:16 and 1:1, frame inside the main video and inside the end card, with and without a logo, and reports broken images, empty boxes and
// the text positions, plus the decoded MP4 frame of the no-logo case.
import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const LOGO = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><circle cx="200" cy="200" r="190" fill="#ef4444"/><text x="200" y="250" font-size="150" font-family="sans-serif" font-weight="800" fill="#fff" text-anchor="middle">AC</text></svg>')}`
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1100 }, deviceScaleFactor: 1 })
const errors = []; page.on('pageerror', (e) => errors.push(e.message))
const failed = []; page.on('requestfailed', (r) => { if (!/remotion\.pro/.test(r.url())) failed.push(r.url().slice(0, 100)) })
await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5532}/fx.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const rows = []
for (const aspect of ['16:9', '9:16', '1:1']) for (const [stateName, logo] of [['logo', LOGO], ['nologo', null]]) for (const [where, frame] of [['main', 30], ['endcard', 'end']]) {
  const spec = { aspect, layout: 'business-introduction', brand: { logoUrl: logo, businessName: 'Acme Plumbing', headline: 'Fast, friendly repairs', cta: 'Call 555-0100', phone: '555-0100' }, settings: { showEndCard: true, durationInFrames: 90 } }
  spec.frame = frame === 'end' ? 80 : frame
  const id = `${aspect.replace(':', 'x')}-${stateName}-${where}`
  await page.evaluate((s) => window.__fxMount(s), spec)
  await page.locator('#stage').screenshot({ path: `${outDir}/${id}.png` })
  const info = await page.evaluate(() => {
    const st = document.querySelector('#stage'); const r0 = st.getBoundingClientRect()
    const imgs = [...st.querySelectorAll('img')].map((i) => ({ srcEmpty: !i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, w: Math.round(i.getBoundingClientRect().width), h: Math.round(i.getBoundingClientRect().height) }))
    const find = (t) => { const w = document.createTreeWalker(st, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) if (n.textContent.includes(t)) { const rg = document.createRange(); rg.selectNodeContents(n); const b = rg.getBoundingClientRect(); return { l: +(b.left - r0.left).toFixed(1), t: +(b.top - r0.top).toFixed(1), r: +(b.right - r0.left).toFixed(1), b: +(b.bottom - r0.top).toFixed(1) } } return null }
    return { imgs, brokenImgs: imgs.filter((i) => i.srcEmpty || !i.ok).length, name: find('Acme Plumbing'), headline: find('Fast, friendly'), frameW: Math.round(r0.width) }
  })
  rows.push({ id, aspect, state: stateName, where, frame: spec.frame, ...info })
  console.log(id, 'imgs', info.imgs.length, 'broken', info.brokenImgs, 'name', JSON.stringify(info.name))
}
// decoded MP4 frame of the no-logo project (the export must not differ from the preview)
for (const aspect of ['16:9', '9:16', '1:1']) {
  const spec = { aspect, layout: 'business-introduction', brand: { logoUrl: null, businessName: 'Acme Plumbing', headline: 'Fast, friendly repairs', cta: 'Call 555-0100', phone: '555-0100' }, settings: { showEndCard: true, durationInFrames: 60 }, frame: 30 }
  const r = await page.evaluate((s) => window.__fxExportVideo(s), spec)
  const id = `${aspect.replace(':', 'x')}-nologo-mp4`
  if (!r.ok) { rows.push({ id, error: r.error }); console.log(id, 'EXPORT FAILED', r.error); continue }
  fs.writeFileSync(`${outDir}/${id}.mp4`, Buffer.from(r.b64, 'base64'))
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', `${outDir}/${id}.mp4`, '-vf', 'select=eq(n\\,30)', '-vsync', '0', '-frames:v', '1', `${outDir}/${id}-f30.png`])
  fs.rmSync(`${outDir}/${id}.mp4`)
  rows.push({ id, w: r.w, h: r.h, frames: r.frames, ext: r.ext }); console.log(id, r.w + 'x' + r.h, r.frames, 'frames')
}
fs.writeFileSync(`${outDir}/logo-report.json`, JSON.stringify({ rows, pageErrors: errors, failedRequests: [...new Set(failed)] }, null, 1))
await browser.close()
