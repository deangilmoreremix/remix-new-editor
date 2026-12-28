/**
 * Real-browser harness for the business-layout slice (slice `biz`). Mounts the PRODUCTION PersonalizationComposition in the production
 * Remotion Player (preview), renders it through the production export-still path (@remotion/web-renderer, `captureCompositionFrame`)
 * and measures real DOM geometry, so a script can assert text stays in frame, has no raw tokens and does not overlap.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { PersonalizationComposition } from '../../../../src/features/personalization/shared/personalization/preview/PersonalizationComposition'
import { createDefaultPreviewSettings, applyLayoutPreset, totalDurationInFrames } from '../../../../src/features/personalization/shared/personalization/preview/presets'
import * as PL from '../../../../src/features/personalization/shared/personalization/preview/placement'
import { captureCompositionFrame } from '../../../../src/features/personalization/shared/personalization/preview/webStill'
import type { PreviewInputProps } from '../../../../src/features/personalization/shared/personalization/preview/types'

type Shape = 'wide' | 'extreme-wide' | 'tall' | 'extreme-tall' | 'square' | 'transparent' | 'none'
type Pic = 'landscape' | 'portrait' | 'none'
export type BizCase = {
  id: string; aspect: '16:9' | '9:16' | '1:1' | '4:5'; layout: string
  brand: Partial<PreviewInputProps['brand']> & { tagline?: string }
  logo: Shape; product: Pic; frame: number; endCard?: boolean
}
const DIMS: Record<Shape, [number, number]> = { wide: [600, 200], 'extreme-wide': [1200, 100], tall: [200, 600], 'extreme-tall': [100, 800], square: [400, 400], transparent: [500, 300], none: [0, 0] }
const PIC: Record<Exclude<Pic, 'none'>, [number, number]> = { landscape: [800, 600], portrait: [600, 800] }
const svg = (w: number, h: number, body: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`
const logoSvg = (s: Shape) => {
  const [w, h] = DIMS[s]
  if (s === 'transparent') return svg(w, h, `<circle cx="${w / 2}" cy="${h / 2}" r="${h / 2 - 12}" fill="none" stroke="#e11d48" stroke-width="22"/><text x="50%" y="58%" font-size="${h / 3}" font-family="sans-serif" font-weight="800" fill="#e11d48" text-anchor="middle">LOGO</text>`)
  return svg(w, h, `<rect width="${w}" height="${h}" rx="${Math.min(w, h) / 8}" fill="#e11d48"/><text x="50%" y="55%" font-size="${Math.min(w, h) / 3}" font-family="sans-serif" font-weight="800" fill="#fff" text-anchor="middle">LOGO</text>`)
}
const picSvg = (p: Exclude<Pic, 'none'>) => { const [w, h] = PIC[p]; return svg(w, h, `<rect width="${w}" height="${h}" fill="#2563eb"/><circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 3}" fill="#93c5fd"/><text x="50%" y="${h - 40}" font-size="48" font-family="sans-serif" font-weight="700" fill="#fff" text-anchor="middle">PRODUCT</text>`) }
/** A neutral mid-tone "footage" still: a dark-to-mid gradient with a bright shape so contrast varies across the frame. */
const poster = (w: number, h: number) => svg(w, h, `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1e293b"/><stop offset="1" stop-color="#64748b"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${w * 0.5}" cy="${h * 0.45}" r="${Math.min(w, h) * 0.18}" fill="#cbd5e1"/>`)

function build(c: BizCase): PreviewInputProps {
  const logoUrl = c.logo === 'none' ? null : logoSvg(c.logo)
  const productUrl = c.product === 'none' ? null : picSvg(c.product)
  const brand = { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl, productUrl, serviceUrl: productUrl, ...c.brand } as PreviewInputProps['brand']
  let settings = createDefaultPreviewSettings({ aspectRatio: c.aspect, showEndCard: true })
  settings = applyLayoutPreset(settings, c.layout as never, { businessName: brand.businessName, headline: brand.headline, offer: brand.offer, cta: brand.cta, tagline: (c.brand as { tagline?: string }).tagline ?? '' } as never)
  const hints: Record<string, { aspect: number; hasTransparency?: boolean }> = {}
  const aspects: Record<string, number> = {}
  if (logoUrl) { const [w, h] = DIMS[c.logo]; hints[logoUrl] = { aspect: w / h, ...(c.logo === 'transparent' ? { hasTransparency: true } : {}) }; aspects[logoUrl] = w / h }
  if (productUrl && c.product !== 'none') { const [w, h] = PIC[c.product]; hints[productUrl] = { aspect: w / h }; aspects[productUrl] = w / h }
  settings = { ...settings, imageHints: hints as never }
  // What the editor does on load: run the placement engine (ends with the text-reflow pass) and apply its moves.
  const moves = PL.reflowCollisions(PL.buildPlacementInput({ settings, brand, imageAspects: aspects }))
  const by = new Map(moves.filter((p) => p.moved).map((p) => [p.layerId, p]))
  settings = { ...settings, layers: settings.layers.map((l) => { const p = by.get(l.id); return p ? { ...l, x: p.x, y: p.y, scale: p.scale, placementSource: 'recommended' as const } : l }) }
  return { videoUrl: null, posterUrl: poster(settings.width, settings.height), isImageSource: true, audioUrl: null, settings, brand }
}
const frameOf = (c: BizCase, s: PreviewInputProps['settings']) => (c.frame === 999 ? totalDurationInFrames(s) - 8 : c.frame)

const w = window as unknown as Record<string, unknown>
w.__mount = (c: BizCase) => new Promise<void>((resolve) => {
  const props = build(c)
  const s = props.settings
  w.__lastProps = props
  document.getElementById('root')!.innerHTML = ''
  const el = document.createElement('div'); document.getElementById('root')!.appendChild(el)
  createRoot(el).render(<Player component={PersonalizationComposition as never} inputProps={props as never} compositionWidth={s.width} compositionHeight={s.height} fps={s.fps} durationInFrames={totalDurationInFrames(s)} initialFrame={frameOf(c, s)} style={{ width: 960, aspectRatio: `${s.width}/${s.height}` }} controls={false} acknowledgeRemotionLicense />)
  setTimeout(resolve, 1600)
})
w.__capture = async (c: BizCase) => {
  const props = build(c)
  const r = await captureCompositionFrame({ inputProps: props, frame: frameOf(c, props.settings) })
  if (!r.ok) return { ok: false, error: r.error }
  const buf = new Uint8Array(await r.blob.arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { ok: true, width: r.width, height: r.height, png: btoa(bin) }
}
/** Layout-quality verdict (score + issue codes) of the layout as built, when the build has the detectors. */
w.__quality = (c: BizCase) => {
  const props = build(c)
  const s = props.settings
  const aspects: Record<string, number> = {}
  for (const [u, h] of Object.entries((s.imageHints ?? {}) as Record<string, { aspect?: number }>)) if (h.aspect) aspects[u] = h.aspect
  const input = PL.buildPlacementInput({ settings: s, brand: props.brand, imageAspects: aspects })
  const P = PL as unknown as Record<string, (...a: unknown[]) => unknown>
  let report = PL.evaluateLayoutQuality(input) as { issues: { code: string; severity: string; layerId?: string }[]; score?: number }
  if (P.detectLayoutIssues && P.withLayoutQa) report = P.withLayoutQa(report, P.detectLayoutIssues(input, { glyphProbe: P.canvasGlyphProbe })) as typeof report
  return { score: report.score ?? null, issues: report.issues.map((i) => `${i.severity}:${i.code}:${i.layerId ?? ''}`) }
}
w.__PL = PL
w.__ready = true
