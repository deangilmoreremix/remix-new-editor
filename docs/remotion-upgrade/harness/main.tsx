/**
 * Real-browser harness for the personalization text pipeline. Mounts the PRODUCTION `PersonalizationComposition` in the production
 * Remotion `Player` (the live preview) and exposes `captureCompositionFrame` (the production export-still path, @remotion/web-renderer)
 * so a script can compare what the preview draws to what the export draws, and measure real text boxes against the frame.
 */
import './audit'
import './batch'
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { PersonalizationComposition } from '../../../src/features/personalization/shared/personalization/preview/PersonalizationComposition'
import { createDefaultPreviewSettings, applyLayoutPreset, totalDurationInFrames } from '../../../src/features/personalization/shared/personalization/preview/presets'
import * as PL from '../../../src/features/personalization/shared/personalization/preview/placement'
import { captureCompositionFrame } from '../../../src/features/personalization/shared/personalization/preview/webStill'
import * as TL from '../../../src/features/personalization/shared/personalization/preview/textLayout'
import * as PR from '../../../src/features/personalization/shared/personalization/preview/presets'
import { recommendPlacement, buildPlacementInput } from '../../../src/features/personalization/shared/personalization/preview/placement'
import { ALL_CAPTION_PRESETS, DEFAULT_CAPTION_STYLE, captionPreset } from '../../../src/features/personalization/shared/personalization/preview/captions'
import { layerBlockers } from '../../../src/features/personalization/shared/personalization/captions/captionBlockers'
import { plainCaptionBand, clearCaptions } from '../../../src/features/personalization/shared/personalization/captions/captionReflow'
import { addLibraryAnimationsToVideo } from '../../../src/features/personalization/shared/personalization/preview/libraryAnimations'
import { exportPersonalizedVideo, exportScaleForResolution } from '../../../src/features/personalization/shared/personalization/webExport'
import { studioFromPlainCaptions } from '../../../src/features/personalization/shared/personalization/captions/officialCaptions'
import { cleanStudioCaptions } from '../../../src/features/personalization/shared/personalization/captions/studioCaptions'
import * as AM from '../../../src/features/personalization/shared/personalization/preview/audioMix'
import { itemEntrance } from '../../../src/features/personalization/shared/personalization/preview/motion'
import * as EC from '../../../src/features/personalization/shared/personalization/preview/endCard'
import { cancelActiveExport, isExportActive } from '../../../src/features/personalization/shared/personalization/webExport'
import type { PreviewInputProps } from '../../../src/features/personalization/shared/personalization/preview/types'

type Case = { id: string; aspect: '16:9' | '9:16' | '1:1' | '4:5' | '4:3' | '21:9'; brand: Partial<PreviewInputProps['brand']>; layout?: string; layerPatch?: Record<string, object>; endCard?: boolean; frame?: number; reflow?: boolean; images?: boolean; captions?: 'plain' | 'plain-pinned'; patch?: Record<string, unknown>; videoUrl?: string | null; audioUrl?: string | null; capPlainToStudio?: Array<{ id: string; start: number; end: number; text: string }>; capCues?: Array<{ id: string; start: number; end: number; text: string; words?: unknown }>; capStyle?: Record<string, unknown>; language?: string; capPreset?: string; capOffset?: number; capPositionY?: number; capStudio?: { text: string; style?: Record<string, unknown>; pages?: number; pinned?: boolean } }

function build(c: Case): PreviewInputProps {
  const brand = { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null, tagline: '', ...c.brand } as PreviewInputProps['brand']
  const svg = (w: number, h: number, fill: string, label: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="24" fill="${fill}"/><text x="50%" y="55%" font-size="${Math.round(h / 4)}" font-family="sans-serif" font-weight="700" fill="#fff" text-anchor="middle">${label}</text></svg>`)}`
  const IMG = { logo: svg(600, 200, '#e11d48', 'LOGO'), product: svg(600, 600, '#2563eb', 'PRODUCT'), service: svg(600, 400, '#059669', 'SERVICE') }
  if (c.images) Object.assign(brand, { logoUrl: IMG.logo, productUrl: IMG.product, serviceUrl: IMG.service })
  let settings = createDefaultPreviewSettings({ aspectRatio: c.aspect, showEndCard: c.endCard ?? false })
  if (c.layout) settings = applyLayoutPreset(settings, c.layout as never, { businessName: brand.businessName, headline: brand.headline, offer: brand.offer, cta: brand.cta, tagline: brand.tagline } as never)
  if (c.layerPatch) settings = { ...settings, layers: settings.layers.map((l) => ({ ...l, ...(c.layerPatch![l.kind] ?? {}) })) }
  if (c.captions) {
    const style = { ...DEFAULT_CAPTION_STYLE, position: 'bottom' as const, ...(c.captions === 'plain-pinned' ? { keepClear: false as const } : {}) }
    settings = { ...settings, captions: { enabled: true, style, cues: [{ id: 'c1', start: 0, end: 6, text: 'We fix heating and cooling the same day you call us' }] } as never }
  }
  if (c.capCues) {
    const base = c.capPreset ? captionPreset(c.capPreset, { primary: '#29d3f2', accent: '#facc15', text: '#ffffff' }) : undefined
    const style = { ...DEFAULT_CAPTION_STYLE, position: 'bottom' as const, ...(base ?? {}), ...(c.capStyle ?? {}), ...(c.capOffset ? { offsetY: c.capOffset } : {}), ...(c.capPositionY !== undefined ? { positionY: c.capPositionY } : {}) }
    settings = { ...settings, captions: { enabled: true, style, cues: c.capCues, ...(c.language ? { language: c.language } : {}) } as never }
  }
  if (c.capStudio) {
    const words = c.capStudio.text.split(' ')
    const pages = Math.max(1, c.capStudio.pages ?? 1), per = Math.ceil(words.length / pages)
    const ps = Array.from({ length: pages }, (_, p) => ({ startMs: p * 3000, durationMs: 3000, tokens: words.slice(p * per, (p + 1) * per).map((t, i) => ({ text: (i ? ' ' : '') + t, fromMs: p * 3000 + i * 400, toMs: p * 3000 + i * 400 + 400 })) }))
    const studio = cleanStudioCaptions({ pages: ps, style: { fontSize: 7, position: 'bottom', ...(c.capStudio.style ?? {}) } })
    settings = { ...settings, captions: { enabled: true, style: { ...DEFAULT_CAPTION_STYLE }, cues: [], studio } as never }
    if (c.capStudio.pinned) settings = { ...settings, captions: { ...settings.captions!, style: { ...settings.captions!.style, keepClear: false } } as never }
  }
  if (c.capPlainToStudio) {
    // final27 (CAPT-009): plain caption lines drawn in the Studio look, pages made by the official @remotion/captions page maker
    const plain = { enabled: true, style: { ...DEFAULT_CAPTION_STYLE }, cues: c.capPlainToStudio } as never
    settings = { ...settings, captions: { ...(plain as object), studio: studioFromPlainCaptions(plain) } as never }
  }
  if (c.patch) settings = { ...settings, ...c.patch } as typeof settings
  if (c.reflow) {
    // What the editor does on load: run the placement engine (which ends with the text-reflow pass) and apply its moves.
    const r = { proposals: PL.reflowCollisions(buildPlacementInput({ settings, brand, imageAspects: c.images ? { [brand.logoUrl as string]: 3, [brand.productUrl as string]: 1, [brand.serviceUrl as string]: 1.5 } : undefined })) }
    const by = new Map(r.proposals.filter((p) => p.moved).map((p) => [p.layerId, p]))
    settings = { ...settings, layers: settings.layers.map((l) => { const p = by.get(l.id); return p ? { ...l, x: p.x, y: p.y, scale: p.scale, placementSource: 'recommended' as const } : l }) }
  }
  return { videoUrl: c.videoUrl ?? null, posterUrl: null, isImageSource: false, audioUrl: c.audioUrl ?? null, settings, brand }
}

const w = window as unknown as Record<string, unknown>
const frameOf = (c: Case, s: PreviewInputProps['settings']) => (c.frame === 999 ? totalDurationInFrames(s) - 8 : c.frame ?? 90)
w.__mount = (c: Case) => new Promise<void>((resolve) => {
  const props = build(c)
  const s = props.settings
  w.__lastProps = props
  document.getElementById('root')!.innerHTML = ''
  const el = document.createElement('div'); document.getElementById('root')!.appendChild(el)
  const frame = frameOf(c, s)
  createRoot(el).render(
    <Player component={PersonalizationComposition as never} inputProps={props as never} compositionWidth={s.width} compositionHeight={s.height} fps={s.fps} durationInFrames={totalDurationInFrames(s)} initialFrame={frame} style={{ width: (c as { playerWidth?: number }).playerWidth ?? 960, aspectRatio: `${s.width}/${s.height}` }} controls={false} acknowledgeRemotionLicense />,
  )
  setTimeout(resolve, 1500)
})
w.__capture = async (c: Case) => {
  const props = build(c)
  const r = await captureCompositionFrame({ inputProps: props, frame: frameOf(c, props.settings) })
  if (!r.ok) return { ok: false, error: r.error }
  const buf = new Uint8Array(await r.blob.arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { ok: true, width: r.width, height: r.height, png: btoa(bin) }
}
w.__blockers = (c: Case) => { const p = build(c); const cs = p.settings.captions!; return layerBlockers(p.settings.layers, p.brand, p.settings.width, p.settings.height, [{ startFrame: 0, endFrame: 150 }]).map((r) => ({ ...r, kinds: p.settings.layers.length })) }
w.__studioClear = (c: Case) => { const p = build(c); const out = clearCaptions(p.settings.captions, p.brand, { width: p.settings.width, height: p.settings.height, fps: p.settings.fps, layers: p.settings.layers }); return { in: p.settings.captions?.studio?.style, out: out?.studio?.style } }
w.__capband = (c: Case) => { const p = build(c); const cs = p.settings.captions!; const b = plainCaptionBand(cs, p.settings.width, p.settings.height); return b }
// Real-browser (measured) geometry of every drawn layer, before and after the placement engine runs: overlap pairs between layers.
w.__overlaps = (c: Case & { aspects?: Record<string, number> }) => {
  const brand = { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: 'https://x/logo.png', productUrl: 'https://x/p.png', serviceUrl: 'https://x/s.png', tagline: 'Since 1985', ...c.brand } as PreviewInputProps['brand']
  let settings = createDefaultPreviewSettings({ aspectRatio: c.aspect, showEndCard: false })
  settings = applyLayoutPreset(settings, (c.layout ?? 'business-introduction') as never, { businessName: brand.businessName, headline: brand.headline, offer: brand.offer, cta: brand.cta, tagline: brand.tagline } as never)
  const aspects = c.aspects ?? { 'https://x/logo.png': 3, 'https://x/p.png': 1, 'https://x/s.png': 1.5 }
  const mk = (st: typeof settings) => PL.buildPlacementInput({ settings: st, brand, imageAspects: aspects })
  const pairs = (st: typeof settings) => {
    const inp = mk(st)
    const drawn = inp.layers.filter((l) => l.layer.visible && l.layer.kind !== 'design' && (l.role === 'text' ? l.text.trim() : (l.imageUrl ?? '') !== ''))
    const boxes = drawn.map((l) => ({ id: l.layer.id, kind: l.layer.kind, box: PL.boxOf(l.layer, l.text, l.layer.x, l.layer.y, inp.width, inp.height, l.imageAspect, inp.brandFonts) }))
    const out: string[] = []
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].box, b = boxes[j].box
      const ow = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left), oh = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top)
      if (ow > 0 && oh > 0) { const r = (ow * oh) / Math.min(a.width * a.height, b.width * b.height); if (r > 0.02) out.push(`${boxes[i].kind}/${boxes[j].kind}:${Math.round(r * 100)}%`) }
    }
    return out
  }
  const before = pairs(settings)
  const r = { proposals: PL.reflowCollisions(mk(settings)) }
  const by = new Map(r.proposals.filter((p) => p.moved).map((p) => [p.layerId, p]))
  const moved = { ...settings, layers: settings.layers.map((l) => { const p = by.get(l.id); return p ? { ...l, x: p.x, y: p.y, scale: p.scale } : l }) }
  const after = pairs(moved)
  const q = PL.evaluateLayoutQuality(mk(moved)).issues.filter((i) => i.code === 'overlay-collision' || i.code === 'off-frame').map((i) => i.code + ':' + i.message)
  return { before, after, quality: q, moved: [...by.keys()] }
}
w.__exportVideo = async (c: Case) => {
  const props = build(c)
  const t0 = performance.now()
  const r = await exportPersonalizedVideo({ inputProps: props })
  const ms = Math.round(performance.now() - t0)
  if (!r.ok) return { ok: false, error: r.error, reason: r.reason, ms }
  const buf = new Uint8Array(await r.blob.arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { ok: true, ext: r.extension, mime: r.mimeType, warning: r.warning, ms, bytes: buf.length, w: props.settings.width, h: props.settings.height, fps: props.settings.fps, frames: totalDurationInFrames(props.settings), b64: btoa(bin) }
}
// Same export at a chosen resolution (shorter side 720 / 1080 px, never enlarged): what the Output panel's resolution choice does.
w.__exportVideoAt = async (c: Case, resolution: '720p' | '1080p') => {
  const props = build(c)
  w.__lastProps = props
  const scale = exportScaleForResolution(props.settings, resolution)
  const t0 = performance.now()
  const r = await exportPersonalizedVideo({ inputProps: props, scale })
  const ms = Math.round(performance.now() - t0)
  if (!r.ok) return { ok: false, error: r.error, reason: r.reason, ms }
  const buf = new Uint8Array(await r.blob.arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { ok: true, ext: r.extension, mime: r.mimeType, warning: r.warning, ms, bytes: buf.length, scale, compW: props.settings.width, compH: props.settings.height, b64: btoa(bin) }
}
// Second pass on its own: re-render a finished MP4 through the timeline runner (what library animations do), with no overlay
// layers (the animation catalog is fetched from GitHub, which a sandbox may block). Proves the audio carries through that pass.
w.__secondPass = async (b64: string, c: Case) => {
  const props = build(c)
  const bin = atob(b64); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const r = await addLibraryAnimationsToVideo(new Blob([bytes], { type: 'video/mp4' }), { libraryAnimations: [], fps: props.settings.fps }, { width: props.settings.width, height: props.settings.height, durationInFrames: totalDurationInFrames(props.settings) }, { container: 'mp4' })
  if (!r.ok) return { ok: false, error: r.error }
  const buf = new Uint8Array(await r.blob.arrayBuffer())
  let out = ''; for (let i = 0; i < buf.length; i += 0x8000) out += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { ok: true, b64: btoa(out) }
}

// Round 9: export with arbitrary production options (gif, codecs, resolution), optional cancel after `cancelAfterMs` or at progress `cancelAtProgress`.
w.__am = AM
w.__ec = EC
w.__entr = (fps: number, delay: number, n: number) => Array.from({ length: n }, (_, f) => EC.endCardFade(f) * itemEntrance(0, f - delay, fps, 0).opacity)
w.__exportOpts = async (c: Case, opts: { resolution?: '720p' | '1080p'; gif?: boolean; videoCodec?: string; audioCodec?: string; cancelAfterMs?: number; cancelAtProgress?: number; viaCancelFn?: boolean; noReturnBlob?: boolean }) => {
  const props = build(c)
  w.__lastProps = props
  const scale = opts.resolution ? exportScaleForResolution(props.settings, opts.resolution) : undefined
  const ac = new AbortController()
  let lastP = 0; const progress: number[] = []
  const cancel = () => (opts.viaCancelFn ? cancelActiveExport() : ac.abort())
  if (opts.cancelAfterMs) setTimeout(cancel, opts.cancelAfterMs)
  const t0 = performance.now()
  let cancelledAt = 0
  const r = await exportPersonalizedVideo({ inputProps: props, ...(scale ? { scale } : {}), ...(opts.gif ? { gif: true } : {}), ...(opts.videoCodec ? { videoCodec: opts.videoCodec as never } : {}), ...(opts.audioCodec ? { audioCodec: opts.audioCodec as never } : {}), signal: ac.signal, onProgress: (p) => { lastP = p; if (progress.length < 400) progress.push(p); if (opts.cancelAtProgress && !cancelledAt && p >= opts.cancelAtProgress) { cancelledAt = performance.now() - t0; cancel() } } })
  const ms = Math.round(performance.now() - t0)
  const settledMs = cancelledAt ? Math.round(performance.now() - t0 - cancelledAt) : null
  if (!r.ok) return { ok: false, error: r.error, reason: r.reason, ms, lastP, cancelledAtMs: Math.round(cancelledAt), settledAfterCancelMs: settledMs, active: isExportActive() }
  const buf = new Uint8Array(await r.blob.arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { ok: true, ext: r.extension, mime: r.mimeType, warning: r.warning, ms, bytes: buf.length, scale, w: props.settings.width, h: props.settings.height, fps: props.settings.fps, frames: totalDurationInFrames(props.settings), b64: opts.noReturnBlob ? '' : btoa(bin) }
}
w.__heap = () => { (window as unknown as { gc?: () => void }).gc?.(); const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory; return m ? m.usedJSHeapSize : -1 }
w.__isActive = () => isExportActive()
w.__capPresetIds = ALL_CAPTION_PRESETS.map((p) => p.id)
w.__tl = TL
w.__pr = PR

w.__ready = true

// Codec slice: capability matrix + export with any production option (container, codec, numeric bitrate, transparent).
w.__capMatrix = async () => {
  const r = await import('@remotion/web-renderer')
  const out: Record<string, unknown> = {}
  for (const c of ['mp4', 'webm', 'mkv', 'mov'] as const) {
    out[c] = { video: await r.getEncodableVideoCodecs(c), audio: await r.getEncodableAudioCodecs(c), supportedVideo: r.getSupportedVideoCodecsForContainer(c) }
  }
  const raw: Record<string, unknown> = {}
  const VE = (window as unknown as { VideoEncoder?: { isConfigSupported: (c: unknown) => Promise<{ supported: boolean; config?: unknown }> } }).VideoEncoder
  for (const [n, codec] of Object.entries({ h264: 'avc1.640028', h265: 'hvc1.1.6.L93.B0', hevc2: 'hev1.1.6.L93.B0', vp8: 'vp8', vp9: 'vp09.00.10.08', av1: 'av01.0.04M.08' })) {
    raw[n] = {} as Record<string, unknown>
    for (const alpha of ['discard', 'keep']) for (const hw of ['no-preference', 'prefer-software', 'prefer-hardware']) {
      try { (raw[n] as Record<string, boolean>)[`${alpha}/${hw}`] = !!(await VE?.isConfigSupported({ codec, width: 1280, height: 720, bitrate: 2_000_000, framerate: 30, alpha, hardwareAcceleration: hw }))?.supported } catch (e) { (raw[n] as Record<string, unknown>)[`${alpha}/${hw}`] = String(e) }
    }
  }
  return { renderer: out, rawVideoEncoder: raw, ua: navigator.userAgent }
}
w.__exportFull = async (c: Case, opts: Record<string, unknown>) => {
  const props = build(c)
  const t0 = performance.now()
  const r = await exportPersonalizedVideo({ inputProps: props, ...opts } as never)
  const ms = Math.round(performance.now() - t0)
  if (!r.ok) return { ok: false, error: r.error, reason: r.reason, ms }
  const buf = new Uint8Array(await r.blob.arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { ok: true, ext: r.extension, mime: r.mimeType, warning: r.warning, ms, bytes: buf.length, w: props.settings.width, h: props.settings.height, fps: props.settings.fps, frames: totalDurationInFrames(props.settings), b64: bin ? btoa(bin) : '' }
}

// Codec slice: transparent probe that calls the renderer directly (no engine guard), to learn which codec/container pairs really keep alpha.
w.__rawAlpha = async (c: Case, container: string, videoCodec: string) => {
  const r = await import('@remotion/web-renderer')
  const props = { ...build(c), transparent: true } as PreviewInputProps
  const cap = await r.canRenderMediaOnWeb({ container, videoCodec, width: 960, height: 540, muted: true, transparent: true } as never)
  try {
    const res = await r.renderMediaOnWeb({
      composition: { id: 'PersonalizationComposition', component: PersonalizationComposition, width: 960, height: 540, fps: 30, durationInFrames: 30, defaultProps: props },
      inputProps: props, container, videoCodec, audioCodec: null, muted: true, transparent: true, licenseKey: 'free-license',
    } as never)
    const blob = await res.getBlob()
    const buf = new Uint8Array(await blob.arrayBuffer())
    let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
    return { ok: true, canRender: cap.canRender, issues: cap.issues.map((i) => i.type), bytes: buf.length, b64: btoa(bin) }
  } catch (e) { return { ok: false, canRender: cap.canRender, issues: cap.issues.map((i) => i.type), error: String((e as Error).message ?? e) } }
}

// Codec slice: the whole path a customer's saved export settings take (normalize -> resolveExportOptions -> exportPersonalizedVideo), plus the support probe the panel shows.
w.__probeSupport = async () => (await import('../../../src/features/personalization/shared/personalization/webExport')).probeWebExportSupport()
w.__exportPrefs = async (c: Case, prefs: Record<string, unknown>) => {
  const { normalizeExportPrefs, resolveExportOptions } = await import('../../../src/features/personalization/shared/personalization/exportPrefs')
  const props = build(c)
  const p = normalizeExportPrefs(prefs)
  const options = resolveExportOptions(p, props.settings)
  const t0 = performance.now()
  const r = await exportPersonalizedVideo({ inputProps: props, ...options } as never)
  const ms = Math.round(performance.now() - t0)
  if (!r.ok) return { ok: false, prefs: p, options, error: r.error, reason: r.reason, ms }
  const buf = new Uint8Array(await r.blob.arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { ok: true, prefs: p, options, ext: r.extension, mime: r.mimeType, warning: r.warning, ms, bytes: buf.length, probe: r.probe ?? null, b64: btoa(bin) }
}

// Codec slice 2: one export (any production option) with an optional cancel (abort signal or cancelActiveExport) at a progress fraction; returns a summary only.
w.__exportRaw = async (c: Case, opts: Record<string, unknown>, cancel?: { atProgress: number; viaCancelFn?: boolean }) => {
  const props = build(c)
  const ac = new AbortController()
  let fired = false
  const t0 = performance.now()
  const r = await exportPersonalizedVideo({ inputProps: props, ...opts, signal: ac.signal, onProgress: (p) => { if (cancel && !fired && p >= cancel.atProgress) { fired = true; if (cancel.viaCancelFn) cancelActiveExport(); else ac.abort() } } } as never)
  const ms = Math.round(performance.now() - t0)
  if (!r.ok) return { ok: false, error: r.error, reason: r.reason, ms, active: isExportActive(), cancelFired: fired }
  const buf = new Uint8Array(await r.blob.arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { ok: true, ext: r.extension, ms, bytes: buf.length, active: isExportActive(), b64: btoa(bin) }
}
