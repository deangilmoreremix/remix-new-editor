/**
 * Real-browser harness for slice `media`: multilingual text (Phase 4) and media layers (Phase 13). Mounts the PRODUCTION
 * PersonalizationComposition in the production Player (preview), renders it through the production export paths (still:
 * captureCompositionFrame, video: exportPersonalizedVideo) and measures real DOM geometry plus a canvas glyph probe.
 */
import { registerLocalVideo } from '../../../../src/features/personalization/shared/personalization/preview/localVideoFiles'
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { PersonalizationComposition } from '../../../../src/features/personalization/shared/personalization/preview/PersonalizationComposition'
import { createDefaultPreviewSettings, applyLayoutPreset, totalDurationInFrames, toBox } from '../../../../src/features/personalization/shared/personalization/preview/presets'
import { captureCompositionFrame } from '../../../../src/features/personalization/shared/personalization/preview/webStill'
import { exportPersonalizedVideo } from '../../../../src/features/personalization/shared/personalization/webExport'
import type { PreviewInputProps } from '../../../../src/features/personalization/shared/personalization/preview/types'

export type MlCase = {
  id: string; aspect: '16:9' | '9:16'; kind: 'headline' | 'businessName' | 'cta'; text: string; align?: string; frame?: number
  /** Extra settings merged into the project (media cases). */
  patch?: Record<string, unknown>
  /** Per-layer-kind overrides. */
  layerPatch?: Record<string, Record<string, unknown>>
  brand?: Partial<PreviewInputProps['brand']>
  hideText?: boolean
  /** No darkening layer over the footage (so decoded pixel values equal the source's). */
  noDim?: boolean
  layout?: string
  videoUrl?: string | null
  posterUrl?: string | null
  isImageSource?: boolean
  hints?: Record<string, unknown>
  /** Final-file scale (0.25..1) for the second pass, like the 720p export. */
  exportScale?: number
}
const svg = (w: number, h: number, body: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`
const flat = (w: number, h: number) => svg(w, h, `<rect width="${w}" height="${h}" fill="#101820"/>`)
const HIDE = { businessName: { visible: false }, offer: { visible: false }, cta: { visible: false }, tagline: { visible: false }, logo: { visible: false }, productImage: { visible: false }, serviceImage: { visible: false }, headline: { visible: false } }
const PLACE: Record<string, Record<string, unknown>> = {
  headline: { visible: true, color: '#ffffff', x: 0.5, y: 0.3, scale: 0.09, textAlign: 'center' },
  businessName: { visible: true, color: '#ffffff', x: 0.5, y: 0.3, scale: 0.07 },
  cta: { visible: true, x: 0.5, y: 0.3, scale: 0.06 },
}
function build(c: MlCase): PreviewInputProps {
  const brand = { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null, tagline: '', ...(c.brand ?? {}) } as PreviewInputProps['brand']
  if (!c.hideText) (brand as Record<string, unknown>)[c.kind] = c.text
  let settings = createDefaultPreviewSettings({ aspectRatio: c.aspect, showEndCard: false })
  if (!c.patch?.layers) settings = applyLayoutPreset(settings, (c.layout ?? (c.kind === 'businessName' ? 'business-introduction' : 'special-offer')) as never, { businessName: brand.businessName, headline: brand.headline, offer: brand.offer, cta: brand.cta, tagline: brand.tagline } as never)
  settings = { ...settings, layers: settings.layers.map((l) => ({ ...l, ...(HIDE as Record<string, object>)[l.kind], ...(!c.hideText && l.kind === c.kind ? { ...PLACE[c.kind], ...(c.align ? { textAlign: c.align } : {}) } : {}), ...(c.layerPatch?.[l.kind] ?? {}) })) }
  if (c.noDim) settings = { ...settings, brandColors: { ...settings.brandColors, backgroundDim: 0 } }
  if (c.patch) settings = { ...settings, ...c.patch } as typeof settings
  if (c.hints) settings = { ...settings, imageHints: { ...(settings.imageHints ?? {}), ...c.hints } as never }
  const isImg = c.isImageSource ?? !c.videoUrl
  return { videoUrl: c.videoUrl ?? null, posterUrl: c.posterUrl === undefined ? flat(settings.width, settings.height) : c.posterUrl, isImageSource: isImg, audioUrl: null, settings, brand }
}
const frameOf = (c: MlCase) => c.frame ?? 45
const w = window as unknown as Record<string, unknown>
w.__mount = (c: MlCase) => new Promise<void>((resolve) => {
  const props = build(c)
  const s = props.settings
  w.__lastProps = props
  document.getElementById('root')!.innerHTML = ''
  const el = document.createElement('div'); document.getElementById('root')!.appendChild(el)
  createRoot(el).render(<Player component={PersonalizationComposition as never} inputProps={props as never} compositionWidth={s.width} compositionHeight={s.height} fps={s.fps} durationInFrames={totalDurationInFrames(s)} initialFrame={frameOf(c)} style={{ width: 960, aspectRatio: `${s.width}/${s.height}` }} controls={false} acknowledgeRemotionLicense />)
  setTimeout(resolve, 1800)
})
const b64 = (buf: Uint8Array) => { let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(bin) }
w.__capture = async (c: MlCase) => {
  const props = build(c)
  const r = await captureCompositionFrame({ inputProps: props, frame: frameOf(c) })
  if (!r.ok) return { ok: false, error: r.error }
  return { ok: true, width: r.width, height: r.height, png: b64(new Uint8Array(await r.blob.arrayBuffer())) }
}
/** Picture-in-picture from a local file, as the panel does it: the File is remembered next to its object URL. */
w.__localVideo = async (src: string) => registerLocalVideo(new File([await (await fetch(src)).blob()], 'presenter.mp4', { type: 'video/mp4' }))
w.__exportVideo = async (c: MlCase) => {
  const props = build(c)
  const t0 = performance.now()
  const r = await exportPersonalizedVideo({ inputProps: props, ...(c.exportScale ? { scale: c.exportScale } : {}) })
  const ms = Math.round(performance.now() - t0)
  if (!r.ok) return { ok: false, error: r.error, reason: r.reason, ms }
  const buf = new Uint8Array(await r.blob.arrayBuffer())
  return { ok: true, ext: r.extension, ms, bytes: buf.length, w: props.settings.width, h: props.settings.height, fps: props.settings.fps, frames: totalDurationInFrames(props.settings), b64: b64(buf) }
}
/** Geometry of the drawn text lines (composition px), the layout box, and a glyph probe of the drawn cluster set. */
w.__measure = (c: MlCase) => {
  const props = (w.__lastProps as PreviewInputProps)
  const s = props.settings
  const player = [...document.querySelectorAll('#root div')].find((d) => (d as HTMLElement).getBoundingClientRect().width >= 900 && (d as HTMLElement).style.aspectRatio) as HTMLElement
  const fr = player.getBoundingClientRect()
  const k = s.width / fr.width
  const rel = (r: DOMRect) => ({ left: (r.left - fr.left) * k, top: (r.top - fr.top) * k, right: (r.right - fr.left) * k, bottom: (r.bottom - fr.top) * k })
  const els = [...player.querySelectorAll('[data-testid="text-line"]')] as HTMLElement[]
  const lines = els.map((e) => { const rg = document.createRange(); rg.selectNodeContents(e); const cs = getComputedStyle(e); return { ...rel(rg.getBoundingClientRect()), row: rel(e.getBoundingClientRect()), text: e.textContent ?? '', fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, direction: cs.direction, textAlign: cs.textAlign } })
  const layer = s.layers.find((l) => l.kind === c.kind)!
  const box = toBox(layer, s.width, s.height, props.brand[c.kind as 'headline'])
  return { comp: { w: s.width, h: s.height }, lines, box }
}
/** Canvas glyph probe: does the font stack draw each grapheme cluster as something other than blank / .notdef? */
w.__glyphProbe = (family: string, weight: string, texts: string[]) => {
  const px = 64
  const cv = document.createElement('canvas'); cv.width = px * 6; cv.height = px * 2
  const ctx = cv.getContext('2d', { willReadFrequently: true })!
  const draw = (t: string) => { ctx.clearRect(0, 0, cv.width, cv.height); ctx.font = `${weight} ${px}px ${family}`; ctx.fillStyle = '#000'; ctx.textBaseline = 'alphabetic'; ctx.fillText(t, 8, px * 1.3); return ctx.getImageData(0, 0, cv.width, cv.height).data }
  const sig = (d: Uint8ClampedArray) => { let h = 0, ink = 0; for (let i = 3; i < d.length; i += 4) { if (d[i] > 0) { ink++; h = (h * 31 + d[i] + (i >> 2)) | 0 } } return { h, ink } }
  const refs = ['\u{10FFFF}', '￿', '\u{E0080}'].map((t) => sig(draw(t)))
  const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  const out: Array<{ cluster: string; cps: string; ink: number; tofu: boolean; blank: boolean }> = []
  const seen = new Set<string>()
  for (const t of texts) for (const { segment } of seg.segment(t)) {
    if (/^\s+$/u.test(segment) || seen.has(segment)) continue
    seen.add(segment)
    // Format controls (ZWJ, ZWNJ, bidi marks) legitimately draw nothing.
    if (/^[\p{Cf}]+$/u.test(segment)) continue
    const sg = sig(draw(segment))
    const same = refs.some((r) => r.h === sg.h && r.ink === sg.ink)
    out.push({ cluster: segment, cps: [...segment].map((ch) => ch.codePointAt(0)!.toString(16)).join(' '), ink: sg.ink, tofu: same, blank: sg.ink === 0 })
  }
  return { refs, probed: out }
}
w.__ready = true
