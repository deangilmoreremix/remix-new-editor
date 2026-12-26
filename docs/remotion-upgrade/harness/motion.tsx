/**
 * Real-browser harness for the motion / transition checks. Mounts the PRODUCTION composition in the production Remotion Player (the
 * live preview, at the composition's native pixel size) and exposes the production export-still path (`captureCompositionFrame`,
 * @remotion/web-renderer) so a script can compare the two frame by frame.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { PersonalizationComposition } from '../../../src/features/personalization/shared/personalization/preview/PersonalizationComposition'
import { createDefaultPreviewSettings, applyDesignTemplate, totalDurationInFrames } from '../../../src/features/personalization/shared/personalization/preview/presets'
import { captureCompositionFrame } from '../../../src/features/personalization/shared/personalization/preview/webStill'
import { exportPersonalizedVideo } from '../../../src/features/personalization/shared/personalization/webExport'
import { listRemotionDesignTemplates } from '../../../src/features/personalization/shared/personalization/templates'
import { DEFAULT_CAPTION_STYLE } from '../../../src/features/personalization/shared/personalization/preview/captions'
import type { PreviewInputProps, PreviewLayer } from '../../../src/features/personalization/shared/personalization/preview/types'

type Case = {
  id?: string
  aspect?: '16:9' | '9:16' | '1:1' | '4:5'
  text?: string
  /** Patch for the headline layer. */
  layer?: Partial<PreviewLayer>
  /** Hide the headline (the reference image for diffing). */
  hide?: boolean
  frame: number
  intro?: string | null
  outro?: string | null
  sceneTransition?: unknown
  videoUrl?: string | null
  durationInFrames?: number
  /** Animate this layer kind (e.g. 'logo') instead of the headline; it gets an SVG picture. */
  kind?: string
  /** Plain captions with this caption animation instead of a layer (hidden = captions off). */
  caption?: { animation: string; text?: string; words?: boolean }
}

function build(c: Case): PreviewInputProps {
  const brand = { businessName: '', headline: c.text ?? 'Same-day repairs you can trust', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null, tagline: '' } as PreviewInputProps['brand']
  let settings = createDefaultPreviewSettings({ aspectRatio: c.aspect ?? '16:9', showEndCard: false })
  if (c.durationInFrames) settings = { ...settings, durationInFrames: c.durationInFrames }
  // Only the headline is drawn, so a still with it and a still without it differ by exactly that layer's pixels.
  settings = {
    ...settings,
    layers: settings.layers.map((l) => (l.kind === 'headline'
      ? { ...l, visible: !c.hide, startFrame: 0, animationDelay: 0, ...(c.layer ?? {}) }
      : { ...l, visible: false })),
  }
  if (c.kind && c.kind !== 'headline') {
    const svg = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300"><rect width="600" height="300" rx="30" fill="#e11d48"/><circle cx="150" cy="150" r="90" fill="#fff"/><rect x="290" y="90" width="260" height="120" fill="#facc15"/></svg>')}`
    ;(brand as unknown as Record<string, unknown>)[c.kind === 'logo' ? 'logoUrl' : c.kind === 'productImage' ? 'productUrl' : 'serviceUrl'] = svg
    settings = { ...settings, layers: settings.layers.map((l) => (l.kind === c.kind ? { ...l, visible: !c.hide, startFrame: 0, animationDelay: 0, ...(c.layer ?? {}) } : { ...l, visible: false })) }
  }
  if (c.caption) {
    settings = { ...settings, layers: settings.layers.map((l) => ({ ...l, visible: false })) }
    const text = c.caption.text ?? 'We fix heating and cooling the same day'
    const toks = text.split(' ')
    const words = c.caption.words === false ? undefined : toks.map((t, i) => ({ text: (i ? ' ' : '') + t, startMs: i * 450, endMs: i * 450 + 450 }))
    settings = { ...settings, captions: { enabled: !c.hide, style: { ...DEFAULT_CAPTION_STYLE, position: 'middle' as const, animation: c.caption.animation as never }, cues: [{ id: 'c1', start: 0, end: 5, text, ...(words ? { words } : {}) }] } as never }
  }
  for (const [slot, id] of [['intro', c.intro], ['outro', c.outro]] as const) {
    if (id) settings = applyDesignTemplate(settings, id, { businessName: 'Acme Roofing', headline: 'Welcome', offer: '', cta: '', tagline: '' } as never, slot)
  }
  if (c.sceneTransition) settings = { ...settings, sceneTransition: c.sceneTransition as never }
  return { videoUrl: c.videoUrl ?? null, posterUrl: null, isImageSource: false, audioUrl: null, settings, brand }
}

const w = window as unknown as Record<string, unknown>
let root: ReturnType<typeof createRoot> | null = null
w.__mount = (c: Case) => new Promise<{ width: number; height: number; frames: number }>((resolve) => {
  const props = build(c)
  const s = props.settings
  root?.unmount()
  document.getElementById('root')!.innerHTML = ''
  const el = document.createElement('div'); el.id = 'stage'; document.getElementById('root')!.appendChild(el)
  root = createRoot(el)
  root.render(
    <Player component={PersonalizationComposition as never} inputProps={props as never} compositionWidth={s.width} compositionHeight={s.height} fps={s.fps} durationInFrames={totalDurationInFrames(s)} initialFrame={c.frame} style={{ width: s.width, height: s.height }} controls={false} acknowledgeRemotionLicense />,
  )
  setTimeout(() => resolve({ width: s.width, height: s.height, frames: totalDurationInFrames(s) }), 1200)
})
w.__capture = async (c: Case) => {
  const props = build(c)
  const r = await captureCompositionFrame({ inputProps: props, frame: c.frame })
  if (!r.ok) return { ok: false, error: r.error }
  const buf = new Uint8Array(await r.blob.arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { ok: true, width: r.width, height: r.height, png: btoa(bin) }
}
w.__exportVideo = async (c: Case) => {
  const props = build(c)
  const r = await exportPersonalizedVideo({ inputProps: props })
  if (!r.ok) return { ok: false, error: r.error, reason: r.reason }
  const buf = new Uint8Array(await r.blob.arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  const s = props.settings
  return { ok: true, ext: r.extension, w: s.width, h: s.height, fps: s.fps, frames: totalDurationInFrames(s), b64: btoa(bin) }
}
w.__designs = (category: string) => listRemotionDesignTemplates().filter((d) => d.category === category).map((d) => ({ id: d.id, role: d.role ?? 'overlay', dur: d.sceneDurationInFrames ?? d.animation?.durationInFrames ?? 60, canExport: (d.capabilities as { exportable?: boolean; web?: boolean } | undefined) }))
w.__scenes = () => listRemotionDesignTemplates().filter((d) => d.role === 'scene').map((d) => ({ id: d.id, category: d.category, dur: d.sceneDurationInFrames }))
w.__textRects = () => {
  const units = [...document.querySelectorAll('#stage [data-testid="motion-unit"], #stage [data-testid="entrance-word"]')].map((e) => e.textContent)
  const lines = [...document.querySelectorAll('#stage [data-testid="text-line"]')].map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, text: e.textContent } })
  return { units, lines }
}
w.__ready = true
