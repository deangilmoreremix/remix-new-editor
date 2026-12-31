/**
 * slice stage2: for every aspect ratio and text layer kind, a layer stored too close to the bottom edge is (1) reported by the production layout check,
 * (2) moved by the production `fitLayerIntoSafeArea` (what "Apply all safe corrections" runs), and (3) drawn by the production composition twice in real
 * Chromium: in the Remotion Player (the live preview, Step 4) and through the export-still path (@remotion/web-renderer). The ink (near-white pixels)
 * of the layer is measured in the exported still and compared with the Player's text rectangles and with the 2% safe margin. Driven by stage2.mjs.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { PersonalizationComposition } from '../../../src/features/personalization/shared/personalization/preview/PersonalizationComposition'
import { createDefaultPreviewSettings, applyLayoutPreset, totalDurationInFrames } from '../../../src/features/personalization/shared/personalization/preview/presets'
import { buildPlacementInput, evaluateLayoutQuality } from '../../../src/features/personalization/shared/personalization/preview/placement'
import { captureCompositionFrame } from '../../../src/features/personalization/shared/personalization/preview/webStill'
import { fitLayerIntoSafeArea, layerBoxMetrics, toStageBox } from '../../../src/features/personalization/shared/personalization/guided/overlayGeometry'
import { DEFAULT_CAPTION_STYLE } from '../../../src/features/personalization/shared/personalization/preview/captions'
import { cleanStudioCaptions } from '../../../src/features/personalization/shared/personalization/captions/studioCaptions'
import { boxOf } from '../../../src/features/personalization/shared/personalization/preview/placement/engine'
import type { PreviewInputProps } from '../../../src/features/personalization/shared/personalization/preview/types'

type Case = { aspect: '16:9' | '9:16' | '1:1' | '4:5' | '4:3' | '21:9'; kind: 'headline' | 'cta' | 'tagline' | 'offer' | 'businessName'; y: number; text: string; typography?: Record<string, unknown>; layout: string }
const LAYOUT: Record<string, string> = { headline: 'special-offer', cta: 'special-offer', offer: 'special-offer', tagline: 'service-promotion', businessName: 'branded-ending' }
const w = window as unknown as Record<string, unknown>

function build(c: Case, patch?: { x?: number; y: number; scale: number }): { props: PreviewInputProps; layerId: string } {
  const brand = { businessName: 'Acme Plumbing', headline: 'Fast repairs', offer: '20% off', cta: 'Call now', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null, tagline: 'Family owned' } as PreviewInputProps['brand']
  let settings = createDefaultPreviewSettings({ aspectRatio: c.aspect, showEndCard: false })
  settings = applyLayoutPreset(settings, (LAYOUT[c.kind] ?? 'special-offer') as never, { businessName: brand.businessName, headline: brand.headline, offer: brand.offer, cta: brand.cta, tagline: brand.tagline } as never)
  let layerId = ''
  settings = { ...settings, layers: settings.layers.map((l) => {
    if (l.kind !== c.kind) return l
    layerId = l.id
    return { ...l, visible: true, text: c.text, y: patch ? patch.y : c.y, ...(patch ? { scale: patch.scale } : {}), typography: { ...(l.typography ?? {}), ...(c.typography ?? {}) }, placementSource: 'manual' as const }
  }) }
  return { props: { videoUrl: null, posterUrl: null, isImageSource: false, audioUrl: null, settings, brand } as PreviewInputProps, layerId }
}

const mountPlayer = (props: PreviewInputProps, playerWidth: number) => new Promise<HTMLElement>((resolve) => {
  const root = document.getElementById('root')!; root.innerHTML = ''
  const el = document.createElement('div'); root.appendChild(el)
  const s = props.settings
  createRoot(el).render(<Player component={PersonalizationComposition as never} inputProps={props as never} compositionWidth={s.width} compositionHeight={s.height} fps={s.fps} durationInFrames={totalDurationInFrames(s)} initialFrame={60} style={{ width: playerWidth, aspectRatio: `${s.width} / ${s.height}` }} />)
  setTimeout(() => resolve((el.querySelector('div[style*="aspect-ratio"]') ?? el.firstElementChild) as HTMLElement), 1500)
})

/** Text rectangles inside the player that belong to the layer: text nodes whose words are all in `words`, in composition px. */
function domBox(player: HTMLElement, words: Set<string>, compW: number) {
  const fr = player.getBoundingClientRect(); const k = compW / fr.width
  const rects: { l: number; r: number; t: number; b: number; fs: number }[] = []
  const walker = document.createTreeWalker(player, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = (n.textContent ?? '').trim(); if (!t) continue
    if (!t.split(/\s+/).every((x) => words.has(x))) continue
    const range = document.createRange(); range.selectNodeContents(n)
    const rs = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0); if (!rs.length) continue
    rects.push({ l: (Math.min(...rs.map((r) => r.left)) - fr.left) * k, r: (Math.max(...rs.map((r) => r.right)) - fr.left) * k, t: (Math.min(...rs.map((r) => r.top)) - fr.top) * k, b: (Math.max(...rs.map((r) => r.bottom)) - fr.top) * k, fs: parseFloat(getComputedStyle(n.parentElement!).fontSize) })
  }
  if (!rects.length) return null
  return { l: Math.min(...rects.map((r) => r.l)), r: Math.max(...rects.map((r) => r.r)), t: Math.min(...rects.map((r) => r.t)), b: Math.max(...rects.map((r) => r.b)), fs: rects[0].fs, n: rects.length }
}

const px = async (props: PreviewInputProps) => {
  const r = await captureCompositionFrame({ inputProps: props, frame: 60 })
  if (!r.ok) throw new Error(String(r.error))
  const bmp = await createImageBitmap(r.blob); const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height
  const ctx = cv.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(bmp, 0, 0)
  return { w: bmp.width, h: bmp.height, d: ctx.getImageData(0, 0, bmp.width, bmp.height).data }
}
/** Ink = near-white pixels inside the layer's text rectangle (+4/+24 px). Footprint = every pixel that changes when the layer is hidden (text, its background pill, shadow, scrim). */
async function inkOf(props: PreviewInputProps, hidden: PreviewInputProps, region: { l: number; r: number; t: number; b: number }) {
  const a = await px(props); const h = await px(hidden)
  const x0 = Math.max(0, Math.floor(region.l - 4)), x1 = Math.min(a.w, Math.ceil(region.r + 4)), y0 = Math.max(0, Math.floor(region.t - 24)), y1 = Math.min(a.h, Math.ceil(region.b + 24))
  let l = 1e9, rr = -1, t = 1e9, b = -1, n = 0
  for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) { const i = (y * a.w + x) * 4; if (Math.min(a.d[i], a.d[i + 1], a.d[i + 2]) >= 225 && Math.min(h.d[i], h.d[i + 1], h.d[i + 2]) < 225) { n += 1; if (x < l) l = x; if (x > rr) rr = x; if (y < t) t = y; if (y > b) b = y } }
  let fl = 1e9, fr = -1, ft = 1e9, fb = -1, fn = 0
  for (let y = 0; y < a.h; y += 1) for (let x = 0; x < a.w; x += 1) { const i = (y * a.w + x) * 4; if (Math.abs(a.d[i] - h.d[i]) + Math.abs(a.d[i + 1] - h.d[i + 1]) + Math.abs(a.d[i + 2] - h.d[i + 2]) > 90) { fn += 1; if (x < fl) fl = x; if (x > fr) fr = x; if (y < ft) ft = y; if (y > fb) fb = y } }
  return { frame: [a.w, a.h], ink: n ? { l, r: rr + 1, t, b: b + 1 } : null, inkPixels: n, footprint: fn ? { l: fl, r: fr + 1, t: ft, b: fb + 1 } : null, footprintPixels: fn }
}

w.__run = async (c: Case) => {
  const words = new Set(c.text.split(/\s+/))
  const before = build(c); const s = before.props.settings
  const layer = s.layers.find((l) => l.id === before.layerId)!
  const quality = (props: PreviewInputProps) => evaluateLayoutQuality(buildPlacementInput({ settings: props.settings, brand: props.brand })).issues.filter((i) => i.layerId === before.layerId).map((i) => ({ code: i.code, message: i.message, fixable: i.fixable }))
  const metrics = (props: PreviewInputProps) => { const l = props.settings.layers.find((x) => x.id === before.layerId)!; const m = layerBoxMetrics(l, s.width, s.height, resolved || undefined, props.settings.brandFonts); return { left: m.leftPx, top: m.topPx, right: m.leftPx + m.widthPx, bottom: m.topPx + m.heightPx, fs: m.fontSizePx, y: l.y, scale: l.scale } }
  // the text the layout check and "Apply all safe corrections" use for the layer (the hook passes the placement input's resolved text)
  const resolved = buildPlacementInput({ settings: s, brand: before.props.brand }).layers.find((x) => x.layer.id === before.layerId)!.text
  const fitted = fitLayerIntoSafeArea(layer, s.width, s.height, resolved || undefined, s.brandFonts)
  const after = fitted ? build(c, fitted) : before
  const out: Record<string, unknown> = { case: c, frame: [s.width, s.height], issuesBefore: quality(before.props), fitted, issuesAfter: quality(after.props), boxBefore: metrics(before.props), boxAfter: metrics(after.props) }
  for (const [name, p] of [['before', before], ['after', after]] as const) {
    const pl = await mountPlayer(p.props, 960)
    const dom = domBox(pl, words, s.width)
    out[`${name}Dom`] = dom
    // the editor stage box for the same layer (what the Overlays stage draws), at a 911.33 px wide stage
    const lay = p.props.settings.layers.find((x) => x.id === p.layerId)!
    out[`${name}Stage`] = toStageBox(lay, s.width, s.height, 911.33, resolved || undefined, p.props.settings.brandFonts)
    const hid = { ...p.props, settings: { ...p.props.settings, layers: p.props.settings.layers.map((x) => (x.id === p.layerId ? { ...x, visible: false } : x)) } } as PreviewInputProps
    out[`${name}Export`] = dom ? await inkOf(p.props, hid, dom) : { error: 'no dom text found' }
  }
  out.safeMarginPx = [0.02 * s.width, 0.02 * s.height]
  return out
}
w.__dbg = (c: Case, ys: number[]) => { const b = build(c); const s = b.props.settings; const l = s.layers.find((x) => x.id === b.layerId)!; return ys.map((y) => { const bx = boxOf(l, c.text, l.x, y, s.width, s.height, undefined, s.brandFonts); const m = layerBoxMetrics({ ...l, y }, s.width, s.height, c.text, s.brandFonts); return { y, boxOf: bx, ink: [m.inkLeftPx, m.inkWidthPx], left: m.leftPx, top: m.topPx, w: m.widthPx, h: m.heightPx, bleedX: m.bleedXPx, bleedY: m.bleedYPx, fs: m.fontSizePx } }) }
w.__gate = (c: Case) => { const b = build(c); const s = b.props.settings; const input = buildPlacementInput({ settings: s, brand: b.props.brand }); const pl = input.layers.find((x) => x.layer.id === b.layerId)!; return { text: pl.text, role: pl.role, layerText: pl.layer.text, y: pl.layer.y, box: boxOf(pl.layer, pl.text, pl.layer.x, pl.layer.y, input.width, input.height, pl.imageAspect, input.brandFonts), w: input.width, h: input.height, bleedPx: pl.bleedPx } }
type CapCase = { aspect: Case['aspect']; kind: 'plain' | 'studio'; text: string; positionY?: number; box?: boolean; maxLines?: number }
w.__runCaption = async (c: CapCase) => {
  let settings = createDefaultPreviewSettings({ aspectRatio: c.aspect, showEndCard: false })
  const brand = { businessName: 'Acme Plumbing', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null, tagline: '' } as PreviewInputProps['brand']
  settings = { ...settings, layers: settings.layers.map((l) => ({ ...l, visible: false })) }
  if (c.kind === 'plain') {
    const style = { ...DEFAULT_CAPTION_STYLE, position: 'bottom' as const, ...(c.positionY !== undefined ? { positionY: c.positionY } : {}), ...(c.box ? { box: true } : {}), ...(c.maxLines ? { maxLines: c.maxLines } : {}) }
    settings = { ...settings, captions: { enabled: true, style, cues: [{ id: 'c1', start: 0, end: 6, text: c.text }] } as never }
  } else {
    const words = c.text.split(' ')
    const ps = [{ startMs: 0, durationMs: 6000, tokens: words.map((t, i) => ({ text: (i ? ' ' : '') + t, fromMs: i * 400, toMs: i * 400 + 400 })) }]
    const studio = cleanStudioCaptions({ pages: ps, style: { fontSize: 7, position: 'bottom', ...(c.positionY !== undefined ? { positionY: c.positionY } : {}) } })
    settings = { ...settings, captions: { enabled: true, style: { ...DEFAULT_CAPTION_STYLE }, cues: [], studio } as never }
  }
  const props = { videoUrl: null, posterUrl: null, isImageSource: false, audioUrl: null, settings, brand } as PreviewInputProps
  const hidden = { ...props, settings: { ...settings, captions: { ...settings.captions!, enabled: false } } } as PreviewInputProps
  const player = await mountPlayer(props, 960)
  const fr = player.getBoundingClientRect(); const k = settings.width / fr.width
  const words = new Set(c.text.split(/\s+/))
  const dom = domBox(player, words, settings.width)
  const exp = await inkOf(props, hidden, dom ?? { l: 0, r: settings.width, t: 0, b: settings.height })
  return { case: c, frame: [settings.width, settings.height], dom, export: exp, safeMarginPx: [0.02 * settings.width, 0.02 * settings.height], k }
}
w.__ready = true
