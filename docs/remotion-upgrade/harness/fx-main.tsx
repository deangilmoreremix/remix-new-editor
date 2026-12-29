/**
 * fx harness (Phases 10-12): mounts technique probes and the PRODUCTION composition, in the page (= live preview) and through the
 * production export paths (renderStillOnWeb / captureCompositionFrame / exportPersonalizedVideo), so a script can compare them.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { renderStillOnWeb } from '@remotion/web-renderer'
import { PersonalizationComposition } from '../../../src/features/personalization/shared/personalization/preview/PersonalizationComposition'
import { applyLayoutPreset, createDefaultPreviewSettings, totalDurationInFrames } from '../../../src/features/personalization/shared/personalization/preview/presets'
import { captureCompositionFrame } from '../../../src/features/personalization/shared/personalization/preview/webStill'
import { exportPersonalizedVideo } from '../../../src/features/personalization/shared/personalization/webExport'
import type { PreviewInputProps } from '../../../src/features/personalization/shared/personalization/preview/types'
import { PROBES } from './fx-probes'
import { LOTTIE_SAMPLES } from '../../../src/features/personalization/shared/personalization/preview/lottieSamples'
import { validateLottieJson } from '../../../src/features/personalization/shared/personalization/preview/lottie'

const w = window as unknown as Record<string, unknown>
const b64 = async (blob: Blob) => {
  const buf = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(bin)
}

// ── technique probes ────────────────────────────────────────────────────────────────────────────────────────
w.__probeIds = PROBES.map((p) => ({ id: p.id, label: p.label, group: p.group, baseline: p.baseline ?? 'neutral' }))
let probeRoot: ReturnType<typeof createRoot> | null = null
w.__probeMount = (id: string) => new Promise<void>((resolve) => {
  const p = PROBES.find((x) => x.id === id)!
  const host = document.getElementById('root')!
  probeRoot?.unmount()
  host.innerHTML = ''
  const el = document.createElement('div')
  el.id = 'probe'
  host.appendChild(el)
  probeRoot = createRoot(el)
  // The preview of a probe is the Player itself (the same Remotion runtime the editor uses).
  const C = p.Component
  probeRoot.render(<Player component={C as never} compositionWidth={640} compositionHeight={360} fps={30} durationInFrames={60} initialFrame={p.frame ?? 0} style={{ width: 640, height: 360 }} controls={false} acknowledgeRemotionLicense />)
  setTimeout(resolve, 900)
})
w.__probeExport = async (id: string) => {
  const p = PROBES.find((x) => x.id === id)!
  try {
    const r = await renderStillOnWeb({ composition: { id: `probe-${id}`, component: p.Component as never, width: 640, height: 360, fps: 30, durationInFrames: 60, defaultProps: {} }, frame: p.frame ?? 0, inputProps: {}, imageFormat: 'png' } as never)
    return { ok: true, png: await b64(await (r as { blob: () => Promise<Blob> }).blob()) }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

// ── product composition with a settings patch ───────────────────────────────────────────────────────────────
const svg = (wd: number, h: number, inner: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${wd}" height="${h}">${inner}</svg>`)}`
/** 1920x1080 source picture with real colour content (gradient, primaries, skin tone, gray ramp), standing in for footage. */
export const SOURCE = svg(1920, 1080, `<defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#1e3a8a"/><stop offset=".35" stop-color="#059669"/><stop offset=".7" stop-color="#eab308"/><stop offset="1" stop-color="#dc2626"/></linearGradient><linearGradient id="r"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect width="1920" height="1080" fill="url(#g)"/><rect x="90" y="90" width="300" height="300" fill="#f00"/><rect x="450" y="90" width="300" height="300" fill="#0f0"/><rect x="810" y="90" width="300" height="300" fill="#00f"/><rect x="1170" y="90" width="300" height="300" fill="#e0ac69"/><rect x="90" y="480" width="1380" height="120" fill="url(#r)"/>`)
const PRODUCT = svg(600, 600, '<rect width="600" height="600" rx="40" fill="#2563eb"/><circle cx="300" cy="300" r="170" fill="#fde047"/><text x="50%" y="56%" font-size="90" font-family="sans-serif" font-weight="700" fill="#111" text-anchor="middle">ITEM</text>')

export interface FxSpec {
  aspect?: '16:9' | '9:16' | '1:1' | '4:5'
  frame?: number
  /** Deep-merged onto the settings. */
  settings?: Record<string, unknown>
  /** Per layer kind/id patch. */
  layerPatch?: Record<string, Record<string, unknown>>
  brand?: Partial<PreviewInputProps['brand']>
  layout?: string
}
export function buildFx(spec: FxSpec): PreviewInputProps {
  const brand = { businessName: 'Acme', headline: 'Fast roofing', offer: '', cta: 'Call now', phone: '', website: '', logoUrl: null, productUrl: PRODUCT, serviceUrl: null, tagline: '', ...(spec.brand ?? {}) } as PreviewInputProps['brand']
  let settings = createDefaultPreviewSettings({ aspectRatio: spec.aspect ?? '16:9', showEndCard: false })
  settings = applyLayoutPreset(settings, (spec.layout ?? 'product-showcase') as never, { businessName: brand.businessName, headline: brand.headline, offer: brand.offer, cta: brand.cta, tagline: brand.tagline } as never)
  settings = { ...settings, ...(spec.settings ?? {}) } as typeof settings
  if (spec.layerPatch) settings = { ...settings, layers: settings.layers.map((l) => ({ ...l, ...(spec.layerPatch![l.kind] ?? spec.layerPatch![l.id] ?? {}) })) }
  return { videoUrl: null, posterUrl: SOURCE, isImageSource: true, audioUrl: null, settings, brand }
}
w.__fxMount = (spec: FxSpec) => new Promise<void>((resolve) => {
  const props = buildFx(spec)
  const s = props.settings
  const host = document.getElementById('root')!
  probeRoot?.unmount(); probeRoot = null
  host.innerHTML = ''
  const el = document.createElement('div'); el.id = 'stage'; host.appendChild(el)
  probeRoot = createRoot(el)
  probeRoot.render(<Player component={PersonalizationComposition as never} inputProps={props as never} compositionWidth={s.width} compositionHeight={s.height} fps={s.fps} durationInFrames={totalDurationInFrames(s)} initialFrame={spec.frame ?? 60} style={{ width: 960, aspectRatio: `${s.width}/${s.height}` }} controls={false} acknowledgeRemotionLicense />)
  setTimeout(resolve, 1800)
})
w.__fxCapture = async (spec: FxSpec) => {
  const props = buildFx(spec)
  const r = await captureCompositionFrame({ inputProps: props, frame: spec.frame ?? 60 })
  if (!r.ok) return { ok: false, error: r.error }
  return { ok: true, width: r.width, height: r.height, png: await b64(r.blob) }
}
w.__fxExportVideo = async (spec: FxSpec) => {
  const props = buildFx(spec)
  const t0 = performance.now()
  const r = await exportPersonalizedVideo({ inputProps: props, ...((spec as { exportOpts?: object }).exportOpts ?? {}) })
  const ms = Math.round(performance.now() - t0)
  if (!r.ok) return { ok: false, error: r.error, reason: r.reason, ms }
  return { ok: true, ext: r.extension, ms, frames: totalDurationInFrames(props.settings), fps: props.settings.fps, w: props.settings.width, h: props.settings.height, b64: await b64(r.blob) }
}
w.__validateLottie = (d: unknown) => { const r = validateLottieJson(d); return r.ok ? { ok: true, meta: r.meta } : { ok: false, error: r.error } }
w.__lottieSamples = () => LOTTIE_SAMPLES.map((x) => ({ name: x.name, data: x.build() }))
w.__ready = true
