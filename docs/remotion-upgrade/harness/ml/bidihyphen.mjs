// Usage: PORT=<vite --config vite.layers.config.mjs port> CHROMIUM_PATH=... node ml/bidihyphen.mjs <outDir>
// U+2011 inside an RTL sentence (phone numbers, Wi-Fi): reading order in the preview DOM and in the exported PNG.
// For each string the production composition is drawn (cta, headline), the DOM x of the two digit groups is read, and the exported PNG of the
// U+2011 input is compared with the exported PNG of the same text typed with an ASCII hyphen: they must be byte-identical after the fix.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const outDir = process.argv[2]
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const page = await browser.newPage({ viewport: { width: 1000, height: 1800 }, deviceScaleFactor: 1 })
await page.goto(`http://localhost:${process.env.PORT ?? 5311}/ml.html`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const NB = '‑'
const SAMPLES = [
  { id: 'ar-cta', kind: 'cta', text: `اتصل 555${NB}0100 الآن`, groups: ['555', '0100'] },
  { id: 'he-cta', kind: 'cta', text: `התקשרו 555${NB}0100 עכשיו`, groups: ['555', '0100'] },
  { id: 'ar-cta-spaced', kind: 'cta', text: `اتصل +971 4 555${NB}0100 الآن`, groups: ['971', '4', '555', '0100'] },
  { id: 'ar-headline', kind: 'headline', text: `مفتوح مع Wi${NB}Fi مجاني — اتصل 555${NB}0100`, groups: ['555', '0100'] },
  { id: 'ar-headline-paren', kind: 'headline', text: `اتصل بنا (555) 010${NB}0100 للحجز`, groups: ['555', '010', '0100'] },
  { id: 'en-cta', kind: 'cta', text: `Call 555${NB}0100 now`, groups: ['555', '0100'] },
]
const out = []
for (const s of SAMPLES) {
  for (const aspect of ['16:9', '9:16']) {
    const run = async (text, tag) => {
      const c = { id: `${s.id}-${tag}`, aspect, kind: s.kind, text }
      await page.evaluate((cc) => window.__mount(cc), c)
      // x centre of each digit group, searched in text nodes in order (a group wrapped to another line is compared only when on the same line).
      const pos = await page.evaluate((groups) => {
        const res = []; const w = document.createTreeWalker(document.querySelector('#root'), NodeFilter.SHOW_TEXT)
        const nodes = []; for (let n = w.nextNode(); n; n = w.nextNode()) nodes.push(n)
        for (const g of groups) { let found = null; for (const n of nodes) { const i = n.textContent.indexOf(g); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + g.length); const q = r.getBoundingClientRect(); found = { x: q.left + q.width / 2, y: q.top + q.height / 2, text: n.textContent }; break } } res.push(found) }
        return res
      }, s.groups)
      const cap = await page.evaluate((cc) => window.__capture(cc), c)
      const buf = Buffer.from(cap.png, 'base64'); fs.writeFileSync(path.join(outDir, `${s.id}-${aspect.replace(':', 'x')}-${tag}.png`), buf)
      return { pos, buf }
    }
    const nb = await run(s.text, 'u2011'), asc = await run(s.text.replaceAll(NB, '-'), 'ascii')
    const inOrder = (pos) => pos.every((p, i) => !p || i === 0 || !pos[i - 1] || Math.abs(pos[i - 1].y - p.y) > 8 || pos[i - 1].x < p.x)
    const row = { id: s.id, aspect, groupsLeftToRight: inOrder(nb.pos), asciiInputGroupsLeftToRight: inOrder(asc.pos), x: nb.pos.map((p) => p && Math.round(p.x)), exportIdenticalToAsciiInput: nb.buf.equals(asc.buf), exportBytes: nb.buf.length }
    out.push(row); console.log(JSON.stringify(row))
  }
}
fs.writeFileSync(path.join(outDir, 'bidi-report.json'), JSON.stringify(out, null, 1))
await browser.close()
