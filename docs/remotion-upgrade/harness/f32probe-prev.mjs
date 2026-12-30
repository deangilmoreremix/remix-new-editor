// Slice final32 probe (preview side): shows <target> in the persistent preview page (libprev.html) at T, then the preludes, then <target> again; prints changed px between
// the two target screenshots and the iframe's document.fonts list / timeline state. PORT=.. CHROMIUM_PATH=.. node f32probe-prev.mjs <outDir> <target> <preludes> [t]
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import fs from 'node:fs'
const [outDir, target, preludeArg, tArg] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })
const PORT = process.env.PORT ?? 5343, T = Number(tArg ?? 2.4)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const pg = await browser.newPage({ viewport: { width: 960, height: 540 } })
if (process.env.LOG_RECTS) await pg.addInitScript(() => { const o = Element.prototype.getBoundingClientRect; window.__rl = []; Element.prototype.getBoundingClientRect = function () { const r = o.call(this); if (this.id === 'surface' || (this.classList && this.classList.contains('line'))) { let anc = 0; for (let n = this.parentElement; n; n = n.parentElement) { const t = getComputedStyle(n).transform; if (t && t !== 'none') anc++ } if (window.__rl.length < 400) window.__rl.push([this.id || 'line', Math.round(r.width), Math.round(this.offsetWidth), anc, Math.round(performance.now())]) } return r } })
await pg.goto(`http://localhost:${PORT}/libprev.html`, { waitUntil: 'networkidle', timeout: 180000 }); await pg.waitForFunction(() => window.__ready === true)
const anim = (id) => ({ id: `la-${id.replace(/\W/g, '_')}`, blockId: id, placement: 'overlay', title: id, startFrame: 0, durationInFrames: 90, props: {} })
const settle = async () => { let prev = null, same = 0; const t0 = Date.now(); while (Date.now() - t0 < 25000) { const b = await pg.locator('#stage').screenshot(); if (prev && Buffer.compare(prev, b) === 0) { if (++same >= 2) return } else same = 0; prev = b; await pg.waitForTimeout(600) } }
const run = async (id, tag) => {
  await pg.evaluate(([a, f]) => window.__show(a, f), [[], 0]); await pg.waitForTimeout(700)
  await pg.evaluate(([a, f]) => window.__show(a, f), [[anim(id)], 0]); await pg.waitForTimeout(3500); await settle()
  for (const t of [T, 0.8, 1.6, T]) { await pg.evaluate(([a, f]) => window.__show(a, f), [[anim(id)], Math.round(t * 30)]); await pg.waitForTimeout(900); await settle() }
  if (!process.env.LOG_RECTS) console.log(tag, 'info', JSON.stringify(await info())); const f = `${outDir}/${tag}.png`; await pg.locator('#stage').screenshot({ path: f }); return PNG.sync.read(fs.readFileSync(f))
}
const fonts = async () => { const out = []; for (const fr of pg.frames()) { try { out.push(...await fr.evaluate(() => [...document.fonts].map((f) => `${f.family} ${f.weight} ${f.status}`))) } catch {} } return [...new Set(out)] }
const info = async () => { const out = []; for (const fr of pg.frames()) { try { const r = await fr.evaluate(() => { const l = document.querySelectorAll('.line'); if (!l.length) return null; const s = document.getElementById('surface').getBoundingClientRect(); const l0 = l[0].getBoundingClientRect(); const tl = window.__timelines && window.__timelines['code-scroll']; return { fonts: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + f.weight), ff: getComputedStyle(document.getElementById('root')).fontFamily, surf: [s.top, s.height, s.width], line0: [l0.top, l0.height, l0.width], lines: l.length, t: tl ? tl.time() : null, dur: tl ? tl.duration() : null, scale: getComputedStyle(document.getElementById('editor')).transform } }); if (r) out.push(r) } catch {} } return out }
const rl = async () => { for (const fr of pg.frames()) { try { const r = await fr.evaluate(() => window.__rl); if (r && r.length) console.log('rects', JSON.stringify(r.filter((_, i) => i % 1 === 0))) } catch {} } }
const diff = (a, b) => { let n = 0; for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 40) n++; return n }
const trace = async (tag) => { if (process.env.LOG_RECTS) return; const o = []; for (let i = 0; i < 8; i++) { const r = await info(); o.push(r[0] ? Math.round(r[0].line0[0] * 10) / 10 : null); await pg.waitForTimeout(1500) } console.log(tag, 'line0.top over 12 s', JSON.stringify(o)) }
const first = await run(target, 'first'); await trace('first'); console.log('fonts', JSON.stringify(await fonts()))
let k = 0; for (const p of (preludeArg ?? '').split(',').filter(Boolean)) { await run(p, `pre${k++}`); console.log('after', p, JSON.stringify(await fonts())) }
const again = await run(target, 'again'); await trace('again'); await rl(); console.log(`${target}: preview changed px first vs after preludes = ${diff(first, again)}`)
await browser.close(); process.exit(0)
