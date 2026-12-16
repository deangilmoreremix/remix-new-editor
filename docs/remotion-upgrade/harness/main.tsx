/**
 * Real-browser harness for the personalization text pipeline. Mounts the PRODUCTION `PersonalizationComposition` in the production
 * Remotion `Player` (the live preview) and exposes `captureCompositionFrame` (the production export-still path, @remotion/web-renderer)
 * so a script can compare what the preview draws to what the export draws, and measure real text boxes against the frame.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { PersonalizationComposition } from '../../../src/features/personalization/shared/personalization/preview/PersonalizationComposition'
import { createDefaultPreviewSettings, applyLayoutPreset, totalDurationInFrames } from '../../../src/features/personalization/shared/personalization/preview/presets'
import { captureCompositionFrame } from '../../../src/features/personalization/shared/personalization/preview/webStill'
import * as TL from '../../../src/features/personalization/shared/personalization/preview/textLayout'
import * as PR from '../../../src/features/personalization/shared/personalization/preview/presets'
import { recommendPlacement, buildPlacementInput } from '../../../src/features/personalization/shared/personalization/preview/placement'
import { DEFAULT_CAPTION_STYLE } from '../../../src/features/personalization/shared/personalization/preview/captions'
import { plainCaptionBand } from '../../../src/features/personalization/shared/personalization/captions/captionReflow'
import type { PreviewInputProps } from '../../../src/features/personalization/shared/personalization/preview/types'

type Case = { id: string; aspect: '16:9' | '9:16' | '1:1' | '4:5'; brand: Partial<PreviewInputProps['brand']>; layout?: string; layerPatch?: Record<string, object>; endCard?: boolean; frame?: number; reflow?: boolean; captions?: 'plain' | 'plain-pinned' }

function build(c: Case): PreviewInputProps {
  const brand = { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null, tagline: '', ...c.brand } as PreviewInputProps['brand']
  let settings = createDefaultPreviewSettings({ aspectRatio: c.aspect, showEndCard: c.endCard ?? false })
  if (c.layout) settings = applyLayoutPreset(settings, c.layout as never, { businessName: brand.businessName, headline: brand.headline, offer: brand.offer, cta: brand.cta, tagline: brand.tagline } as never)
  if (c.layerPatch) settings = { ...settings, layers: settings.layers.map((l) => ({ ...l, ...(c.layerPatch![l.kind] ?? {}) })) }
  if (c.captions) {
    const style = { ...DEFAULT_CAPTION_STYLE, position: 'bottom' as const, ...(c.captions === 'plain-pinned' ? { keepClear: false as const } : {}) }
    settings = { ...settings, captions: { enabled: true, style, cues: [{ id: 'c1', start: 0, end: 6, text: 'We fix heating and cooling the same day you call us' }] } as never }
  }
  if (c.reflow) {
    // What the editor does on load: run the placement engine (which ends with the text-reflow pass) and apply its moves.
    const r = recommendPlacement(buildPlacementInput({ settings, brand }))
    const by = new Map(r.proposals.filter((p) => p.moved).map((p) => [p.layerId, p]))
    settings = { ...settings, layers: settings.layers.map((l) => { const p = by.get(l.id); return p ? { ...l, x: p.x, y: p.y, scale: p.scale, placementSource: 'recommended' as const } : l }) }
  }
  return { videoUrl: null, posterUrl: null, isImageSource: false, audioUrl: null, settings, brand }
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
    <Player component={PersonalizationComposition as never} inputProps={props as never} compositionWidth={s.width} compositionHeight={s.height} fps={s.fps} durationInFrames={totalDurationInFrames(s)} initialFrame={frame} style={{ width: 960, aspectRatio: `${s.width}/${s.height}` }} controls={false} acknowledgeRemotionLicense />,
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
w.__capband = (c: Case) => { const p = build(c); const cs = p.settings.captions!; const b = plainCaptionBand(cs, p.settings.width, p.settings.height); return b }
w.__tl = TL
w.__pr = PR

w.__ready = true
