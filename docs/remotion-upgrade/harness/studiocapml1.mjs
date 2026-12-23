// Usage: PORT=<vite port> CHROMIUM_PATH=... node studiocapml1.mjs <outDir>
// Studio captions with maxLines 1 on a page that cannot fit one line at the 3% floor: shown piece by piece. For frames across the page: the
// DOM line count, the font size, the words shown (preview) and the export ink box (export), 9:16 and 16:9.
import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const [outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${process.env.PORT ?? 5333}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const TXT = 'We fix heating and cooling the same day you call us'
const HIDE = { businessName: { visible: false }, offer: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false }, headline: { visible: false }, cta: { visible: false } }
const out = []
for (const aspect of ['9:16', '16:9']) for (const maxLines of [undefined, 1]) {
  const shown = new Set(); const rows = []
  for (const sec of [0.2, 0.6, 1.0, 1.4, 1.8, 2.2, 2.6, 3.0, 3.4, 3.8, 4.2]) {
    const c = { id: `${aspect}-ml${maxLines ?? 'none'}-${sec}`, aspect, frame: Math.round(sec * 30), brand: { businessName: '', headline: '', offer: '', cta: '' }, layerPatch: HIDE, capStudio: { text: TXT, style: { fontSize: 9, ...(maxLines ? { maxLines } : {}) } } }
await page.evaluate((cc) => window.__mount(cc), c)
    await page.waitForSelector('[data-testid="captions-layer"] span', { timeout: 8000 }).catch(() => { console.log('NO CAPTION at', c.id); }); await page.waitForTimeout(700)
    const m = await page.evaluate(() => {
      const player = [...document.querySelectorAll('#root div')].find((d) => d.getBoundingClientRect().width >= 900 && d.style.aspectRatio)
      const fr = player.getBoundingClientRect()
      const spans = [...(player.querySelector('[data-testid="captions-layer"]')?.querySelectorAll('span') ?? [])]
      const words = spans.map((s) => { const r = s.getBoundingClientRect(); return { t: s.textContent, left: r.left - fr.left, right: r.right - fr.left, top: r.top - fr.top, bottom: r.bottom - fr.top, fs: parseFloat(getComputedStyle(s).fontSize) } })
      return { frameW: fr.width, words, lines: new Set(words.map((w) => Math.round((w.top + w.bottom) / 2 / 6))).size }
    })
    const cap = await page.evaluate((cc) => window.__capture(cc), c)
    const png = `${outDir}/${c.id.replace(':', 'x')}.png`
    fs.writeFileSync(png, Buffer.from(cap.png, 'base64'))
    const sc = cap.width / m.frameW
    const ink = JSON.parse(execFileSync('python3', ['-I', '-c', `
import sys, json, numpy as np
from PIL import Image
x = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(int)
m = (x.min(axis=2) > 235) | ((x[:,:,0] > 240) & (x[:,:,1] > 200) & (x[:,:,2] < 120))
ys, xs = np.nonzero(m); print(json.dumps([int(xs.min()), int(ys.min()), int(xs.max())+1, int(ys.max())+1] if len(xs) else None))`, png]).toString())
    m.words.forEach((w) => shown.add(w.t.trim()))
    const union = m.words.length ? [Math.min(...m.words.map((w) => w.left)) * sc, Math.min(...m.words.map((w) => w.top)) * sc, Math.max(...m.words.map((w) => w.right)) * sc, Math.max(...m.words.map((w) => w.bottom)) * sc] : null
    rows.push({ sec, lines: m.lines, fontPx: +m.words[0]?.fs.toFixed(1), text: m.words.map((w) => w.t.trim()).join(' '), domUnion: union?.map((v) => +v.toFixed(1)), exportInk: ink, frameW: cap.width })
    fs.unlinkSync(png)
  }
  out.push({ aspect, maxLines: maxLines ?? 'none', allWordsSeen: TXT.split(' ').every((w) => shown.has(w)), rows })
}
fs.writeFileSync(`${outDir}/studiocapml1.json`, JSON.stringify(out, null, 1))
for (const o of out) { console.log(o.aspect, 'maxLines', o.maxLines, 'allWordsSeen', o.allWordsSeen); o.rows.forEach((r) => console.log('  ', r.sec + 's', 'lines', r.lines, 'font', r.fontPx, JSON.stringify(r.text), 'inkInsideFrame', r.exportInk && r.exportInk[0] >= 0 && r.exportInk[2] <= r.frameW)) }
await browser.close()
