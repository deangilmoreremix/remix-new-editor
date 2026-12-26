// Usage: PORT=<vite port> CHROMIUM_PATH=... node studiocap.mjs <outDir>
// Studio captions: maxLines (shrink to N lines) and shrink-to-clear, real Chromium. For each case the production composition is drawn in the
// live Player (DOM: the Studio words) and through the production export-still path (web renderer). The export is compared with a still
// of the same frame without captions: the changed pixels must lie in the DOM word rects, and the preview lines/overlaps are counted.
import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5323}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const TXT = 'We fix heating and cooling the same day you call us'
const LONG = 'Reliable comfort for every home and every season of the year installed by certified local technicians'
const HIDE = { businessName: { visible: false }, offer: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false } }
const base = { brand: { businessName: '', headline: '', offer: '', cta: '' }, frame: 30, layerPatch: HIDE }
const ctaBrand = { businessName: 'Acme Heating', headline: 'Reliable comfort', offer: 'Save 20 percent', tagline: 'Since 1999', cta: 'Book your free estimate online today' }
const ctaLayer = { ...HIDE, headline: { visible: false }, cta: { visible: true, x: 0.5, y: 0.78, scale: 0.075 } }
const stack = { ...HIDE, cta: { visible: true, x: 0.5, y: 0.5, scale: 0.075 }, headline: { visible: true, x: 0.5, y: 0.2, scale: 0.06 }, offer: { visible: true, x: 0.5, y: 0.8, scale: 0.06 } }
const two = { ...HIDE, headline: { visible: true, x: 0.5, y: 0.68, scale: 0.06 }, cta: { visible: true, x: 0.5, y: 0.34, scale: 0.075 } }
const cases = [
  { id: '916-none', aspect: '9:16', capStudio: { text: TXT, style: { fontSize: 9 } } },
  { id: '916-ml3', aspect: '9:16', capStudio: { text: TXT, style: { fontSize: 9, maxLines: 3 } } },
  { id: '916-ml2', aspect: '9:16', capStudio: { text: TXT, style: { fontSize: 9, maxLines: 2 } } },
  { id: '916-ml1', aspect: '9:16', capStudio: { text: TXT, style: { fontSize: 9, maxLines: 1 } } },
  { id: '169-none', aspect: '16:9', capStudio: { text: LONG, style: { fontSize: 9 } } },
  { id: '169-ml2', aspect: '16:9', capStudio: { text: LONG, style: { fontSize: 9, maxLines: 2 } } },
  { id: '916-clear-before', aspect: '9:16', layout: 'special-offer', brand: ctaBrand, layerPatch: ctaLayer, capStudio: { pinned: true, text: TXT, style: { fontSize: 10, maxLines: 3, position: 'bottom' } } },
  { id: '916-clear-after', aspect: '9:16', layout: 'special-offer', brand: ctaBrand, layerPatch: ctaLayer, capStudio: { text: TXT, style: { fontSize: 10, maxLines: 3, position: 'bottom' } } },
  { id: '916-tight-before', aspect: '9:16', layout: 'special-offer', brand: ctaBrand, layerPatch: two, capStudio: { pinned: true, text: TXT, style: { fontSize: 12, maxLines: 3, position: 'middle' } } },
  { id: '916-tight-after', aspect: '9:16', layout: 'special-offer', brand: ctaBrand, layerPatch: two, capStudio: { text: TXT, style: { fontSize: 12, maxLines: 3, position: 'middle' } } },
  { id: '916-shrink-before', aspect: '9:16', layout: 'special-offer', brand: ctaBrand, layerPatch: stack, capStudio: { pinned: true, text: TXT, style: { fontSize: 12, maxLines: 4, position: 'middle' } } },
  { id: '916-shrink-after', aspect: '9:16', layout: 'special-offer', brand: ctaBrand, layerPatch: stack, capStudio: { text: TXT, style: { fontSize: 12, maxLines: 4, position: 'middle' } } },
].map((c) => ({ ...base, ...c, brand: { ...base.brand, ...(c.brand ?? {}) } }))
const out = []
const none = {}
for (const aspect of ['9:16', '16:9']) {
  const cc = { ...base, aspect, id: 'none' }
  const r = await page.evaluate((c) => window.__capture(c), cc)
  none[aspect] = `${outDir}/none-${aspect.replace(':', 'x')}.png`
  fs.writeFileSync(none[aspect], Buffer.from(r.png, 'base64'))
}
for (const c of cases) {
  await page.evaluate((cc) => window.__mount(cc), c)
  const bl = await page.evaluate((cc) => window.__blockers(cc), c)
  const m = await page.evaluate((bl) => {
    const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio)
    const fr = player.getBoundingClientRect()
    const rel = (b) => ({ left: +(b.left - fr.left).toFixed(2), top: +(b.top - fr.top).toFixed(2), right: +(b.right - fr.left).toFixed(2), bottom: +(b.bottom - fr.top).toFixed(2) })
    const layer = player.querySelector('[data-testid="captions-layer"]')
    const spans = [...layer.querySelectorAll('span')]
    const words = spans.map((s) => { const r = s.getBoundingClientRect(); return { t: s.textContent, ...rel(r), fs: parseFloat(getComputedStyle(s).fontSize) } })
    const lines = new Set(words.map((w) => Math.round((w.top + w.bottom) / 2 / 6))).size
    const blockers = bl.map((r) => ({ left: r.left * fr.width, right: r.right * fr.width, top: r.top * fr.height, bottom: r.bottom * fr.height }))
    const ov = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3
    const overlaps = words.filter((w) => blockers.some((b) => ov(w, b))).length
    const ys = words.find((w) => w.t.trim() === 'heating')
    return { yellow: ys, frameW: fr.width, frameH: fr.height, lines, overlaps, blockers: blockers.length, fontScaled: words[0]?.fs, words, union: words.length ? { left: Math.min(...words.map((w) => w.left)), top: Math.min(...words.map((w) => w.top)), right: Math.max(...words.map((w) => w.right)), bottom: Math.max(...words.map((w) => w.bottom)) } : null }
  }, bl)
  const cap = await page.evaluate((cc) => window.__capture(cc), c)
  const png = `${outDir}/${c.id}.png`
  fs.writeFileSync(png, Buffer.from(cap.png, 'base64'))
  const sc = cap.width / m.frameW
  // Changed pixels vs the same frame without captions, but only where the layers (the CTA, hidden or not) are identical: the diff is clipped to the frame.
  const py = `
import sys, json
from PIL import Image, ImageChops
a = Image.open(sys.argv[1]).convert('RGB'); b = Image.open(sys.argv[2]).convert('RGB')
import numpy as np
x = np.asarray(a).astype(int)
m = ((x.min(axis=2) > 235) | ((x[:,:,0] > 240) & (x[:,:,1] > 200) & (x[:,:,2] < 120)))
ys, xs = np.nonzero(m)
print(json.dumps({'bbox': [int(xs.min()), int(ys.min()), int(xs.max())+1, int(ys.max())+1] if len(xs) else None, 'size': a.size})); sys.exit()
print(json.dumps({'bbox': d.getbbox(), 'size': a.size}))`
  let ink = null
  let yellow = null
  if (c.layout) {
    const pyy = `
import sys, json
import numpy as np
from PIL import Image
x = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(int)
m = (abs(x[:,:,0]-255) < 12) & (abs(x[:,:,1]-225) < 14) & (abs(x[:,:,2]-77) < 30)
ys, xs = np.nonzero(m)
print(json.dumps([int(xs.min()), int(ys.min()), int(xs.max())+1, int(ys.max())+1] if len(xs) else None))`
    yellow = JSON.parse(execFileSync('python3', ['-c', pyy, png]).toString())
  }
  if (!c.layout) ink = JSON.parse(execFileSync('python3', ['-c', py, png, none[c.aspect]]).toString())
  out.push({ id: c.id, aspect: c.aspect, scale: sc, lines: m.lines, fontPx: m.fontScaled, overlaps: m.overlaps, blockers: m.blockers, unionExportPx: m.union && Object.fromEntries(Object.entries(m.union).map(([k, v]) => [k, +(v * sc).toFixed(1)])), inkBbox: ink?.bbox ?? null, yellowExport: yellow, yellowDom: m.yellow && [m.yellow.left, m.yellow.top, m.yellow.right, m.yellow.bottom].map((v) => +(v * sc).toFixed(1)) })
}
fs.writeFileSync(`${outDir}/studiocap.json`, JSON.stringify(out, null, 1))
console.log(JSON.stringify(out.map((o) => ({ id: o.id, lines: o.lines, fontPx: +(o.fontPx ?? 0).toFixed(1), overlaps: o.overlaps, blockers: o.blockers, union: o.unionExportPx, ink: o.inkBbox, yE: o.yellowExport, yD: o.yellowDom })), null, 0).replace(/\},\{/g, '},\n{'))
await browser.close()
