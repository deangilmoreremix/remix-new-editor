// Usage: PORT=5307 CHROMIUM_PATH=/opt/pw-browsers/chromium/... node biz/biz.mjs <outDir> <label>
// Renders every industry project (industries.mjs) at 16:9, 9:16, 1:1, 4:5, at a mid-video frame and at the end card, in the live Player (preview)
// and through the production export-still path, and measures real DOM geometry. Writes <label>-report.json and per-render PNGs.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { INDUSTRIES, ASPECTS } from './industries.mjs'

const [outDir, label = 'after'] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
// BIZ_URL lets the page be served by the repo's own vite (e.g. http://127.0.0.1:5313/docs/remotion-upgrade/harness/biz.html) instead of the harness config.
const BIZ_URL = process.env.BIZ_URL ?? `http://localhost:${process.env.PORT ?? 5307}/biz.html`
const only = process.env.ONLY ? process.env.ONLY.split(',') : null
const savePng = process.env.SAVE_ALL === '1'
const TOKEN = /\{\{[^}]*\}\}|\[\[[^\]]*\]\]|%[A-Z_]{3,}%|<<[^>]*>>|\b(?:undefined|null|NaN)\b|\[object/i
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(BIZ_URL, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)

const measure = () => {
  const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio)
  const fr = player.getBoundingClientRect()
  const rel = (r) => ({ left: r.left - fr.left, right: r.right - fr.left, top: r.top - fr.top, bottom: r.bottom - fr.top })
  const texts = []
  // When the branded end card is on screen it is opaque and covers every overlay beneath it: only what the viewer can see is measured.
  const endEl = [...player.querySelectorAll('div')].find((d) => d.style.zIndex === '10000') ?? null
  const walker = document.createTreeWalker(player, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent.trim(); if (!t) continue
    if (endEl && !endEl.contains(n)) continue
    const range = document.createRange(); range.selectNodeContents(n)
    const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0)
    if (!rects.length) continue
    const l = Math.min(...rects.map((r) => r.left)), r = Math.max(...rects.map((r) => r.right)), tp = Math.min(...rects.map((r) => r.top)), b = Math.max(...rects.map((r) => r.bottom))
    texts.push({ text: t, ...rel({ left: l, right: r, top: tp, bottom: b }), fontPx: parseFloat(getComputedStyle(n.parentElement).fontSize) })
  }
  // Pictures drawn by the layers (logo, product): every <img> that is not the full-frame footage still.
  const images = [...player.querySelectorAll('img')].filter((e) => !endEl || endEl.contains(e)).map((e) => rel(e.getBoundingClientRect())).filter((r) => r.right - r.left > 2 && (r.right - r.left) < fr.width * 0.95)
  return { frame: { w: fr.width, h: fr.height }, texts, images }
}

// A dev-server reload (another file saved while a run is in progress) destroys the page: reopen it and redo the case.
async function reopen() {
  await page.goto(BIZ_URL, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => window.__ready === true)
}
async function ev(fn, arg) {
  for (let attempt = 0; ; attempt++) {
    try { return await page.evaluate(fn, arg) } catch (e) {
      if (attempt >= 3 || !/context was destroyed|navigation/i.test(String(e.message))) throw e
      await reopen()
    }
  }
}
const rows = []
const t0 = Date.now()
for (const proj of INDUSTRIES.filter((p) => !only || only.includes(p.id))) {
  for (const aspect of ASPECTS) {
    for (const stage of ['video', 'endcard']) {
      const c = { id: `${proj.id}-${aspect.replace(':', 'x')}-${stage}`, aspect, layout: proj.layout, brand: proj.brand, logo: proj.logo, product: proj.product, frame: stage === 'endcard' ? 999 : 90 }
      await ev((cc) => window.__mount(cc), c)
      const m = await ev(measure)
      const k = ({ '16:9': 1920, '4:3': 1440, '21:9': 2520 }[c.aspect] ?? 1080) / m.frame.w // preview px -> composition px
      const fw = m.frame.w, fh = m.frame.h
      const tol = 1
      const outside = m.texts.filter((t) => t.left < -tol || t.right > fw + tol || t.top < -tol || t.bottom > fh + tol)
      const imgOutside = m.images.filter((t) => t.left < -tol || t.right > fw + tol || t.top < -tol || t.bottom > fh + tol)
      const tokens = m.texts.filter((t) => TOKEN.test(t.text))
      const inter = (a, b) => { const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); return w > 1 && h > 1 ? w * h : 0 }
      let textOverlaps = 0, textOverImage = 0
      // Overlap is judged on the INK band of each line (0.8 em tall, centred), not the font's content box: adjacent lines of one paragraph
      // legitimately share content-box leading at line-height ~1.1, but their glyphs never touch.
      const ink = (t) => { const cy = (t.top + t.bottom) / 2, hh = Math.min((t.bottom - t.top) / 2, 0.4 * t.fontPx / k); return { ...t, top: cy - hh, bottom: cy + hh } }
      const inks = m.texts.map(ink)
      for (let i = 0; i < inks.length; i++) for (let j = i + 1; j < inks.length; j++) if (inter(inks[i], inks[j]) > 4) textOverlaps++
      for (const t of inks) for (const im of m.images) if (inter(t, im) > 0.1 * (t.right - t.left) * (t.bottom - t.top)) textOverImage++
      // Secondary measurements: how the end card spends its space and breaks long values.
      const raw = [proj.brand.website, proj.brand.phone, proj.brand.offer, proj.brand.headline, proj.brand.businessName].filter(Boolean).join(' ')
      const host = (() => { try { return new URL(/^https?:/i.test(proj.brand.website ?? '') ? proj.brand.website : `https://${proj.brand.website}`).hostname.replace(/^www\./, '') } catch { return '' } })()
      // Runs that print the website host: the end card should say it once (the call to action or the contact line, not both).
      const hostRepeats = stage === 'endcard' && host ? m.texts.filter((t) => t.text.toLowerCase().replace(/\s/g, '').includes(host.toLowerCase())).length : null
      // A word cut in two by a line break: two stacked runs whose join is a single token of the original data.
      let midWordBreaks = 0
      for (let i = 0; i < m.texts.length - 1; i++) { const a = m.texts[i], b = m.texts[i + 1]; if (b.top > a.top + 2 && /[A-Za-z0-9]$/.test(a.text) && /^[A-Za-z0-9]/.test(b.text) && a.text.length > 3 && raw.includes(a.text.split(' ').pop() + b.text.split(' ')[0])) midWordBreaks++ }
      const logoRect = m.images.length ? m.images.reduce((x, y) => ((x.right - x.left) * (x.bottom - x.top) >= (y.right - y.left) * (y.bottom - y.top) ? x : y)) : null
      const q = stage === 'video' ? await ev((cc) => window.__quality(cc), c) : null
      const cap = await ev((cc) => window.__capture(cc), c)
      const row = {
        id: c.id, industry: proj.id, aspect, stage, textRuns: m.texts.length, images: m.images.length,
        outside: outside.map((t) => t.text.slice(0, 30)), imgOutside: imgOutside.length, tokens: tokens.map((t) => t.text.slice(0, 30)), textOverlaps, textOverImage,
        minFontCompPx: m.texts.length ? Math.round(Math.min(...m.texts.map((t) => t.fontPx))) : null,
        hostRepeats, midWordBreaks, logoCompPx: stage === 'endcard' && logoRect ? [Math.round((logoRect.right - logoRect.left) * k), Math.round((logoRect.bottom - logoRect.top) * k)] : null,
        exportOk: Boolean(cap.ok), exportSize: cap.ok ? [cap.width, cap.height] : cap.error, quality: q,
        pass: outside.length === 0 && imgOutside.length === 0 && tokens.length === 0 && textOverlaps === 0 && textOverImage === 0 && Boolean(cap.ok),
      }
      rows.push(row)
      if (cap.ok && (savePng || !row.pass || stage === 'video')) {
        fs.writeFileSync(path.join(outDir, `${label}-${c.id}-export.png`), Buffer.from(cap.png, 'base64'))
        if (savePng || !row.pass) await page.screenshot({ path: path.join(outDir, `${label}-${c.id}-preview.png`), clip: { x: 0, y: 0, width: 960, height: Math.ceil(fh) } })
      }
      console.log(c.id.padEnd(34), row.pass ? 'PASS' : 'FAIL', 'out', outside.length, 'imgOut', imgOutside.length, 'tok', tokens.length, 'txtOv', textOverlaps, 'txtImg', textOverImage, 'export', cap.ok ? 'ok' : 'FAILED', q ? `score ${q.score}` : '')
    }
  }
}
fs.writeFileSync(path.join(outDir, `${label}-report.json`), JSON.stringify({ label, seconds: Math.round((Date.now() - t0) / 1000), rows }, null, 1))
const pass = rows.filter((r) => r.pass).length
console.log(`${label}: ${pass}/${rows.length} renders passed`)
await browser.close()
