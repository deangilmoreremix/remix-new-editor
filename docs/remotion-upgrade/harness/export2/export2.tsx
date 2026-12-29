/**
 * Slice export2 harness: real exports through the PRODUCTION `exportPersonalizedVideo` with the same option resolution the Export
 * settings use (`resolveExportOptions(prefs, settings)`), at chosen frame rate / aspect / format / quality / library animations.
 */
import { createDefaultPreviewSettings, applyLayoutPreset, totalDurationInFrames } from '../../../../src/features/personalization/shared/personalization/preview/presets'
import { convertFrameRate } from '../../../../src/features/personalization/shared/personalization/preview/fpsRetime'
import { exportPersonalizedVideo } from '../../../../src/features/personalization/shared/personalization/webExport'
import { resolveExportOptions, normalizeExportPrefs } from '../../../../src/features/personalization/shared/personalization/exportPrefs'
import { captureCompositionFrame } from '../../../../src/features/personalization/shared/personalization/preview/webStill'
import type { PreviewInputProps } from '../../../../src/features/personalization/shared/personalization/preview/types'

export type Spec = {
  id: string
  headline?: string
  aspect?: '16:9' | '9:16' | '1:1' | '4:5' | '4:3' | '21:9'
  fps?: number            // converted from 30 with convertFrameRate (what the Export settings do)
  seconds?: number        // clip length at 30 fps before the conversion
  videoUrl?: string | null
  prefs?: { resolution?: string; format?: string; quality?: string }
  patch?: Record<string, unknown>
  layerPatch?: Record<string, object>
  libraryAnimations?: Array<{ id: string; blockId: string; title: string; startFrame: number; durationInFrames: number; props: Record<string, never>; placement?: string }>
  frame?: number          // when set: capture one still at this frame instead of a video
  still?: boolean
}

function build(c: Spec): PreviewInputProps {
  const brand = { businessName: 'Smith & Sons Plumbing', headline: (c.headline ?? "Same-day repairs you can trust"), offer: '20% off this week', cta: 'Book online today', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null, tagline: '' } as PreviewInputProps['brand']
  let settings = createDefaultPreviewSettings({ aspectRatio: c.aspect ?? '16:9', showEndCard: false })
  settings = applyLayoutPreset(settings, 'business-introduction' as never, { businessName: brand.businessName, headline: brand.headline, offer: brand.offer, cta: brand.cta, tagline: brand.tagline } as never)
  if (c.layerPatch) settings = { ...settings, layers: settings.layers.map((l) => ({ ...l, ...(c.layerPatch![l.kind] ?? {}) })) }
  if (c.seconds) settings = { ...settings, durationInFrames: Math.round(c.seconds * settings.fps) }
  if (c.patch) settings = { ...settings, ...c.patch } as typeof settings
  if (c.libraryAnimations) settings = { ...settings, libraryAnimations: c.libraryAnimations as never }
  if (c.fps && c.fps !== settings.fps) settings = convertFrameRate(settings, c.fps)
  return { videoUrl: c.videoUrl ?? null, posterUrl: null, isImageSource: false, audioUrl: null, settings, brand }
}

const w = window as unknown as Record<string, unknown>
const b64 = async (blob: Blob) => {
  const buf = new Uint8Array(await blob.arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { b64: btoa(bin), bytes: buf.length }
}
w.__build = (c: Spec) => { const p = build(c); return { fps: p.settings.fps, durationInFrames: p.settings.durationInFrames, total: totalDurationInFrames(p.settings), width: p.settings.width, height: p.settings.height } }
w.__run = async (c: Spec) => {
  const props = build(c)
  const prefs = normalizeExportPrefs(c.prefs ?? {})
  const opts = resolveExportOptions(prefs, props.settings)
  let peak = 0
  const mem = () => { const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory; if (m) peak = Math.max(peak, m.usedJSHeapSize) }
  const timer = setInterval(mem, 250)
  const t0 = performance.now()
  try {
    if (c.still) {
      const r = await captureCompositionFrame({ inputProps: props, frame: c.frame ?? 60, scale: opts.scale ?? 1 })
      if (!r.ok) return { ok: false, error: r.error }
      return { ok: true, ext: 'png', ms: Math.round(performance.now() - t0), ...(await b64(r.blob)), w: r.width, h: r.height }
    }
    const r = await exportPersonalizedVideo({ inputProps: props, ...opts })
    const ms = Math.round(performance.now() - t0)
    mem()
    if (!r.ok) return { ok: false, error: r.error, reason: r.reason, ms }
    const out = await b64(r.blob)
    return { ok: true, ext: r.extension, mime: r.mimeType, warning: r.warning, ms, peakHeapMB: Math.round(peak / 1048576), opts, fps: props.settings.fps, durationInFrames: props.settings.durationInFrames, total: totalDurationInFrames(props.settings), compW: props.settings.width, compH: props.settings.height, ...out }
  } finally { clearInterval(timer) }
}
w.__ready = true
