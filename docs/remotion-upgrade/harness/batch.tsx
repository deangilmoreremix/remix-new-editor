/**
 * Batch + preview-responsiveness hooks (Phases 18/19). Runs the production batch processor (`overlayVideoProcessor` on the production
 * `BatchPersonalizationQueue`) with the production in-browser renderer, and samples JS heap while it runs.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import type { PlayerRef } from '@remotion/player'
import { PersonalizationComposition } from '../../../src/features/personalization/shared/personalization/preview/PersonalizationComposition'
import { createDefaultPreviewSettings, getCompositionDimensions, totalDurationInFrames } from '../../../src/features/personalization/shared/personalization/preview/presets'
import { BatchPersonalizationQueue, type BatchRecord } from '../../../src/features/personalization/shared/personalization/localAI/batch/BatchPersonalizationQueue'
import { memoryBlobStore } from '../../../src/features/personalization/shared/personalization/localAI/batch/speechBatch'
import { overlayVideoProcessor, BatchObjectUrls, resetBrandFontCache } from '../../../src/features/personalization/shared/personalization/localAI/batch/overlayVideoBatch'
import { exportPersonalizedVideo, cancelActiveExport, isExportActive } from '../../../src/features/personalization/shared/personalization/webExport'
import { profileFromLead } from '../../../src/features/personalization/shared/personalization/registry/variableRegistry'
import { layerTextLayout } from '../../../src/features/personalization/shared/personalization/preview/presets'
import * as TL from '../../../src/features/personalization/shared/personalization/preview/textLayout'
import type { PreviewInputProps } from '../../../src/features/personalization/shared/personalization/preview/types'

const w = window as unknown as Record<string, any>
const NAMES = ['Acme Roofing', 'Smith & Sons Plumbing and Heating', 'The International Association of Certified Heating, Ventilation and Air Conditioning Contractors of Greater Metropolitan Springfield', 'Bright Smile Dental', 'Northwind Heating and Cooling', 'Oak & Pine Landscaping Services LLC']
const CITIES = ['Austin', 'Boston', 'Denver', 'Reno', 'Tampa', 'Seattle']
const POSTER = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b3140"/><stop offset="1" stop-color="#4a4f5c"/></linearGradient></defs><rect width="1600" height="1600" fill="url(#g)"/></svg>')}`

function template(aspect: string, seconds: number): PreviewInputProps {
  const dims = getCompositionDimensions(aspect as never)
  const settings = createDefaultPreviewSettings({ aspectRatio: aspect as never, width: dims.width, height: dims.height, durationInFrames: seconds * 30, showEndCard: false })
  settings.layers = settings.layers.map((l) => (l.kind === 'headline' ? { ...l, text: 'Hello {{business_name}} in {{location}}' } : l))
  return { videoUrl: null, posterUrl: POSTER, isImageSource: true, audioUrl: null, settings, brand: { businessName: '', headline: 'Fast, friendly service', offer: 'Save 20% this month', cta: 'Call {{business_name}} today', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null, tagline: '' } as never }
}
const records = (n: number): BatchRecord[] => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, profile: profileFromLead({ businessName: `${NAMES[i % NAMES.length]}${i >= NAMES.length ? ' ' + (i + 1) : ''}`, city: CITIES[i % CITIES.length] }) }))
const heap = () => ((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0)
const mb = (b: number) => +(b / 1048576).toFixed(1)
const b64 = async (blob: Blob) => { const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s) }
const settle = async (q: BatchPersonalizationQueue<any>, ms = 900000) => { const t = performance.now(); while (q.getState() === 'running' && performance.now() - t < ms) await new Promise((r) => setTimeout(r, 50)) }

w.__batch = async (o: { n: number; aspect?: string; seconds?: number; scale?: number; concurrency?: number; keep?: number; failCalls?: number[] }) => {
  resetBrandFontCache()
  const aspect = o.aspect ?? '16:9', seconds = o.seconds ?? 2
  const gc = (window as any).gc as undefined | (() => void)
  gc?.()
  const heapStart = heap()
  let peak = heapStart
  const sampler = setInterval(() => { peak = Math.max(peak, heap()) }, 250)
  const blobs = memoryBlobStore()
  let calls = 0
  const render = async (opts: any) => { calls++; if (o.failCalls?.includes(calls)) return { ok: false, reason: 'render-failed', error: 'injected failure (test)' }; return exportPersonalizedVideo({ ...opts, scale: o.scale }) }
  const created: string[] = [], revoked: string[] = []
  const origC = URL.createObjectURL.bind(URL), origR = URL.revokeObjectURL.bind(URL)
  const stacks: Record<string, string> = {}
  URL.createObjectURL = (x: any) => { const u = origC(x); created.push(u); stacks[u] = String(new Error().stack).split('\n').slice(2, 5).map((l) => l.trim().replace(/\(?https?:\/\/[^/]+/, '(')).join(' < '); return u }
  URL.revokeObjectURL = (u: string) => { revoked.push(u); origR(u) }
  const q = new BatchPersonalizationQueue<any>({ processor: overlayVideoProcessor({ template: template(aspect, seconds), batchId: 'perf', blobs, render: render as never }), concurrency: o.concurrency ?? 2, maxRetries: 0 })
  q.add(records(o.n))
  const t0 = performance.now()
  q.start(); await settle(q)
  const wall = performance.now() - t0
  let retried = null as null | { retried: number; doneAfter: number; wallMs: number }
  if (q.counts().failed) { const t1 = performance.now(); const n = q.retryFailed(); q.start(); await settle(q); retried = { retried: n, doneAfter: q.counts().done, wallMs: Math.round(performance.now() - t1) } }
  clearInterval(sampler)
  const jobs = q.getJobs()
  const res = jobs.filter((j) => j.status === 'done').map((j) => j.result)
  const urls = new BatchObjectUrls(blobs)
  const keys = res.map((r: any) => r.videoKey)
  for (const k of keys) await urls.urlFor(k)
  const opened = urls.openCount
  const sample: any[] = []
  for (const k of keys.slice(0, o.keep ?? 1)) { const b = await blobs.get(k); if (b) sample.push({ key: k, b64: await b64(b), bytes: b.size }) }
  urls.revokeAll()
  const heapEndBeforeGc = heap(); gc?.(); await new Promise((r) => setTimeout(r, 300)); const heapEnd = heap()
  URL.createObjectURL = origC; URL.revokeObjectURL = origR
  const ms = (f: (r: any) => number) => res.map(f)
  const avg = (a: number[]) => (a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : 0)
  return {
    n: o.n, aspect, seconds, scale: o.scale ?? 1, concurrency: o.concurrency ?? 2, outWxH: sample.length ? null : null,
    counts: q.counts(), wallMs: Math.round(wall), msPerVideoWall: Math.round(wall / o.n), retried,
    renderMsAvg: avg(ms((r) => r.renderMs)), renderMsMax: Math.max(0, ...ms((r) => r.renderMs)), layoutMsAvg: avg(ms((r) => r.layoutMs)), fontMsAvg: avg(ms((r) => r.fontMs)),
    fontCacheHits: res.filter((r: any) => r.fontCacheHit).length, reflowedTotal: res.reduce((s: number, r: any) => s + r.reflowed, 0), tokensResolved: res.reduce((s: number, r: any) => s + r.tokensResolved, 0),
    bytesTotal: res.reduce((s: number, r: any) => s + r.bytes, 0), errors: jobs.filter((j) => j.status === 'failed').map((j) => ({ id: j.recordId, error: j.error })),
    heapMB: { start: mb(heapStart), peak: mb(peak), endBeforeGc: mb(heapEndBeforeGc), endAfterGc: gc ? mb(heapEnd) : null, preciseMemory: heapStart > 0 },
    objectUrls: { createdByStore: opened, revokedAfterRevokeAll: urls.openCount === 0, createdTotal: created.length, revokedTotal: revoked.length, leaked: created.filter((u) => !revoked.includes(u)).length, leakedFrom: created.filter((u) => !revoked.includes(u)).map((u) => stacks[u]).slice(0, 3) },
    exportActiveAfter: isExportActive(), sample,
  }
}

// Cancel mid-render: starts a batch, cancels once the first render is running, then checks the renderer slot and a following render.
w.__batchCancel = async (o: { n: number; aspect?: string; seconds?: number; scale?: number; cancelAfterMs?: number }) => {
  const blobs = memoryBlobStore()
  const q = new BatchPersonalizationQueue<any>({ processor: overlayVideoProcessor({ template: template(o.aspect ?? '16:9', o.seconds ?? 6), batchId: 'cancel', blobs, render: ((x: any) => exportPersonalizedVideo({ ...x, scale: o.scale })) as never }), concurrency: 2, maxRetries: 0 })
  q.add(records(o.n)); q.start()
  const t0 = performance.now()
  while (!isExportActive() && performance.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 20))
  const startedAfter = Math.round(performance.now() - t0)
  await new Promise((r) => setTimeout(r, o.cancelAfterMs ?? 800))
  const tc = performance.now()
  q.cancel(); cancelActiveExport()
  while (isExportActive() && performance.now() - tc < 15000) await new Promise((r) => setTimeout(r, 10))
  const releaseMs = Math.round(performance.now() - tc)
  await new Promise((r) => setTimeout(r, 300))
  const counts = q.counts()
  // A render started right after must work (slot released).
  const next = await exportPersonalizedVideo({ inputProps: template(o.aspect ?? '16:9', 1), scale: o.scale } as never)
  return { startedAfter, releaseMs, exportActiveAfterCancel: isExportActive(), counts, doneBlobs: (await blobs.get('cancel/r0.mp4')) ? 1 : 0, nextRenderOk: next.ok, nextReason: next.ok ? null : (next as any).reason, heapMB: mb(heap()) }
}

// Preview responsiveness: the live Player, with the business name edited repeatedly (the editor's typing path) and the playhead scrubbed.
w.__previewResp = async (o: { aspect?: string; edits?: number; scrubs?: number }) => {
  const aspect = o.aspect ?? '16:9'
  const props = template(aspect, 5)
  props.settings.layers = props.settings.layers.map((l) => (l.kind === 'headline' ? { ...l, text: 'Hello' } : l))
  const root = document.getElementById('root')!; root.innerHTML = ''
  const host = document.createElement('div'); root.appendChild(host)
  const r = createRoot(host)
  const ref = React.createRef<PlayerRef>()
  const s = props.settings
  const render = (p: PreviewInputProps) => r.render(<Player ref={ref} component={PersonalizationComposition as never} inputProps={p as never} compositionWidth={s.width} compositionHeight={s.height} fps={s.fps} durationInFrames={totalDurationInFrames(s)} initialFrame={45} style={{ width: 960, aspectRatio: `${s.width}/${s.height}` }} controls={false} acknowledgeRemotionLicense />)
  render(props)
  await new Promise((x) => setTimeout(x, 800))
  const raf = () => new Promise<void>((x) => requestAnimationFrame(() => requestAnimationFrame(() => x())))
  const longTasks: number[] = []
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => longTasks.push(e.duration))).observe({ entryTypes: ['longtask'] }) } catch { /* not supported */ }
  const edits: number[] = []
  const NAMEOPTS = NAMES
  for (let i = 0; i < (o.edits ?? 60); i++) {
    const t = performance.now()
    render({ ...props, brand: { ...props.brand, businessName: NAMEOPTS[i % NAMEOPTS.length] + ' ' + i } as never, settings: { ...props.settings, layers: props.settings.layers.map((l) => (l.kind === 'headline' ? { ...l, text: `Hello ${NAMEOPTS[(i + 1) % NAMEOPTS.length]} ${i}` } : l)) } })
    await raf(); edits.push(performance.now() - t)
  }
  const scrubs: number[] = []
  for (let i = 0; i < (o.scrubs ?? 60); i++) { const t = performance.now(); ref.current?.seekTo((i * 7) % totalDurationInFrames(s)); await raf(); scrubs.push(performance.now() - t) }
  const pct = (a: number[], p: number) => { const b = [...a].sort((x, y) => x - y); return +b[Math.min(b.length - 1, Math.floor(b.length * p))].toFixed(1) }
  r.unmount()
  return { aspect, edits: { n: edits.length, p50: pct(edits, 0.5), p95: pct(edits, 0.95), max: pct(edits, 0.999) }, scrubs: { n: scrubs.length, p50: pct(scrubs, 0.5), p95: pct(scrubs, 0.95), max: pct(scrubs, 0.999) }, longTasks: { count: longTasks.length, maxMs: Math.round(Math.max(0, ...longTasks)) } }
}

// Text measurement: layout cost per layer, cold (cache cleared) vs warm, for a realistic mix of business names and widths.
w.__measurePerf = () => {
  const PR = w.__pr, layer = PR.createLayer('headline')
  const time = (fn: () => void) => { const t = performance.now(); fn(); return performance.now() - t }
  const texts = Array.from({ length: 300 }, (_, i) => `${NAMES[i % NAMES.length]} ${i}`)
  const run = (aspectW: number, aspectH: number) => {
    TL.invalidateTextLayoutCache()
    const cold = time(() => texts.forEach((t) => layerTextLayout({ ...layer, text: t }, aspectW, aspectH)))
    const warm = time(() => texts.forEach((t) => layerTextLayout({ ...layer, text: t }, aspectW, aspectH)))
    return { layouts: texts.length, coldMsEach: +(cold / texts.length).toFixed(3), warmMsEach: +(warm / texts.length).toFixed(5) }
  }
  return { '1920x1080': run(1920, 1080), '1080x1920': run(1080, 1920) }
}

// Export matrix (Phase 20): one real export with explicit options; returns the file for ffprobe/ffmpeg and the measured time.
w.__exportOpts = async (o: { aspect?: string; seconds?: number; fps?: number; scale?: number; videoCodec?: string; audioCodec?: string; withAudio?: boolean }) => {
  const t = template(o.aspect ?? '16:9', o.seconds ?? 2)
  if (o.fps) t.settings = { ...t.settings, fps: o.fps, durationInFrames: Math.round((o.seconds ?? 2) * o.fps) }
  t.settings.layers = t.settings.layers.map((l) => (l.kind === 'headline' ? { ...l, text: 'Hello Acme in Austin' } : l))
  t.brand = { ...t.brand, businessName: 'Acme Roofing', cta: 'Call Acme today' } as never
  if (o.withAudio) {
    // A 440 Hz tone, 3 s, as a WAV data URL: the file must carry real audio for the audio-track check.
    const sr = 22050, n = sr * 3, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf)
    const str = (off: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)) }
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true)
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * 440 * i) / sr) * 12000), true)
    const url = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))
    t.audioUrl = url as never
  }
  const t0 = performance.now()
  const r: any = await exportPersonalizedVideo({ inputProps: t, scale: o.scale, videoCodec: o.videoCodec as never, audioCodec: o.audioCodec as never })
  const ms = Math.round(performance.now() - t0)
  if (!r.ok) return { ok: false, reason: r.reason, error: r.error, ms }
  return { ok: true, ext: r.extension, mime: r.mimeType, warning: r.warning, ms, bytes: r.blob.size, b64: await b64(r.blob), frames: totalDurationInFrames(t.settings), fps: t.settings.fps }
}
w.__capabilities = async () => {
  const mod: any = await import('@remotion/web-renderer')
  const out: any = { ua: navigator.userAgent, video: {}, audio: {}, mediaRecorder: {}, webCodecs: { VideoEncoder: typeof (window as any).VideoEncoder, AudioEncoder: typeof (window as any).AudioEncoder, VideoDecoder: typeof (window as any).VideoDecoder } }
  for (const c of ['mp4', 'webm', 'mkv', 'mov']) { try { out.video[c] = await mod.getEncodableVideoCodecs(c) } catch (e: any) { out.video[c] = 'error: ' + e.message } try { out.audio[c] = await mod.getEncodableAudioCodecs(c) } catch (e: any) { out.audio[c] = 'error: ' + e.message } }
  for (const m of ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm;codecs=av1']) out.mediaRecorder[m] = typeof MediaRecorder !== 'undefined' ? MediaRecorder.isTypeSupported(m) : null
  out.crossOriginIsolated = (window as any).crossOriginIsolated; out.hardwareConcurrency = navigator.hardwareConcurrency
  return out
}
w.__stills = async (o: { aspect?: string; scale?: number; frame?: number }) => {
  const { captureCompositionFrame } = await import('../../../src/features/personalization/shared/personalization/preview/webStill')
  const t = template(o.aspect ?? '16:9', 3)
  t.brand = { ...t.brand, businessName: 'Acme Roofing' } as never
  const r = await captureCompositionFrame({ inputProps: t, frame: o.frame ?? 45, scale: o.scale })
  if (!r.ok) return { ok: false, error: r.error }
  const png = await b64(r.blob)
  // JPEG is not an export format of the product; measure what a canvas conversion of the same still would give, for the matrix only.
  const bmp = await createImageBitmap(r.blob); const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height; cv.getContext('2d')!.drawImage(bmp, 0, 0)
  const jpg: Blob = await new Promise((res) => cv.toBlob((b) => res(b!), 'image/jpeg', 0.92))
  return { ok: true, width: r.width, height: r.height, png, jpg: await b64(jpg), type: r.blob.type }
}

// Codec slice: a real batch driven by the customer's saved export settings (the production default render reads them through resolveExportOptions).
w.__batchPrefs = async (o: { n: number; prefs: Record<string, unknown>; aspect?: string; seconds?: number }) => {
  const { setExportPrefs, resetExportPrefs } = await import('../../../src/features/personalization/shared/personalization/exportPrefs')
  resetExportPrefs(); setExportPrefs(o.prefs as never)
  resetBrandFontCache()
  const blobs = memoryBlobStore()
  const q = new BatchPersonalizationQueue<any>({ processor: overlayVideoProcessor({ template: template(o.aspect ?? '16:9', o.seconds ?? 2), batchId: 'codec', blobs }), concurrency: 1, maxRetries: 0 })
  q.add(records(o.n)); q.start(); await settle(q)
  const files: any[] = []
  for (const j of q.getJobs()) {
    if (j.status !== 'done') { files.push({ status: j.status, error: (j as any).error ?? null }); continue }
    const r: any = j.result; const b = await blobs.get(r.videoKey)
    files.push({ status: 'done', extension: r.extension, mimeType: r.mimeType ?? null, bytes: b?.size ?? 0, b64: b ? await b64(b) : '' })
  }
  resetExportPrefs()
  return { counts: q.counts(), files }
}
