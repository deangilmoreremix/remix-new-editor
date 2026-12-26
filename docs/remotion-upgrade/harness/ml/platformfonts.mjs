// Usage: PORT=5311 CHROMIUM_PATH=... node ml/platformfonts.mjs <out.json>
// Which real font file/face Chromium used to draw each language's headline (CDP CSS.getPlatformFontsForNode), plus a negative control
// (a script no installed font covers must be flagged as .notdef by the canvas glyph probe).
import { chromium } from 'playwright'
import fs from 'node:fs'
import { LANGS } from './strings.mjs'
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const p = await b.newPage({ viewport: { width: 1000, height: 1800 } })
await p.goto(`http://localhost:${process.env.PORT ?? 5311}/ml.html`, { waitUntil: 'networkidle' }); await p.waitForFunction(() => window.__ready)
const cdp = await p.context().newCDPSession(p)
await cdp.send('DOM.enable'); await cdp.send('CSS.enable')
const out = {}
for (const L of LANGS) {
  await p.evaluate((c) => window.__mount(c), { id: 'f', aspect: '16:9', kind: 'headline', text: L.headline })
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 })
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-testid="text-line"]' })
  const fonts = new Map()
  for (const nodeId of nodeIds) { const r = await cdp.send('CSS.getPlatformFontsForNode', { nodeId }); for (const f of r.fonts) fonts.set(f.familyName + (f.postScriptName ? ` (${f.postScriptName})` : ''), (fonts.get(f.familyName) ?? 0) + f.glyphCount) }
  out[L.id] = [...fonts.keys()]
  console.log(L.id.padEnd(9), [...fonts.keys()].join(' | '))
}
const fam = '"Personalization Sans", Inter, ui-sans-serif, system-ui, sans-serif'
out.__control = await p.evaluate((f) => window.__glyphProbe(f, '800', ['\u{17000}', '\u{13000}']).probed.map((x) => ({ cps: x.cps, flaggedTofu: x.tofu })), fam)
console.log('negative control (Tangut, Egyptian hieroglyph; no installed font): ', JSON.stringify(out.__control))
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1))
await b.close()
