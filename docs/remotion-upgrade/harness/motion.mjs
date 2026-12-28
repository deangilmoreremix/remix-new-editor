// Usage: PORT=5302 CHROMIUM_PATH=/opt/pw-browsers/chromium node motion.mjs <outDir> [matrix|options|all]
// For every animation id (and the motion options) renders stills at first frame / mid-entrance / settled / exit in BOTH the live preview
// (screenshot of the production Player at native size) and the export-still path (@remotion/web-renderer), and measures where the text
// pixels are: the pixels that differ between "headline shown" and "headline hidden" at the same frame.
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
import path from 'node:path'

const [outDir, which = 'all'] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const PORT = process.env.PORT ?? 5302
const OLD = ['none', 'fade', 'slide-up', 'slide-down', 'slide-left', 'pop', 'logo-reveal', 'lower-third', 'cta-pulse']
const NEW = ['typewriter', 'blur-in', 'mask-reveal', 'wipe', 'flip', 'glitch', 'pulse', 'shake', 'float']
const END = 150
const FRAMES = { first: 0, mid: 6, 'mid-late': 14, settled: 100, exit: END - 5 }
const TEXTS = {
  latin: 'Same-day repairs you can trust',
  emoji: 'Sale today \u{1F468}‍\u{1F469}‍\u{1F467} \u{1F44D}\u{1F3FD} \u{1F1EF}\u{1F1F5}',
  arabic: 'مرحبا بالعالم السَّلَامُ',
  cjk: '東京都千代田区丸の内の安心施工',
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const page = await browser.newPage({ viewport: { width: 1960, height: 1120 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${PORT}/motion.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)

const decode = (buf) => PNG.sync.read(buf)
// Bounding box of pixels that differ between two same-size images.
function diffBox(a, b, thr = 90) {
  const w = Math.min(a.width, b.width), h = Math.min(a.height, b.height)
  let l = w, r = -1, t = h, bt = -1, n = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * a.width + x) * 4, j = (y * b.width + x) * 4
    const d = Math.abs(a.data[i] - b.data[j]) + Math.abs(a.data[i + 1] - b.data[j + 1]) + Math.abs(a.data[i + 2] - b.data[j + 2])
    if (d > thr) { n++; if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > bt) bt = y }
  }
  return n ? { l, r: r + 1, t, b: bt + 1, n } : null
}
async function shot(c) {
  const dims = await page.evaluate((cc) => window.__mount(cc), c)
  const buf = await page.screenshot({ clip: { x: 0, y: 0, width: dims.width, height: dims.height } })
  return decode(buf)
}
async function exp(c) {
  const r = await page.evaluate((cc) => window.__capture(cc), c)
  if (!r.ok) throw new Error('export still failed: ' + r.error)
  return { png: decode(Buffer.from(r.png, 'base64')), raw: Buffer.from(r.png, 'base64') }
}
async function measure(c, label) {
  const withP = await shot(c); const withoutP = await shot({ ...c, hide: true })
  const withE = await exp(c); const withoutE = await exp({ ...c, hide: true })
  const prev = diffBox(withP, withoutP), expo = diffBox(withE.png, withoutE.png)
  if (label) {
    fs.writeFileSync(path.join(outDir, `${label}-preview.png`), PNG.sync.write(withP))
    fs.writeFileSync(path.join(outDir, `${label}-export.png`), withE.raw)
  }
  return { preview: prev, export: expo }
}
const cx = (b) => (b ? (b.l + b.r) / 2 : null)
const results = []
const save = () => fs.writeFileSync(path.join(outDir, `motion-${which}-report.json`), JSON.stringify(results, null, 2))

if (which === 'matrix' || which === 'all') {
  for (const id of [...OLD, ...NEW]) {
    const row = { id, kind: 'matrix', frames: {} }
    for (const [name, frame] of Object.entries(FRAMES)) {
      const c = { layer: { animation: id, endFrame: END }, frame }
      row.frames[name] = await measure(c, name === 'first' || name === 'settled' || name === 'mid' ? `m-${id}-${name}` : null)
    }
    results.push(row)
    const s = row.frames.settled
    console.log(id.padEnd(12), 'first', JSON.stringify(row.frames.first.preview?.n ?? 0) + '/' + (row.frames.first.export?.n ?? 0), 'settled preview', JSON.stringify(s.preview && [s.preview.l, s.preview.r, s.preview.t, s.preview.b]), 'export', JSON.stringify(s.export && [s.export.l, s.export.r, s.export.t, s.export.b]))
    save()
  }
}
if (which === 'image' || which === 'all') {
  // Image layer (logo): every animation id, stills at first / entrance / settled / exit, preview vs export, picture present vs hidden.
  for (const id of [...OLD, ...NEW]) {
    const row = { id, kind: 'image', frames: {} }
    for (const [name, frame] of Object.entries(FRAMES)) {
      row.frames[name] = await measure({ kind: 'logo', layer: { animation: id, endFrame: END }, frame }, `i-${id}-${name}`)
    }
    results.push(row)
    const s = row.frames.settled
    console.log('image', id.padEnd(12), 'first', row.frames.first.preview?.n ?? 0, '/', row.frames.first.export?.n ?? 0, 'settled', JSON.stringify(s.preview && [s.preview.l, s.preview.r, s.preview.t, s.preview.b]), JSON.stringify(s.export && [s.export.l, s.export.r, s.export.t, s.export.b]))
    save()
  }
}
if (which === 'captions' || which === 'all') {
  const CF = { first: 0, entrance: 8, settled: 60, exit: 148 }
  for (const id of ['highlight', 'karaoke', 'pop', 'bounce', 'scale', 'glow', 'box']) {
    const row = { id, kind: 'caption', frames: {} }
    for (const [name, frame] of Object.entries(CF)) {
      row.frames[name] = await measure({ caption: { animation: id }, frame }, `c-${id}-${name}`)
    }
    results.push(row)
    const s = row.frames.settled
    console.log('caption', id.padEnd(10), 'first', row.frames.first.preview?.n ?? 0, '/', row.frames.first.export?.n ?? 0, 'settled', JSON.stringify(s.preview && [s.preview.l, s.preview.r, s.preview.t, s.preview.b]), JSON.stringify(s.export && [s.export.l, s.export.r, s.export.t, s.export.b]))
    save()
  }
}
if (which === 'options' || which === 'all') {
  const cases = []
  for (const [tname, text] of Object.entries(TEXTS)) {
    for (const stagger of ['none', 'char', 'word', 'line']) cases.push({ id: `stagger-${stagger}-${tname}`, text, layer: { animation: 'slide-up', motion: { stagger }, endFrame: END } })
    cases.push({ id: `typewriter-${tname}`, text, layer: { animation: 'typewriter', endFrame: END } })
  }
  cases.push({ id: 'spring-soft', text: TEXTS.latin, layer: { animation: 'slide-up', motion: { stiffness: 40, damping: 8, mass: 1.5 }, endFrame: END } })
  cases.push({ id: 'easing-bounce', text: TEXTS.latin, layer: { animation: 'slide-up', motion: { easing: 'bounce', durationFrames: 24, distance: 120 }, endFrame: END } })
  cases.push({ id: 'dir-left', text: TEXTS.latin, layer: { animation: 'fade', motion: { direction: 'left', distance: 90 }, endFrame: END } })
  cases.push({ id: 'wipe-left', text: TEXTS.latin, layer: { animation: 'wipe', motion: { direction: 'left' }, endFrame: END } })
  cases.push({ id: 'delay-30', text: TEXTS.latin, layer: { animation: 'slide-up', animationDelay: 30, endFrame: END } })
  cases.push({ id: 'rotated-fx', text: TEXTS.latin, layer: { animation: 'flip', rotation: -8, endFrame: END } })
  for (const c0 of cases) {
    const row = { id: c0.id, kind: 'option', frames: {} }
    for (const [name, frame] of Object.entries(FRAMES)) {
      row.frames[name] = await measure({ ...c0, frame }, name === 'mid' || name === 'settled' ? `o-${c0.id}-${name}` : null)
    }
    // Reference for "settled box equals the un-animated box": the same text with animation none.
    row.baseline = await measure({ text: c0.text, layer: { animation: 'none', rotation: c0.layer.rotation, endFrame: END }, frame: FRAMES.settled }, null)
    results.push(row)
    const s = row.frames.settled, bl = row.baseline
    console.log(c0.id.padEnd(26), 'settled', JSON.stringify(s.preview && [s.preview.l, s.preview.r, s.preview.t, s.preview.b]), 'baseline', JSON.stringify(bl.preview && [bl.preview.l, bl.preview.r, bl.preview.t, bl.preview.b]))
    save()
  }
}
save()
await browser.close()
