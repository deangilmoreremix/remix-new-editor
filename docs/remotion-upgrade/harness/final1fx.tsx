/** Look > Stylize on REAL VIDEO footage: the live Player (paused on a frame) vs the real MP4 export (exportPersonalizedVideo) of the same project. */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { PersonalizationComposition } from '../../../src/features/personalization/shared/personalization/preview/PersonalizationComposition'
import { createDefaultPreviewSettings, totalDurationInFrames } from '../../../src/features/personalization/shared/personalization/preview/presets'
import { exportPersonalizedVideo } from '../../../src/features/personalization/shared/personalization/webExport'
import type { PreviewInputProps } from '../../../src/features/personalization/shared/personalization/preview/types'

const BRAND = { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null } as never
const w = window as unknown as Record<string, unknown>
const build = (c: { videoUrl: string; look?: unknown; frames?: number }): PreviewInputProps => {
  const base = createDefaultPreviewSettings()
  const settings = { ...base, showEndCard: false, durationInFrames: c.frames ?? 30, fps: 30, look: c.look, layers: base.layers.map((l) => ({ ...l, visible: false })), brandColors: { ...base.brandColors, backgroundDim: 0 } }
  return { videoUrl: c.videoUrl, posterUrl: null, isImageSource: false, audioUrl: null, settings, brand: BRAND } as never
}
let root: ReturnType<typeof createRoot> | null = null
w.__mount = (c: { videoUrl: string; look?: unknown; frame: number }) => new Promise<void>((resolve) => {
  const props = build(c)
  root?.unmount(); document.getElementById('root')!.innerHTML = ''
  const el = document.createElement('div'); el.id = 'stage'; document.getElementById('root')!.appendChild(el)
  root = createRoot(el)
  root.render(<Player component={PersonalizationComposition as never} inputProps={props as never} compositionWidth={props.settings.width} compositionHeight={props.settings.height} fps={30} durationInFrames={totalDurationInFrames(props.settings)} initialFrame={c.frame} style={{ width: 960, aspectRatio: `${props.settings.width}/${props.settings.height}` }} controls={false} acknowledgeRemotionLicense />)
  setTimeout(resolve, 3500)
})
const b64 = async (blob: Blob) => { const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s) }
w.__export = async (c: { videoUrl: string; look?: unknown }) => {
  const props = build(c)
  const t0 = performance.now()
  const r = await exportPersonalizedVideo({ inputProps: props })
  if (!r.ok) return { ok: false, error: r.error, reason: r.reason }
  return { ok: true, ext: r.extension, ms: Math.round(performance.now() - t0), b64: await b64(r.blob), w: props.settings.width, h: props.settings.height }
}
w.__ready = true
