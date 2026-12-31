// Usage: PORT=5183 CHROMIUM_PATH=... node leak.mjs <outDir> - (c) 5 exports in ONE page (non-transparent and transparent), cancel then retry, with Worker / blob-URL accounting.
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const outDir = process.argv[2]
fs.mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const brand = { businessName: 'Smith & Sons Plumbing', headline: 'Same-day repairs you can trust', offer: '20% off this week', cta: 'Book online today' }
const c = { id: 'leak', aspect: '16:9', brand, videoUrl: '/fixtures/ml-ramp.mp4', patch: { durationInFrames: 60 } }
const ok = (f) => { try { const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,codec_type:format=format_name', '-of', 'json', f]).toString()); execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'null', '-']); return j.streams.map((s) => s.codec_name).join('+') } catch (e) { return 'DECODE-FAIL ' + String(e.message).slice(0, 100) } }
async function session(label, runs) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 1800 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    const W = window.Worker; const live = new Set(); window.__w = { created: 0, terminated: 0, live }
    window.Worker = class extends W { constructor(...a) { super(...a); window.__w.created++; live.add(this); const t = this.terminate.bind(this); this.terminate = () => { if (live.delete(this)) window.__w.terminated++; t() } } }
    const cu = URL.createObjectURL.bind(URL), ru = URL.revokeObjectURL.bind(URL); const urls = new Set(); window.__u = { urls, made: 0, revoked: 0 }
    URL.createObjectURL = (b) => { const u = cu(b); urls.add(u); window.__u.made++; return u }
    URL.revokeObjectURL = (u) => { if (urls.delete(u)) window.__u.revoked++; ru(u) }
  })
  await page.goto(`http://localhost:${process.env.PORT ?? 5183}/`, { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__ready === true)
  const rows = []
  let i = 0
  for (const [name, opts, cancel] of runs) {
    i++
    const r = await page.evaluate(([cc, o, cn]) => window.__exportRaw(cc, o, cn), [c, opts, cancel])
    const acct = await page.evaluate(() => ({ workersCreated: window.__w.created, workersLive: window.__w.live.size, blobUrlsMade: window.__u.made, blobUrlsOutstanding: window.__u.urls.size, heapMB: Math.round(window.__heap() / 1e6) }))
    const row = { label, n: i, name, ok: r.ok, ms: r.ms, bytes: r.bytes, reason: r.reason, error: r.error && String(r.error).slice(0, 160), active: r.active, ...acct }
    if (r.ok) { const f = `${outDir}/${label}-${i}-${name}.${r.ext}`; fs.writeFileSync(f, Buffer.from(r.b64, 'base64')); row.streams = ok(f); fs.rmSync(f) }
    rows.push(row); console.log(JSON.stringify(row))
  }
  rows.push({ pageErrors: errors })
  await page.close()
  return rows
}
const all = []
const mp4 = { container: 'mp4', videoCodec: 'h264', videoBitrate: 1_500_000, scale: 0.5 }
all.push(...await session('opaque', [['mp4-1', mp4], ['webm-vp9', { container: 'webm', videoCodec: 'vp9', videoBitrate: 1_500_000, scale: 0.5 }], ['mkv-av1', { container: 'mkv', videoCodec: 'av1', scale: 0.5 }], ['mov-h264', { container: 'mov', videoCodec: 'h264', scale: 0.5 }], ['webm-vp8', { container: 'webm', videoCodec: 'vp8', scale: 0.5 }], ['mp4-6', mp4]]))
all.push(...await session('transparent', [['webm-vp9', { container: 'webm', videoCodec: 'vp9', transparent: true, scale: 0.5 }], ['mkv-vp9', { container: 'mkv', videoCodec: 'vp9', transparent: true, scale: 0.5 }], ['webm-vp8', { container: 'webm', videoCodec: 'vp8', transparent: true, scale: 0.5 }], ['webm-vp9-4', { container: 'webm', videoCodec: 'vp9', transparent: true, scale: 0.5 }], ['mkv-vp8', { container: 'mkv', videoCodec: 'vp8', transparent: true, scale: 0.5 }], ['webm-vp9-6', { container: 'webm', videoCodec: 'vp9', transparent: true, scale: 0.5 }]]))
all.push(...await session('cancel-retry', [['cancel-abort-av1-mkv', { container: 'mkv', videoCodec: 'av1', scale: 0.5 }, { atProgress: 0.3 }], ['retry-av1-mkv', { container: 'mkv', videoCodec: 'av1', scale: 0.5 }], ['cancel-fn-h264-mov', { container: 'mov', videoCodec: 'h264', scale: 0.5 }, { atProgress: 0.3, viaCancelFn: true }], ['retry-h264-mov', { container: 'mov', videoCodec: 'h264', scale: 0.5 }], ['cancel-vp9-webm-transparent', { container: 'webm', videoCodec: 'vp9', transparent: true, scale: 0.5 }, { atProgress: 0.3 }], ['retry-vp9-webm-transparent', { container: 'webm', videoCodec: 'vp9', transparent: true, scale: 0.5 }], ['retry2-vp8-webm', { container: 'webm', videoCodec: 'vp8', scale: 0.5 }]]))
fs.writeFileSync(`${outDir}/leak-results.json`, JSON.stringify(all, null, 1))
await browser.close()
