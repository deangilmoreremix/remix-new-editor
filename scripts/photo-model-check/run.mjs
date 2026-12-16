/* global URL, window */
// Real-browser check of the on-device photo classifier. Usage: see README.md in this folder.
import { chromium } from 'playwright'
import http from 'node:http'; import { readFileSync, writeFileSync, existsSync } from 'node:fs'; import path from 'node:path'
const HERE = new URL('.', import.meta.url).pathname
const P = process.env.PHOTO_DIR || path.join(HERE, 'photos'), OUT = path.join(HERE, 'out')
const labelled = [['2379004',['person']],['733872',['person']],['1055691',['person']],['3182812',['team']],['1181406',['team','office']],['1170412',['office']],['380769',['office']],['280229',['storefront']],['1109197',['product']],['1181671',['product']],['1600757',['branded_vehicle']],['synthetic_logo',['logo']],['synthetic_button',['irrelevant']]]
const mime = { '.js': 'text/javascript', '.html': 'text/html', '.jpg': 'image/jpeg' }
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0])
  let f = u === '/' ? null : u.startsWith('/photos/') ? path.join(P, u.slice(8)) : path.join(OUT, u)
  if (!f || !existsSync(f)) { if (u === '/') { r.setHeader('content-type', 'text/html'); return r.end('<script type=module src="/entry.js"></script>') } r.statusCode = 404; return r.end() }
  r.setHeader('content-type', mime[path.extname(f)] || 'application/octet-stream'); r.end(readFileSync(f))
}).listen(0)
const port = srv.address().port
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--no-sandbox'], ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } } : {}) })
const ctx = await browser.newContext({ ignoreHTTPSErrors: true }); const page = await ctx.newPage()
page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 300)))
const logs = []; page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text().slice(0, 200)) })
page.on('response',(r)=>{ if(r.status()>=400) console.log('HTTP',r.status(),r.request().method(),r.url().slice(0,140)) }); page.on('requestfailed',(r)=>console.log('REQFAIL',r.failure()?.errorText,r.url().slice(0,140)))
await page.goto(`http://127.0.0.1:${port}/`)
const assets = labelled.map(([id]) => ({ id, category: 'irrelevant', previewUrl: `http://127.0.0.1:${port}/photos/${id}.jpg`, confidence: 0.5 }))
const t0 = Date.now()
await page.evaluate((a) => (window).runClassifier(a), assets).catch((e) => console.log('RUNERR', e.message.slice(0, 400)))
const done = await page.evaluate(() => (window).__done)
await browser.close(); srv.close()
if (!done) { console.log('no result', logs.slice(0, 5)); process.exit(1) }
let hit = 0
const rows = labelled.map(([id, want]) => { const g = done.res.guesses.find((x) => x.assetId === id); const ok = !!g && want.includes(g.category); if (ok) hit++; return { id, expected: want.join('|'), got: g?.category ?? 'unreadable', score: g ? +g.score.toFixed(3) : null, ok } })
const out = { model: done.model, runIn: 'Real headless Chromium (WASM, q8), the app\'s own LocalImageClassifier + transformersImageLoader, unmodified', promptCount: done.prompts, seconds: +((Date.now() - t0) / 1000).toFixed(1), classifySeconds: +(done.ms / 1000).toFixed(1), correct: hit, total: labelled.length, unreadable: done.res.unreadable, rows, suggestionsAgainstAllIrrelevantBaseline: done.suggestions.length, progressSample: done.progress.slice(0, 2).concat(done.progress.slice(-2)), consoleErrors: logs.slice(0, 3), note: 'Expected kinds were judged by eye from the photos; two images (logo, button) are synthetic. Pexels photos fetched at 360px.' }
writeFileSync(path.join(HERE, '../../docs/personalization/evidence/photo-model-real-run.json'), JSON.stringify(out, null, 2)); console.log(JSON.stringify(out, null, 2))
