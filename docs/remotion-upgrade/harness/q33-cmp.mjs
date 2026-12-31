// slice final33: preview vs export mismatch for a masonry variant, optionally as a scaled on-screen layer, over a frame list; optional canvas on/off.
// usage: PORT= CHROMIUM_PATH= node q33-cmp.mjs <id> <aspect> <overlayScale|0> <f1,f2,...|a-b[:step]> [dom] [dump=dir]
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
const [id, aspect, ovArg, framesArg, ...flags] = process.argv.slice(2)
const overlay = +ovArg > 0 ? { scale: +ovArg } : undefined
const frames = []
for (const tok of framesArg.split(',')) { if (tok.includes('-')) { const [r, st] = tok.split(':'); const [a, b] = r.split('-').map(Number); for (let f = a; f <= b; f += +(st ?? 1)) frames.push(f) } else frames.push(+tok) }
const dump = flags.find((f) => f.startsWith('dump='))?.slice(5)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const xs = flags.find((f) => f.startsWith('xscale='))
const xscale = xs ? +xs.slice(7) : 1 // slice masonry2: the export Scale setting; the preview is then rendered at that device pixel ratio so both are compared in the export's pixels
const page = await browser.newPage({ viewport: { width: 2000, height: 1200 }, deviceScaleFactor: xscale })
page.on('console', (m) => { if (m.text().startsWith('DBG')) console.log(m.text()) }); page.on('pageerror', (e) => console.error('PAGEERR', e.message))
await page.goto(`http://localhost:${process.env.PORT}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
if (flags.includes('snaptile')) await page.evaluate(() => window.__masonryCardTile('snapped'))
if (flags.includes('nopic')) await page.evaluate(() => window.__masonryProbePic(false))
if (flags.includes('nochild')) await page.evaluate(() => window.__masonryChildProbe(false))
if (flags.includes('noprobe')) await page.evaluate(() => window.__masonryEdgeProbe(false))
if (flags.includes('dom')) await page.evaluate(() => window.__masonryCanvas(false))
for (const f of flags) { if (f.startsWith('bgtile=')) await page.evaluate((m) => window.__masonryBgTile(m), f.slice(7));  if (f === 'tsfix=off') await page.evaluate(() => window.__tsFix(false)); if (f === 'norich') await page.evaluate(() => window.__masonryRich(false)); if (f.startsWith('snap=')) await page.evaluate((m) => window.__masonryTextSnap(m), f.slice(5)); if (f.startsWith('imgstage=')) await page.evaluate((m) => window.__masonryImgStage(m === 'on'), f.slice(9)); if (f.startsWith('box=')) await page.evaluate((m) => window.__masonryLocalBox(m), f.slice(4)) }
await page.evaluate((d) => { window.__mu = []; window.__bgDbg = d }, flags.includes('bgdbg'))
const photoFlag = flags.find((f) => f === 'photo' || f.startsWith('photo=')); if (photoFlag) { const pf = photoFlag.startsWith('photo=') ? photoFlag.slice(6) : null; const du = pf ? `data:image/${pf.endsWith('.jpg') ? 'jpeg' : 'png'};base64,` + fs.readFileSync(pf).toString('base64') : 'data:image/png;base64,' + fs.readFileSync(new URL('./bgr-fixtures/parrots.png', import.meta.url)).toString('base64'); await page.evaluate((u) => { window.__photoUrl = u }, du) }
const info = await page.evaluate((c) => window.__cmpInfo(c), { id, aspect, overlay })
if (!info) { console.error('unknown design'); process.exit(2) }
await page.setViewportSize({ width: Math.max(2000, info.width + 40), height: Math.max(1200, info.height + 40) })
const out = [], texts = []; let worst = { f: -1, v: -1 }
for (const frame of frames) {
  await page.evaluate((c) => window.__cmpMount(c), { id, aspect, frame, overlay })
  // the label text's own box in the preview (the first text node of the stage with the business name): metric restricted to it
  const tb = await page.evaluate(() => { const w = document.createTreeWalker(document.getElementById('stage'), NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) if ((n.textContent ?? '').includes('Smith')) { const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect(); const st = document.getElementById('stage').getBoundingClientRect(); return { x: b.left - st.left, y: b.top - st.top, w: b.width, h: b.height } } return null })
  const pbuf = await page.screenshot({ clip: { x: 0, y: 0, width: info.width, height: info.height } })
  const p = PNG.sync.read(pbuf)
  if (xscale !== 1 && frame === frames[0]) console.log('DBG size preview', p.width, p.height)
  const r = await page.evaluate((c) => window.__cmpCapture(c), { id, aspect, frame, overlay, scale: xscale })
  if (!r.ok) { out.push(`${frame}:ERR(${r.error})`); continue }
  const e = PNG.sync.read(Buffer.from(r.png, 'base64'))
  let diff = 0
  const d = dump ? new PNG({ width: p.width, height: p.height }) : null
  for (let k = 0; k < p.data.length; k += 4) {
    const bad = Math.abs(p.data[k] - e.data[k]) + Math.abs(p.data[k + 1] - e.data[k + 1]) + Math.abs(p.data[k + 2] - e.data[k + 2]) > 40
    if (bad) diff++
    if (d) { d.data[k] = bad ? 255 : p.data[k] >> 2; d.data[k + 1] = bad ? 0 : p.data[k + 1] >> 2; d.data[k + 2] = bad ? 0 : p.data[k + 2] >> 2; d.data[k + 3] = 255 }
  }
  let tdiff = 0, tsad = 0, tarea = 0
  if (tb) { const x0 = Math.max(0, Math.floor(tb.x) - 4), y0 = Math.max(0, Math.floor(tb.y) - 4), x1 = Math.min(p.width, Math.ceil(tb.x + tb.w) + 4), y1 = Math.min(p.height, Math.ceil(tb.y + tb.h) + 4); tarea = (x1 - x0) * (y1 - y0); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const k = (y * p.width + x) * 4; const dd = Math.abs(p.data[k] - e.data[k]) + Math.abs(p.data[k + 1] - e.data[k + 1]) + Math.abs(p.data[k + 2] - e.data[k + 2]); tsad += dd; if (dd > 40) tdiff++ } }
  if (flags.includes('dotrects')) {
    // slice masonry2: mismatching pixels (sum > 40) inside each dotted-border box of the preview, per border width
    const rects = await page.evaluate(() => { const st = document.getElementById('stage').getBoundingClientRect(); return [...document.querySelectorAll('#stage *')].filter((e) => getComputedStyle(e).borderTopStyle === 'dotted').map((e) => { const r = e.getBoundingClientRect(); return { x: r.left - st.left, y: r.top - st.top, w: r.width, h: r.height, bw: getComputedStyle(e).borderTopWidth } }) })
    const per = {}
    for (const r of rects) { let n = 0; for (let y = Math.max(0, Math.floor(r.y) - 1); y < Math.min(p.height, Math.ceil(r.y + r.h) + 1); y++) for (let x = Math.max(0, Math.floor(r.x) - 1); x < Math.min(p.width, Math.ceil(r.x + r.w) + 1); x++) { const k = (y * p.width + x) * 4; if (Math.abs(p.data[k] - e.data[k]) + Math.abs(p.data[k + 1] - e.data[k + 1]) + Math.abs(p.data[k + 2] - e.data[k + 2]) > 40) n++ } per[r.bw] = (per[r.bw] ?? 0) + n }
    console.log(`DOTRECTS f${frame} boxes=${rects.length} mismatching px by border width: ${JSON.stringify(per)}`)
  }
  const v = +(100 * diff / (p.width * p.height)).toFixed(2)
  if (tb) texts.push(`${frame}:${tdiff}px/${(tsad / Math.max(1, tarea)).toFixed(2)}`)
  if (v > worst.v) worst = { f: frame, v }
  out.push(flags.includes('px') ? `${frame}:${v}(${diff}px)` : `${frame}:${v}`)
  if (dump) { fs.mkdirSync(dump, { recursive: true }); const tag = `${id}-${aspect.replace(':', 'x')}-s${ovArg}-f${frame}`; fs.writeFileSync(`${dump}/${tag}-preview.png`, pbuf); fs.writeFileSync(`${dump}/${tag}-export.png`, Buffer.from(r.png, 'base64')); fs.writeFileSync(`${dump}/${tag}-diff.png`, PNG.sync.write(d)) }
}
const fb = await page.evaluate(() => window.__mu)
console.log(`${id} ${aspect} ov=${ovArg} ${flags.join(' ')} WORST f${worst.f} ${worst.v}% fallbacks=${JSON.stringify(fb)} | ${out.join(' ')}${texts.length ? ' | TEXT(px>40/meanSAD) ' + texts.join(' ') : ''}`)
await browser.close()
