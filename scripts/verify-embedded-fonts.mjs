// Real-browser check of the embedded fonts: loads every font from its embedded data with all network blocked, and confirms each one draws
// differently from the fallback. Usage: node scripts/verify-embedded-fonts.mjs (needs Playwright + Chromium). Exits 1 on any failure.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const DATA = path.join(process.cwd(), 'src/shared/captionStudio/fonts/data')
const REG = fs.readFileSync(path.join(process.cwd(), 'src/shared/captionStudio/fonts/captionFonts.js'), 'utf8')
const names = [...REG.matchAll(/name: '([^']+)', load: \(\) => import\('\.\/data\/([^']+)\.js'\)/g)].map((m) => ({ name: m[1], slug: m[2] }))
const fonts = names.map(({ name, slug }) => {
  const src = fs.readFileSync(path.join(DATA, slug + '.js'), 'utf8')
  const faces = [...src.matchAll(/\{ weight: '([^']+)', style: '([^']+)', data: '([^']+)' \}/g)].map((m) => ({ weight: m[1], style: m[2], data: m[3] }))
  return { name, faces }
})
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 900, height: 120 + fonts.length * 0 } })
let requests = 0
await page.route('**/*', (r) => { if (!r.request().url().startsWith('data:') && !r.request().url().startsWith('about:')) { requests++; return r.abort() } return r.continue() })
await page.setContent('<html><body style="margin:0"><canvas id=c width=900 height=80></canvas></body></html>')
const res = await page.evaluate(async (fonts) => {
  const out = []
  const sample = 'Handgloves & Quartz 0123456789'
  const ctx = document.getElementById('c').getContext('2d')
  const widthOf = (family, weight) => { ctx.font = `${weight} 40px ${family}`; return Math.round(ctx.measureText(sample).width * 100) / 100 }
  const base = widthOf('monospace', 500)
  for (const f of fonts) {
    const css = f.faces.map((x) => `@font-face{font-family:"Capite ${f.name}";font-style:${x.style};font-weight:${x.weight};font-display:block;src:url(data:font/woff2;base64,${x.data}) format("woff2")}`).join('')
    const el = document.createElement('style'); el.textContent = css; document.head.appendChild(el)
    let loaded = true
    try { await document.fonts.load(`500 40px "Capite ${f.name}"`, sample); await document.fonts.load(`700 40px "Capite ${f.name}"`, sample) } catch { loaded = false }
    const fam = `"Capite ${f.name}"`
    const w5 = widthOf(`${fam}, monospace`, 500), w7 = widthOf(`${fam}, monospace`, 700)
    out.push({ name: f.name, loaded: loaded && document.fonts.check(`500 40px ${fam}`, sample), w500: w5, w700: w7, differsFromFallback: w5 !== base })
  }
  return out
}, fonts)
await browser.close()
const bad = res.filter((r) => !r.loaded || !r.differsFromFallback)
console.log(JSON.stringify({ fonts: res.length, loadedAndDistinct: res.length - bad.length, networkRequestsAttempted: requests, failures: bad.map((b) => b.name) }))
process.exitCode = bad.length ? 1 : 0
