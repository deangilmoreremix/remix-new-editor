// Round 9 export matrix. Usage: PORT=5404 CHROMIUM_PATH=... node mp4matrix.mjs <stage> <outDir> <mediaDir>
// stage: fps | aspect | source | cancel | formats. Every file is a REAL production export (exportPersonalizedVideo -> renderMediaOnWeb / gifExport) from real Chromium.
// Needs <mediaDir>/src.mp4 (click+flash source), music.m4a, vo.m4a (see EXPORT_VERIFICATION.md, Round 9, for the ffmpeg lavfi commands).
import { chromium } from 'playwright'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const [stage, out, media] = process.argv.slice(2)
const PORT = process.env.PORT ?? 5404
fs.mkdirSync(out, { recursive: true })
const brand = { businessName: 'Acme Plumbing', headline: 'Fast, friendly repairs', offer: '20% off this week', cta: 'Call 555-0100', phone: '555-0100', website: 'acme-plumbing.example' }
const tone = 'data:audio/wav;base64,' + fs.readFileSync(`${media}/tone5.wav`).toString('base64')
const sh = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28 })
const probe = (f) => JSON.parse(sh('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', f]))
const decodeOk = (f) => { try { execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'null', '-'], { encoding: 'utf8' }); return true } catch (e) { return String(e.stderr).slice(0, 200) } }
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--js-flags=--expose-gc', '--enable-precise-memory-info'] })
const ctx = await browser.newContext({ viewport: { width: 1000, height: 1200 }, deviceScaleFactor: 1 })
for (const n of ['src.mp4', 'music.m4a', 'vo.m4a']) await ctx.route(`**/${n}`, (r) => r.fulfill({ path: `${media}/${n}`, headers: { 'access-control-allow-origin': '*', 'accept-ranges': 'bytes' } }))
const page = await ctx.newPage()
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' })
await page.waitForFunction(() => window.__ready === true)
const save = (name, r) => { const f = `${out}/${name}.${r.ext}`; fs.writeFileSync(f, Buffer.from(r.b64, 'base64')); return f }
const slim = (r) => ({ ...r, b64: undefined })
const report = {}
const U = (n) => `http://localhost:${PORT}/${n}`

if (stage === 'fps') {
  for (const fps of (process.env.FPSLIST ?? '24,25,30,60').split(',').map(Number)) {
    const dur = fps * 5
    const info = await page.evaluate(([f]) => { const ec = window.__ec; return { ghost0: ec.endCardGhostFrames(f, 0), delay: ec.endCardLogoDelayFor(f), start: null } }, [fps])
    report[fps] = { analytic: info }
    for (const d of [0, 2]) { // 2 frames is the delay the layout check applies at 24/25/30 fps; at 60 fps none is needed (0), 2 is tried to see it is harmless
      
      const c = { id: `f${fps}d${d}`, aspect: '16:9', brand, images: true, endCard: true, audioUrl: tone, patch: { fps, durationInFrames: dur, ...(d ? { endCardLogoDelay: d } : {}) } }
      const r = await page.evaluate((cc) => window.__exportVideo(cc), c)
      if (!r.ok) { report[fps][`d${d}`] = { failed: r.error }; continue }
      const f = save(c.id, r)
      const ec = await page.evaluate(([n]) => window.__ec.endCardFrames(n), [r.frames])
      report[fps][`d${d}`] = { file: f, ms: r.ms, bytes: r.bytes, frames: r.frames, endCardStart: ec.start, endCardLength: ec.length, fps: r.fps }
    }
  }
}
if (stage === 'aspect') {
  for (const aspect of ['9:16', '1:1', '4:5']) for (const res of ['720p', '1080p']) {
    const c = { id: `${aspect.replace(':', 'x')}-${res}`, aspect, brand, images: true, endCard: true, audioUrl: tone, patch: { durationInFrames: 90 } }
    const r = await page.evaluate(([cc, rs]) => window.__exportVideoAt(cc, rs), [c, res])
    if (!r.ok) { report[c.id] = { failed: r.error }; continue }
    report[c.id] = { file: save(c.id, r), ms: r.ms, bytes: r.bytes, comp: [r.compW, r.compH], scale: r.scale }
    // same frame from the production still path, for a pixel comparison with the decoded MP4 frame
    for (const fr of [20, 80]) {
      const s = await page.evaluate(([cc, f]) => window.__capture({ ...cc, frame: f }), [c, fr])
      if (s.ok) fs.writeFileSync(`${out}/${c.id}-still-f${fr}.png`, Buffer.from(s.png, 'base64'))
    }
  }
}
if (stage === 'source' || stage === 'cancel') {
  const mix = { audioTracks: [
    { id: 'm1', url: U('music.m4a'), name: 'music', kind: 'music', volume: 0.6, fadeIn: 1, fadeOut: 1.5, start: 0, trimStart: 0, muted: false, volumeKeys: [{ t: 0, v: 1 }, { t: 5.5, v: 1 }, { t: 6.5, v: 0.5 }] },
    { id: 'v1', url: U('vo.m4a'), name: 'voice', kind: 'voiceover', volume: 0.8, fadeIn: 0.2, fadeOut: 0.3, start: 3, trimStart: 0, length: 2.5, muted: false, fileDuration: 3 },
  ], audioDuck: { enabled: true, level: 0.3, attack: 0.3, release: 0.6 }, videoFadeIn: 0.5, videoFadeOut: 1, videoVolume: 1 }
  const base = (fps, extra = {}, seconds = 8) => ({ aspect: '16:9', brand, images: true, endCard: false, videoUrl: U('src.mp4'), patch: { fps, durationInFrames: Math.round(seconds * fps), ...mix, ...extra } })
  if (stage === 'source') {
    for (const fps of (process.env.FPSLIST ?? '30,24,60').split(',').map(Number)) {
      const c = { id: `src${fps}`, ...base(fps) }
      const r = await page.evaluate(([cc, rs]) => window.__exportVideoAt(cc, rs), [c, '1080p'])
      if (!r.ok) { report[c.id] = { failed: r.error }; continue }
      const f = save(c.id, r)
      const gains = await page.evaluate(([cc]) => { const s = window.__lastProps.settings; const AM = window.__am; const n = s.durationInFrames; const out = { video: [], m1: [], v1: [] }
        for (let i = 0; i < n; i++) { out.video.push(AM.videoGainAt(s, i)); for (const t of s.audioTracks) out[t.id].push(AM.trackGainAt(t, i, s.fps, n, s.audioSolo, s)) } return { fps: s.fps, n, ...out } }, [c])
      fs.writeFileSync(`${out}/${c.id}-gains.json`, JSON.stringify(gains))
      report[c.id] = { file: f, ms: r.ms, bytes: r.bytes, frames: gains.n }
    }
  }
  if (stage === 'source') {
    // trimmed and sped-up / slowed-down source: the click at source time k*0.5 must land at output time (k*0.5 - trim) / rate
    for (const [id, extra] of [['trim2', { videoTrimStart: 2 }], ['rate125', { videoRate: 1.25 }], ['rate075trim1', { videoRate: 0.75, videoTrimStart: 1 }]]) {
      const c = { id, ...base(30, extra, 6) }
      const r = await page.evaluate(([cc, rs]) => window.__exportVideoAt(cc, rs), [c, '1080p'])
      if (!r.ok) { report[id] = { failed: r.error }; continue }
      const f = save(id, r)
      const gains = await page.evaluate(() => { const s = window.__lastProps.settings; const AM = window.__am; const n = s.durationInFrames; const out = { video: [], m1: [], v1: [] }
        for (let i = 0; i < n; i++) { out.video.push(AM.videoGainAt(s, i)); for (const t of s.audioTracks) out[t.id].push(AM.trackGainAt(t, i, s.fps, n, s.audioSolo, s)) } return { fps: s.fps, n, trim: s.videoTrimStart ?? 0, rate: s.videoRate ?? 1, ...out } })
      fs.writeFileSync(`${out}/${id}-gains.json`, JSON.stringify(gains))
      report[id] = { file: f, ms: r.ms, bytes: r.bytes, frames: gains.n, trim: gains.trim, rate: gains.rate }
    }
  }
  if (stage === 'cancel') {
    const cdp = await browser.newBrowserCDPSession()
    const root = Number(sh('pgrep', ['-P', String(process.pid)]).trim().split('\n')[0]) // the browser launched by this script
    // resident memory (MB) of THIS browser's process tree only (other agents run browsers too)
    const rss = () => { const rows = sh('ps', ['-eo', 'pid,ppid,rss']).trim().split('\n').slice(1).map((l) => l.trim().split(/\s+/).map(Number)); const kids = new Map(); for (const [p, pp, r] of rows) { if (!kids.has(pp)) kids.set(pp, []); kids.get(pp).push([p, r]) } let tot = 0; const walk = (p, r) => { tot += r; for (const [cp, cr] of kids.get(p) ?? []) walk(cp, cr) }; const own = rows.find((r) => r[0] === root); if (own) walk(root, own[2]); return tot }
    const targets = async () => { const { targetInfos } = await cdp.send('Target.getTargets'); const by = {}; for (const t of targetInfos) by[t.type] = (by[t.type] ?? 0) + 1; return by }
    const heap = () => page.evaluate(() => window.__heap())
    const dom = () => page.evaluate(() => ({ nodes: document.getElementsByTagName('*').length, media: document.querySelectorAll('video,audio,canvas,iframe').length }))
    const c = { id: 'cancel', ...base(30) }
    const snap = async (label) => ({ label, heapMB: +((await heap()) / 1048576).toFixed(1), rssMB: +(rss() / 1024).toFixed(0), targets: await targets(), dom: await dom() })
    report.snapshots = [await snap('start')]
    // warm-up full export, so one-time allocations are not counted as a leak
    const w = await page.evaluate((cc) => window.__exportOpts(cc, { resolution: '1080p', noReturnBlob: true }), c)
    report.warm = { ok: w.ok, ms: w.ms, bytes: w.bytes }
    report.snapshots.push(await snap('after-warm-export'))
    const runs = []
    for (const [mode, opts] of [['abort-signal', { cancelAtProgress: 0.4 }], ['cancelActiveExport', { cancelAtProgress: 0.4, viaCancelFn: true }], ['abort-early-1500ms', { cancelAfterMs: 1500 }], ['abort-late-0.9', { cancelAtProgress: 0.9 }]]) {
      const r = await page.evaluate(([cc, o]) => window.__exportOpts(cc, { resolution: '1080p', noReturnBlob: true, ...o }), [c, opts])
      // peak memory while a render runs: sample the process tree 3 s into the next export is not attempted; the warm export's `after` snapshot above is the high-water mark
      const after = await snap(`after-cancel-${mode}`)
      // a full export started the instant the cancelled one returned: must run (not be refused as busy)
      const immediate = await page.evaluate((cc) => window.__exportOpts({ ...cc }, { resolution: '720p', noReturnBlob: true }), c).then((x) => ({ ok: x.ok, reason: x.reason, ms: x.ms, bytes: x.bytes }))
      await page.waitForTimeout(6000)
      const settled = await snap(`6s-after-${mode}`)
      runs.push({ mode, ok: r.ok, reason: r.reason, error: r.error, ms: r.ms, lastP: +(r.lastP ?? 0).toFixed(3), cancelledAtMs: r.cancelledAtMs, settledAfterCancelMs: r.settledAfterCancelMs, activeAfter: r.active, after, settled, restartImmediate: immediate })
      await page.waitForTimeout(6000)
    }
    report.cancels = runs
    // a full export after all the cancels must still succeed and be a valid file
    const fin = await page.evaluate((cc) => window.__exportOpts(cc, { resolution: '1080p' }), c)
    report.finalExport = { ok: fin.ok, ms: fin.ms, bytes: fin.bytes }
    if (fin.ok) { const f = save('cancel-final', fin); report.finalExport.decode = decodeOk(f); fs.unlinkSync(f) }
    report.snapshots.push(await snap('end'))
  }
}
if (stage === 'formats') {
  const c = { id: 'fmt', aspect: '16:9', brand, images: true, endCard: true, audioUrl: tone, patch: { durationInFrames: 90 } }
  for (const [name, opts] of [['webm-vp9', { videoCodec: 'vp9', resolution: '720p' }], ['webm-vp8', { videoCodec: 'vp8', resolution: '720p' }], ['gif', { gif: true }], ['mp4-baseline', { resolution: '720p' }]]) {
    const r = await page.evaluate(([cc, o]) => window.__exportOpts(cc, o), [c, opts])
    if (!r.ok) { report[name] = { failed: r.error, reason: r.reason }; continue }
    const f = save(name, r)
    report[name] = { file: f, ms: r.ms, bytes: r.bytes, ext: r.ext, mime: r.mime, warning: r.warning, frames: r.frames }
  }
}
for (const [k, v] of Object.entries(report)) console.log(k, JSON.stringify(v))
fs.writeFileSync(`${out}/report-${stage}.json`, JSON.stringify(report, null, 1))
await browser.close()
