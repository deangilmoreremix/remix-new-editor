// Usage: PORT=5341 NODE_PATH=<scratch>/node_modules [xvfb-run -a] node browsers/run-browser.mjs <firefox|webkit|chromium> <outDir>
// Loads the real harness pages (production composition + web renderer + export path) in the chosen engine over WebDriver and records, per
// feature, what worked. Every step is independent: a failure is written to report.json with its error text and the run goes on.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { openBrowser, evalAsync } from './driver.mjs'
const [kind, outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const base = `http://127.0.0.1:${process.env.PORT ?? 5341}`
const report = { browser: kind, steps: {} }
const only = process.env.STEPS ? process.env.STEPS.split(',') : null
const B = await openBrowser(kind)
const d = B.driver
await d.manage().setTimeouts({ script: 600000, pageLoad: 180000 })
report.version = (await d.getCapabilities()).get('browserVersion') ?? null
const step = async (name, fn) => {
  if (only && !only.includes(name)) return
  const t0 = Date.now()
  try { const v = await fn(); report.steps[name] = { ok: true, ms: Date.now() - t0, ...(v && typeof v === 'object' ? v : { value: v }) } }
  catch (e) { report.steps[name] = { ok: false, ms: Date.now() - t0, error: String(e.message ?? e).slice(0, 600) } }
  console.log(name, JSON.stringify(report.steps[name]).slice(0, 400))
}
const waitReady = async (flag) => { for (let i = 0; i < 240; i++) { if (await d.executeScript(`return window.${flag} === true`)) return; await new Promise((r) => setTimeout(r, 500)) } throw new Error('page never became ready: ' + flag) }
const save = (f, b64) => fs.writeFileSync(`${outDir}/${f}`, Buffer.from(b64, 'base64'))
const ffp = (f) => { try { return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', f]).toString()) } catch (e) { return { error: String(e.message).slice(0, 200) } } }
const ffdecode = (f) => { try { execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'null', '-']); return 'full decode ok' } catch (e) { return 'decode error: ' + String(e.stderr ?? e.message).slice(0, 300) } }

await step('probe', async () => {
  await d.get(`${base}/browsers.html`); await waitReady('__probeReady'); await waitReady('__ready')
  const p = await evalAsync(d, 'return await window.__probe()')
  fs.writeFileSync(`${outDir}/probe.json`, JSON.stringify(p, null, 1))
  report.ua = p.ua
  return { ua: p.ua }
})

await step('layoutcmp', async () => {
  await d.get(`${base}/layoutcmp.html`); await waitReady('__ready')
  const c = await d.executeScript('return window.__cmp')
  fs.writeFileSync(`${outDir}/layoutcmp.json`, JSON.stringify({ browser: kind, cases: c }, null, 1))
  return { cases: c.length }
})

const spec = { id: 'x', frame: 45, layout: 'product-showcase', brand: { businessName: 'Smith & Sons Plumbing', headline: 'Same-day repairs you can trust', offer: '20% off this week', cta: 'Book online today' } }
await step('player-preview', async () => {
  await d.get(`${base}/browsers.html`); await waitReady('__ready')
  await evalAsync(d, 'await window.__fxMount(args[0])', spec)
  const el = await d.findElement({ css: '#stage' })
  const png = await el.takeScreenshot()
  save('player-preview.png', png)
  const info = await d.executeScript('const s=document.getElementById("stage"); return { w: s.getBoundingClientRect().width, h: s.getBoundingClientRect().height, text: s.innerText.slice(0,200), imgs: s.querySelectorAll("img,svg,canvas,video").length }')
  return info
})
await step('still-png', async () => {
  const r = await evalAsync(d, 'return await window.__fxCapture(args[0])', spec)
  if (!r.ok) throw new Error(r.error)
  save('still.png', r.png)
  return { width: r.width, height: r.height, bytes: Buffer.from(r.png, 'base64').length }
})
await step('lottie-still', async () => {
  const ANIM = { v: '5.7.0', fr: 30, ip: 0, op: 60, w: 200, h: 200, nm: 'spin', layers: [{ ty: 4, ind: 1, nm: 'sq', ip: 0, op: 60, st: 0, sr: 1, ks: { o: { a: 0, k: 100 }, r: { a: 1, k: [{ t: 0, s: [0], e: [360], i: { x: [0.5], y: [1] }, o: { x: [0.5], y: [0] } }, { t: 60, s: [360] }] }, p: { a: 0, k: [100, 100, 0] }, a: { a: 0, k: [0, 0, 0] }, s: { a: 0, k: [100, 100, 100] } }, shapes: [{ ty: 'gr', it: [{ ty: 'rc', d: 1, s: { a: 0, k: [100, 100] }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 0 } }, { ty: 'fl', c: { a: 0, k: [1, 0.3, 0.2, 1] }, o: { a: 0, k: 100 } }, { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } }] }] }] }
  const noText = { productImage: { visible: false }, headline: { visible: false }, businessName: { visible: false }, cta: { visible: false }, tagline: { visible: false }, offer: { visible: false }, logo: { visible: false } }
  const ls = { id: 'lot', frame: 20, layerPatch: noText, settings: { lotties: [{ id: 'l1', name: 'spin', data: ANIM, visible: true, x: 0.5, y: 0.5, width: 0.5, rotation: 0, opacity: 1, speed: 1, loop: true, startFrame: 0, animation: 'none' }] } }
  await evalAsync(d, 'await window.__fxMount(args[0])', ls)
  save('lottie-preview.png', await (await d.findElement({ css: '#stage' })).takeScreenshot())
  const r = await evalAsync(d, 'return await window.__fxCapture(args[0])', ls)
  if (!r.ok) throw new Error('export-path still failed: ' + r.error)
  save('lottie-export.png', r.png)
  return { exportBytes: Buffer.from(r.png, 'base64').length }
})
await step('export-video', async () => {
  const r = await evalAsync(d, 'return await window.__fxExportVideo(args[0])', { ...spec, frame: undefined })
  if (!r.ok) return { ok: false, exportOk: false, reason: r.reason, error: r.error, exportMs: r.ms }
  const f = `${outDir}/export.${r.ext}`
  fs.writeFileSync(f, Buffer.from(r.b64, 'base64'))
  const pr = ffp(f)
  return { exportOk: true, ext: r.ext, bytes: fs.statSync(f).size, exportMs: r.ms, frames: r.frames, fps: r.fps, size: `${r.w}x${r.h}`, streams: (pr.streams ?? []).map((s) => `${s.codec_type}:${s.codec_name}${s.width ? ' ' + s.width + 'x' + s.height : ''}`), duration: pr.format?.duration, decode: ffdecode(f) }
})
fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 1))
await B.close()
