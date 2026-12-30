// Usage: PORT=5421 CHROMIUM_PATH=... DSF=2 node dsfcheck.mjs <baseDir> <outDir> id,id,...
// Re-takes the PREVIEW side of libverify.mjs at a different device scale factor (DSF=2: the 960x540 stage is rasterised at 1920x1080, so the Remotion Player's
// `transform: scale(.5)` no longer snaps baselines / blurs backdrops at half size) for ids whose export frames are already in <baseDir> (libverify.mjs output:
// _base<i>.png and <safe>-export-<t>.png). Writes <safe>-previewdsf-<t>.png (1920x1080) for compare-dsf.py.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [baseDir, outDir, idsArg] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const PORT = process.env.PORT ?? 5343, DSF = Number(process.env.DSF ?? 2)
const TS = (process.env.TS ?? '0.8,1.6,2.4').split(',').map(Number)
const b64 = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const FULL = process.env.FULL === '1' // FULL=1: the stage itself is 1920x1080 css px (Player scale 1.0), not a 960 stage at DSF 2
const page = await browser.newPage({ viewport: FULL ? { width: 1920, height: 1080 } : { width: 960, height: 540 }, deviceScaleFactor: FULL ? 1 : DSF })
await page.goto(`http://localhost:${PORT}/libprev.html`, { waitUntil: 'networkidle', timeout: 180000 }); await page.waitForFunction(() => window.__ready === true)
if (FULL) await page.addStyleTag({ content: '#stage{width:1920px!important;height:1080px!important}' })
const settle = async () => { let prev = null, same = 0; const t0 = Date.now(); while (Date.now() - t0 < 25000) { const s = await page.locator('#stage').screenshot(); if (prev && Buffer.compare(prev, s) === 0) { if (++same >= 2) return } else same = 0; prev = s; await page.waitForTimeout(600) } }
for (const id of idsArg.split(',')) {
  const safe = id.replace(/\W/g, '_')
  const anim = { id: `la-${safe}`, blockId: id, placement: 'overlay', title: id, startFrame: 0, durationInFrames: 90, props: process.env.ANIM_PROPS ? JSON.parse(process.env.ANIM_PROPS) : {} }
  await page.evaluate((u) => window.__setBg(u), b64(`${baseDir}/_base0.png`))
  await page.evaluate(([a, f]) => window.__show(a, f), [[anim], 0]); await page.waitForTimeout(3500); await settle()
  for (let i = -1; i < TS.length; i++) {
    const wi = i < 0 ? TS.length - 1 : i
    await page.evaluate((u) => window.__setBg(u), b64(`${baseDir}/_base${wi}.png`))
    await page.evaluate(([a, f]) => window.__show(a, f), [[anim], Math.round(TS[wi] * 30)]); await page.waitForTimeout(900); await settle()
    if (i >= 0) await page.locator('#stage').screenshot({ path: `${outDir}/${safe}-previewdsf-${TS[i]}.png` })
  }
  console.log('done', id)
}
await browser.close(); process.exit(0)
