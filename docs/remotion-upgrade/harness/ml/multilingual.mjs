// Usage: PORT=5311 CHROMIUM_PATH=/opt/pw-browsers/chromium node ml/multilingual.mjs <outDir>
// Real-Chromium multilingual verification: for each language x {16:9, 9:16} x {businessName, headline, cta} the production composition is
// drawn in the live Player (preview DOM geometry), rendered through the production export-still path (PNG), and checked:
//  inside-frame (DOM + exported ink bbox), glyphs (canvas probe vs .notdef + ink present in every drawn line of the PNG), RTL alignment,
//  CJK/grapheme wrapping (lines re-join to the source; no break inside a grapheme cluster, none starts with a combining mark / ZWJ).
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
import path from 'node:path'
import { LANGS } from './strings.mjs'

const outDir = process.argv[2]
fs.mkdirSync(outDir, { recursive: true })
const only = process.env.ONLY ? process.env.ONLY.split(',') : null
const ASPECTS = process.env.ASPECTS ? process.env.ASPECTS.split(',') : ['16:9', '9:16']
const KINDS = [['businessName', 'name_'], ['headline', 'headline'], ['cta', 'cta']]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5311}/ml.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)

// Ink = pixels far from the dominant colour inside a rect.
function ink(png, r) {
  const x0 = Math.max(0, Math.floor(r.left)), x1 = Math.min(png.width, Math.ceil(r.right)), y0 = Math.max(0, Math.floor(r.top)), y1 = Math.min(png.height, Math.ceil(r.bottom))
  const counts = new Map()
  for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const i = (y * png.width + x) * 4; const k = (png.data[i] >> 4) * 256 + (png.data[i + 1] >> 4) * 16 + (png.data[i + 2] >> 4); counts.set(k, (counts.get(k) ?? 0) + 1) }
  let bg = 0, best = 0; for (const [k, n] of counts) if (n > best) { best = n; bg = k }
  const br = (bg >> 8) * 16 + 8, bgG = ((bg >> 4) & 15) * 16 + 8, bb = (bg & 15) * 16 + 8
  let n = 0, minX = 1e9, maxX = -1, minY = 1e9, maxY = -1
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * png.width + x) * 4
    if (Math.abs(png.data[i] - br) + Math.abs(png.data[i + 1] - bgG) + Math.abs(png.data[i + 2] - bb) > 120) { n++; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y }
  }
  return { n, bbox: n ? { left: minX, top: minY, right: maxX + 1, bottom: maxY + 1 } : null }
}
const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const MARK_START = /^[\p{M}‍️‌]/u
const CLOSE_PUNCT = /^[。、，．,.！？!?」』）)】〉》ー々ゝゞ]/u   // CJK line-start prohibition (kinsoku), reported as a warning
function checkWrap(source, lines) {
  const issues = [], warns = []
  const norm = (s) => s.normalize('NFC').replace(/\s+/gu, '')
  if (norm(lines.join('')) !== norm(source)) issues.push(`lines do not rejoin to the source (${JSON.stringify(lines.join('|'))})`)
  // a break between two source lines must be on a grapheme boundary of the source
  const bounds = new Set(); let off = 0; for (const { segment } of seg.segment(source.replace(/\s+/gu, ''))) { off += segment.length; bounds.add(off) }
  let pos = 0
  for (let i = 0; i < lines.length - 1; i++) { pos += norm(lines[i]).length; if (!bounds.has(pos)) issues.push(`line ${i + 1}/${i + 2} break splits a grapheme cluster`) }
  for (let i = 1; i < lines.length; i++) { const t = lines[i].trimStart(); if (MARK_START.test(t)) issues.push(`line ${i + 1} starts with a combining mark/ZWJ`); if (CLOSE_PUNCT.test(t)) warns.push(`line ${i + 1} starts with prohibited punctuation "${t[0]}"`) }
  return { issues, warns }
}

// A dev-server reload (a source file saved while a run is in progress) destroys the page: reopen it and redo the step.
async function ev(fn, arg) {
  for (let attempt = 0; ; attempt++) {
    try { return await page.evaluate(fn, arg) } catch (e) {
      if (attempt >= 4 || !/context was destroyed|navigation|Target closed/i.test(String(e.message))) throw e
      await new Promise((r) => setTimeout(r, 2500))
      await page.goto(`http://localhost:${process.env.PORT ?? 5311}/ml.html`, { waitUntil: 'networkidle' })
      await page.waitForFunction(() => window.__ready === true)
      if (e.__redo) await page.evaluate(e.__redo[0], e.__redo[1])
    }
  }
}
const rows = []
for (const L of LANGS.filter((l) => !only || only.includes(l.id))) {
  for (const aspect of ASPECTS) for (const [kind, key] of KINDS) {
    const text = L[key]
    const align = L.rtl && process.env.ALIGN_START ? 'start' : undefined
    const c = { id: `${L.id}-${aspect.replace(':', 'x')}-${kind}`, aspect, kind, text, align }
    // mount + measure + capture are one unit: a reload in between needs the page mounted again.
    let m, cap
    for (let attempt = 0; ; attempt++) {
      try {
        await page.evaluate((cc) => window.__mount(cc), c)
        m = await page.evaluate((cc) => window.__measure(cc), c)
        cap = await page.evaluate((cc) => window.__capture(cc), c)
        break
      } catch (e) {
        if (attempt >= 4 || !/context was destroyed|navigation|Target closed/i.test(String(e.message))) throw e
        await new Promise((r) => setTimeout(r, 2500))
        await page.goto(`http://localhost:${process.env.PORT ?? 5311}/ml.html`, { waitUntil: 'networkidle' })
        await page.waitForFunction(() => window.__ready === true)
      }
    }
    if (!cap.ok) { rows.push({ id: c.id, lang: L.id, aspect, kind, ok: false, problems: ['export failed: ' + cap.error] }); console.log(c.id, 'EXPORT FAILED', cap.error); continue }
    const buf = Buffer.from(cap.png, 'base64'); fs.writeFileSync(path.join(outDir, `${c.id}.png`), buf)
    const png = PNG.sync.read(buf)
    const W = m.comp.w, H = m.comp.h
    const problems = [], warns = []
    const lines = m.lines.filter((l) => l.text.trim())
    if (!lines.length) problems.push('no text lines drawn')
    // 1. inside frame: DOM line ranges and exported ink
    for (const l of lines) if (l.left < 0 || l.top < 0 || l.right > W + 0.5 || l.bottom > H + 0.5) problems.push(`line outside frame: "${l.text.slice(0, 20)}" [${Math.round(l.left)},${Math.round(l.top)},${Math.round(l.right)},${Math.round(l.bottom)}] of ${W}x${H}`)
    let exportInk = null
    if (lines.length) {
      const all = { left: Math.min(...lines.map((l) => l.left)) - 8, right: Math.max(...lines.map((l) => l.right)) + 8, top: Math.min(...lines.map((l) => l.top)) - 8, bottom: Math.max(...lines.map((l) => l.bottom)) + 8 }
      exportInk = ink(png, { left: 0, top: 0, right: W, bottom: H })
      if (!exportInk.bbox) problems.push('export has no ink')
      else if (exportInk.bbox.left < 2 || exportInk.bbox.top < 2 || exportInk.bbox.right > W - 2 || exportInk.bbox.bottom > H - 2) problems.push(`exported ink touches/leaves the frame ${JSON.stringify(exportInk.bbox)}`)
      // 2. ink present in every drawn line (a line of blanks/tofu-less nothing)
      for (const l of lines) {
        const li = ink(png, { left: l.left, right: l.right, top: l.top, bottom: l.bottom })
        const chars = [...seg.segment(l.text.replace(/\s+/gu, ''))].length
        if (li.n < chars * 8) problems.push(`line "${l.text.slice(0, 16)}" has little ink in the export (${li.n}px for ${chars} clusters)`)
      }
      // preview vs export position of the text block: ink bbox must sit inside the DOM extent (+ tolerance)
      if (exportInk.bbox && kind !== 'cta') { const tol = 0.03 * W; if (exportInk.bbox.left < all.left - tol || exportInk.bbox.right > all.right + tol) warns.push('exported ink wider than the preview DOM extent') }
    }
    // 3. glyph probe with the layer's real family/weight
    const fam = lines[0]?.fontFamily, wt = lines[0]?.fontWeight
    const probe = fam ? await ev(([f, w2, t]) => window.__glyphProbe(f, w2, [t]), [fam, wt, text]) : { probed: [] }
    const missing = probe.probed.filter((p) => p.tofu || (p.blank && !/^\p{M}+$/u.test(p.cluster)))
    if (missing.length) problems.push(`no glyph (notdef/blank) for: ${missing.map((p) => `${p.cluster}(U+${p.cps})`).join(' ')}`)
    // 4. wrapping
    const wrap = checkWrap(text.normalize('NFC'), lines.map((l) => l.text))
    problems.push(...wrap.issues); warns.push(...wrap.warns)
    // 4b. bidi: an LTR phrase inside an RTL paragraph (and the reverse) must read in its own order (words left-to-right / right-to-left).
    if (L.id.startsWith('mixed') && kind === 'headline') {
      const order = await ev(() => { const out = {}; const w = document.createTreeWalker(document.querySelector('#root'), NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.textContent; for (const word of ['Open', 'all', 'week', 'مفتوح', 'طوال', 'الأسبوع']) { const i = t.indexOf(word); if (i >= 0 && !(word in out)) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + word.length); const q = r.getBoundingClientRect(); out[word] = [q.left, q.top] } } } return out }, null)
      // Compare only words that sit on the same drawn line (a phrase wrapped over two lines is checked per line).
      const pairs = (words, ok) => { for (let i = 0; i + 1 < words.length; i++) { const a2 = order[words[i]], b2 = order[words[i + 1]]; if (a2 && b2 && Math.abs(a2[1] - b2[1]) < 10 && !ok(a2[0], b2[0])) return `${words[i]}(${Math.round(a2[0])}) vs ${words[i + 1]}(${Math.round(b2[0])})` } return null }
      const badL = pairs(['Open', 'all', 'week'], (x, y) => x < y), badR = pairs(['مفتوح', 'طوال', 'الأسبوع'], (x, y) => x > y)
      if (badL) problems.push(`LTR phrase words are in reversed visual order: ${badL}`)
      if (badR) problems.push(`RTL phrase words are in reversed visual order: ${badR}`)
    }
    // 5. alignment / direction
    const rtlExpected = !!L.rtl
    const dir = lines[0]?.direction
    if (kind !== 'cta' && lines.length && rtlExpected && dir !== 'rtl') problems.push(`direction is ${dir}, expected rtl`)
    if (kind !== 'cta' && lines.length && !rtlExpected && dir === 'rtl') problems.push('direction is rtl for an LTR string')
    if (lines.length > 1 && (align === 'start' || m.lines[0]?.textAlign === 'start' || m.lines[0]?.textAlign === 'right' || m.lines[0]?.textAlign === 'left')) {
      const edge = rtlExpected ? 'right' : 'left'; const vals = lines.map((l) => l[edge]); if (Math.max(...vals) - Math.min(...vals) > W * 0.04) problems.push(`${edge} edges not aligned (${vals.map(Math.round)})`)
    }
    if (lines.length && lines[0].textAlign === 'center') {
      const centres = lines.map((l) => (l.left + l.right) / 2); if (Math.max(...centres) - Math.min(...centres) > W * 0.02 + 6) problems.push(`centred lines drift (${centres.map(Math.round)})`)
    }
    const row = { id: c.id, lang: L.id, aspect, kind, ok: problems.length === 0, text, lineCount: lines.length, lines: lines.map((l) => l.text), font: fam, direction: dir, textAlign: lines[0]?.textAlign, glyphsProbed: probe.probed.length, missing: missing.map((p) => p.cluster), exportInkBBox: exportInk?.bbox ?? null, box: m.box && { left: Math.round(m.box.leftPx), top: Math.round(m.box.topPx), width: Math.round(m.box.widthPx), fontSizePx: Math.round(m.box.fontSizePx) }, problems, warns }
    rows.push(row)
    console.log(c.id.padEnd(26), row.ok ? 'ok  ' : 'FAIL', `lines=${lines.length}`, problems.length ? problems.join(' || ').slice(0, 220) : '', warns.length ? `[warn ${warns.length}]` : '')
  }
}
fs.writeFileSync(path.join(outDir, process.env.REPORT ?? 'ml-report.json'), JSON.stringify(rows, null, 1))
console.log('total', rows.length, 'ok', rows.filter((r) => r.ok).length)
await browser.close()
