/**
 * Template + contact data + output size -> a DesignProject for the existing designer renderer (renderProject).
 * Preview and export therefore use the same drawing code, and the result stays fully editable in the designer.
 * Pure: no DOM, no canvas. Text is measured with the `measure` you pass (a canvas measureText in the browser).
 */
import {
  addLayer, contrastRatio, createProject, fontString, makeImageLayer, makeShapeLayer, makeTextLayer, textLayout,
  type DesignProject, type ImageLayer, type Layer, type Measure, type ShapeLayer, type TextLayer,
} from '../model'
import { clampText, pickWording, scrubTokens, type ThumbData } from './data'
import { type AnimationKind, type FontStyle, type Slot, type ThumbTemplate } from './templates'
import { pulsed, scrolled } from './annotationMotion'
import { LOOKS, type LookCtx, type R, type Zone } from './looks'

export interface OutputFormat { id: string; label: string; width: number; height: number; usage: string }
export const OUTPUT_FORMATS: OutputFormat[] = [
  { id: 'landscape-hd', label: 'Landscape HD', width: 1280, height: 720, usage: 'Video thumbnails' },
  { id: 'full-hd', label: 'Full HD', width: 1920, height: 1080, usage: 'High-resolution downloads' },
  { id: 'email', label: 'Email', width: 600, height: 338, usage: 'Personalized video emails' },
  { id: 'email-small', label: 'Small email', width: 480, height: 270, usage: 'Optimized email delivery' },
  { id: 'square', label: 'Square', width: 1080, height: 1080, usage: 'Social media' },
  { id: 'portrait', label: 'Portrait', width: 1080, height: 1920, usage: 'Reels, Shorts and Stories' },
  { id: 'social-preview', label: 'Social preview', width: 1200, height: 630, usage: 'Landing page sharing' },
  { id: 'portrait-social', label: 'Portrait social', width: 1080, height: 1350, usage: 'Social feed' },
]

/** Each display face falls back to a common one until its file has loaded (see templateFonts.ts). */
const FONTS: Record<FontStyle, string> = {
  impact: '"SV Anton", Impact, Haettenschweiler, "Arial Narrow Bold", sans-serif',
  serif: '"SV DM Serif", Georgia, "Times New Roman", serif',
  sans: 'Inter, system-ui, "Segoe UI", Arial, sans-serif',
  hand: '"SV Caveat", "Segoe Script", "Bradley Hand", "Comic Sans MS", cursive',
  marker: '"SV Marker", "Marker Felt", "Comic Sans MS", cursive',
}
/** A brand font name is only used when it is a plain family name (it ends up in a canvas font string). */
const brandFamily = (name: string) => (/^[\w \-]{2,40}$/.test(name) ? `"${name}"` : '')

/** Rough width when no canvas is available (tests, workers without OffscreenCanvas). */
export const heuristicMeasure: Measure = (text, font) => {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16)
  const bold = /\b(800|900|bold)\b/.test(font) ? 0.58 : 0.52
  return Array.from(text).reduce((w, ch) => w + (/[ᄀ-￿]/.test(ch) ? size : size * bold), 0)
}

export interface CompileOptions {
  width: number
  height: number
  measure?: Measure
  /** Natural sizes of the pictures, keyed by URL. Unknown pictures are assumed to be 16:9 (screenshot, photo) or square. */
  assetSizes?: Record<string, { w: number; h: number }>
  /** Draw labelled stand-ins for pictures the contact does not have. Only for template previews; never for exports. */
  placeholders?: boolean
  /** Hide the play button (e.g. a GIF draws its own animated one). */
  noPlayButton?: boolean
  /** Words the user wrote themselves (already filled in for this contact). They replace the template's own wording. */
  headline?: string
  subtitle?: string
}
export interface Compiled {
  project: DesignProject
  text: { headline: string; subtitle: string; badge: string }
  used: Slot[]
  missing: Slot[]
  animation: AnimationKind | null
  /** Layers that carry each slot (for replace-image tools and the animation). */
  slotLayers: Partial<Record<Slot, string>>
  /** The layer ids of the play button (circle + triangle). */
  playLayers: string[]
}

const isLight = (hex: string) => (contrastRatio(hex, '#ffffff') ?? 21) < 3
const shade = (hex: string, amt: number) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!m) return hex
  const n = parseInt(m[1], 16)
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt * 255)))
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => c(v).toString(16).padStart(2, '0')).join('')}`
}
const hexRgb = (h: string): [number, number, number] | null => { const m = /^#([0-9a-f]{6})$/i.exec(expand(h)); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
const mix = (a: string, b: string, t: number): string => {
  const x = hexRgb(a), y = hexRgb(b)
  if (!x || !y) return a
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`
}
const rgba = (hex: string, a: number): string => { const x = hexRgb(hex); return x ? `rgba(${x[0]},${x[1]},${x[2]},${a})` : hex }
const R_ = (x: number, y: number, w: number, h: number): R => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) })
const expand = (h: string) => (/^#[0-9a-f]{3}$/i.test(h) ? `#${h.slice(1).split('').map((c) => c + c).join('')}` : h)


/** Shrinks the font until the wrapped text fits the box; shortens the words only as a last resort. */
export function fitText(layer: TextLayer, measure: Measure, minSize: number): TextLayer {
  let l = layer
  const fits = (t: TextLayer) => { const lay = textLayout(t, measure); return lay.height <= t.h + 0.5 && lay.widest <= t.w - (t.box ? t.box.padding * 2 : 0) + 0.5 }
  while (!fits(l) && l.fontSize > minSize) l = { ...l, fontSize: Math.max(minSize, Math.floor(l.fontSize * 0.92)), strokeWidth: l.strokeWidth ? Math.max(1, Math.round(l.fontSize * 0.07)) : 0 }
  let text = l.text
  while (!fits(l) && Array.from(text).length > 6) { text = clampText(text, Math.floor(Array.from(text).length * 0.85)); l = { ...l, text } }
  return l
}

export function compileThumbnail(tpl: ThumbTemplate, d: ThumbData, o: CompileOptions): Compiled {
  const measure = o.measure ?? heuristicMeasure
  const W = o.width, H = o.height
  const tall = H / W > 0.9
  const brand = d.brandColor ? expand(d.brandColor) : ''
  // The template keeps its own look; a contact's brand colour tints it and supplies the accent when it reads well.
  const second = d.secondaryColor ? expand(d.secondaryColor) : ''
  // The second brand colour tints the far end of the background, so two colours show instead of one colour twice.
  // The shared navy house look is a neutral ground, so a contact's brand colour takes over more of it than it does on a template with its own colours.
  const tint = tpl.palette.from.toLowerCase() === '#0b1736' ? 0.7 : 0.42
  let from = brand ? mix(tpl.palette.from, brand, tint) : tpl.palette.from
  let to = second ? mix(tpl.palette.to, second, tint) : brand ? mix(tpl.palette.to, brand, tint) : tpl.palette.to
  // A template is either a dark design (white text, light accent) or a light one (dark text). A brand colour must not turn one into the other:
  // a bright yellow would leave a mid-tone background where neither text colour reads. So the tinted background is pushed back to the
  // template's side (darker or lighter) until its text colour has a contrast of 4.5:1 on the middle of it.
  const light = brand || second ? isLight(tpl.palette.from) && isLight(tpl.palette.to) : isLight(from) && isLight(to)
  const ink = light ? '#0f172a' : '#ffffff'
  if (brand || second) {
    for (let k = 0; k < 10 && (contrastRatio(ink, mix(from, to, 0.5)) ?? 21) < 4.5; k++) {
      from = mix(from, light ? '#ffffff' : '#000000', 0.12); to = mix(to, light ? '#ffffff' : '#000000', 0.12)
    }
  }
  const brandAccentOk = !!brand && (contrastRatio(brand, from) ?? 0) >= 3 && !isLight(brand)
  const rawAccent = d.accentColor ? expand(d.accentColor) : brandAccentOk ? mix(brand, '#ffffff', 0.18) : tpl.palette.accent
  // A brand's accent colour is used only when it can be read on both ends of the background; otherwise the template's own accent, and failing that the text colour.
  // Designs without a brand are left exactly as they were.
  const readsOnBackground = (col: string) => Math.min(contrastRatio(col, from) ?? 0, contrastRatio(col, to) ?? 0) >= 3
  const accent = brand || d.accentColor ? [rawAccent, tpl.palette.accent].find(readsOnBackground) ?? ink : rawAccent
  const fonts: Record<'display' | 'serif' | 'sans' | 'hand' | 'marker', string> = { display: FONTS.impact, serif: FONTS.serif, sans: FONTS.sans, hand: FONTS.hand, marker: FONTS.marker }
  const family = [brandFamily(d.brandFont), FONTS[tpl.font]].filter(Boolean).join(', ')
  /** The uploaded brand font leads every text stack, so text is fitted with the face that is finally drawn. */
  const withBrand = (f: string) => [brandFamily(d.brandFont), f].filter(Boolean).join(', ')

  let project = createProject(W, H, { mode: 'gradient', from, to, angle: tall ? 90 : 35, color: from })
  const used: Slot[] = []
  const missing: Slot[] = []
  const slotLayers: Partial<Record<Slot, string>> = {}
  const playLayers: string[] = []
  const add = (l: Layer) => { project = addLayer(project, l); return l }

  // ---- pictures for each slot (only what the contact really has)
  const photoFor = (): string => {
    const order = tpl.industries.includes('ecommerce') ? [d.productUrls, d.photoUrls, d.serviceUrls] : tpl.industries.some((i) => i === 'beauty' || i === 'fitness') ? [d.serviceUrls, d.photoUrls, d.productUrls] : [d.photoUrls, d.productUrls, d.serviceUrls]
    return order.map((a) => a[0]).find(Boolean) ?? ''
  }
  const srcs: Record<Slot, string> = { screenshot: d.screenshotUrl, presenter: d.presenterUrl, logo: d.logoUrl, photo: photoFor(), contact: d.contactPhotoUrl, before: d.beforeUrl, after: d.afterUrl, qr: d.qrUrl }
  const size = (src: string, fallback: [number, number]) => o.assetSizes?.[src] ?? { w: fallback[0], h: fallback[1] }
  const fallbackSize: Record<Slot, [number, number]> = { screenshot: [1600, 1000], presenter: [800, 1000], logo: [400, 400], photo: [1600, 1067], contact: [600, 600], before: [1600, 900], after: [1600, 900], qr: [400, 400] }
  const has = (s: Slot) => !!srcs[s]
  const want = (s: Slot) => (tpl.needs.includes(s) ? (has(s) ? (used.includes(s) || used.push(s), true) : (missing.includes(s) || missing.push(s), false)) : has(s))
  const slotName: Record<Slot, string> = { screenshot: 'Website screenshot', presenter: 'Presenter', logo: 'Logo', photo: 'Photo', contact: 'Contact photo', before: 'Before', after: 'After', qr: 'QR code' }
  /** What a preview stand-in says (designer previews only, never exported). */
  const slotHint: Record<Slot, string> = { screenshot: 'Add a website picture', presenter: 'Add a presenter photo', logo: 'Add a logo', photo: 'Add a photo', contact: 'Add a contact photo', before: 'Add a before picture', after: 'Add an after picture', qr: 'Add a QR code' }

  const m = Math.round(W * 0.05)
  // looks whose words are written inside the artwork (cards, bubbles, boards) have no text column to leave room for,
  // so on a tall canvas they get a bigger stage in the middle instead of a small one at the top over an empty page
  const embedded = ['personal-greeting', 'follow-up', 'thank-you', 'linkedin-profile', 'meeting-invite'].includes(tpl.look)
  const stageH = tall ? Math.round(embedded ? Math.min(H * 0.62, W * 0.7) : Math.min(H * 0.5, W * 0.66)) : H
  const S: R = tall ? { x: 0, y: Math.round(embedded ? (H - stageH) * 0.45 : H * 0.045), w: W, h: stageH } : { x: 0, y: 0, w: W, h: H }

  const shapeBase = (shape: 'rect' | 'circle' | 'badge' | 'burst', r: R & { rotation?: number }, ov: Partial<ShapeLayer>): ShapeLayer => {
    const base = makeShapeLayer(project, shape)
    return { ...base, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h), rotation: r.rotation ?? 0, fill: 'rgba(0,0,0,0)', stroke: 'rgba(0,0,0,0)', strokeWidth: 0, ...ov } as ShapeLayer
  }
  const rect = (r: R & { rotation?: number }, ov: Partial<ShapeLayer> = {}) => add(shapeBase('rect', r, { name: 'Shape', ...ov })) as ShapeLayer
  const disc = (cx: number, cy: number, dia: number, ov: Partial<ShapeLayer> = {}) => add(shapeBase('circle', { x: cx - dia / 2, y: cy - dia / 2, w: dia, h: dia }, { name: 'Circle', ...ov })) as ShapeLayer
  const burst = (cx: number, cy: number, dia: number, ov: Partial<ShapeLayer> = {}) => add(shapeBase('burst', { x: cx - dia / 2, y: cy - dia / 2, w: dia, h: dia, rotation: ov.rotation ?? 0 }, { name: 'Burst', ...ov })) as ShapeLayer

  const placeholder = (slot: Slot, r: R & { rotation?: number }, round = false) => {
    add(shapeBase(round ? 'circle' : 'rect', r, { name: `${slotName[slot]} (preview)`, fill: 'rgba(15,23,42,0.45)', stroke: 'rgba(255,255,255,0.7)', strokeWidth: Math.max(2, Math.round(H * 0.004)) }))
    const t = makeTextLayer(project, 'subtitle', slotHint[slot])
    const lh = Math.min(H * 0.06, r.h * 0.3)
    add(fitText({ ...t, x: r.x, y: round ? r.y + r.h / 2 - lh / 2 : r.y + H * 0.015, w: r.w, h: lh, align: 'center', fontSize: Math.round(lh * 0.6), color: '#ffffff', fontWeight: 600, fontFamily: FONTS.sans }, measure, 8))
  }
  const place = (slot: Slot, url: string, r: R & { rotation?: number }, opts: Partial<ImageLayer>, name?: string): ImageLayer | null => {
    const s = size(url, fallbackSize[slot])
    const base = makeImageLayer(project, url, s.w, s.h, slot === 'logo' ? 'logo' : slot === 'presenter' ? 'subject' : slot === 'screenshot' ? 'screenshot' : 'photo')
    const layer = add({ ...base, ...r, rotation: r.rotation ?? 0, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h), fit: slot === 'logo' ? 'contain' : 'cover', ...(name ? { name } : {}), ...opts }) as ImageLayer
    return layer
  }
  const pic = (slot: Slot, r: R & { rotation?: number }, opts: Partial<ImageLayer> = {}): ImageLayer | null => {
    if (!has(slot)) {
      if (o.placeholders && tpl.needs.includes(slot)) placeholder(slot, r, opts.mask === 'circle')
      return null
    }
    const layer = place(slot, srcs[slot], r, opts)
    if (layer && !slotLayers[slot]) slotLayers[slot] = layer.id
    return layer
  }
  const picUrl = (url: string, r: R & { rotation?: number }, opts: Partial<ImageLayer> = {}, name?: string) => place('photo', url, r, opts, name)

  // ---- text
  // A card built around a picture the contact does not have (QR code, before and after) says something honest instead: its bare wording.
  const bare = !!tpl.bare && !o.placeholders && (tpl.look === 'qr-card' ? !has('qr') : !has('before') && !has('after'))
  const headline = o.headline?.trim() ? scrubTokens(clampText(o.headline.trim(), 90)) : pickWording(bare ? tpl.bare!.headlines : tpl.headlines, d)
  const subtitle = o.subtitle !== undefined && o.headline?.trim() ? scrubTokens(clampText(o.subtitle.trim(), 90)) : pickWording(bare ? tpl.bare!.subtitles : tpl.subtitles, d)
  const badge = tpl.badge ?? ''
  const label = (value: string, r: R & { rotation?: number }, ov: Partial<TextLayer> & { size?: number; font?: 'display' | 'serif' | 'sans' | 'hand' | 'marker'; min?: number } = {}): TextLayer | null => {
    if (!value) return null
    const { size: sz, font, min, ...rest } = ov
    const base = makeTextLayer(project, 'subtitle', value)
    const fs = sz ?? Math.round(H * 0.058)
    const layer = fitText({
      ...base, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h), rotation: r.rotation ?? 0, text: value,
      fontFamily: withBrand(fonts[font ?? 'sans']), fontSize: fs, color: ink, align: 'left', fontWeight: font === 'display' || font === 'serif' || font === 'marker' ? 400 : 700, strokeWidth: 0, shadow: null, ...rest,
    } as TextLayer, measure, Math.round((min ?? 10) * (H / 720)))
    add(layer)
    return layer
  }
  const stdText = (kind: 'headline' | 'subtitle', value: string, r: R, extra: Partial<TextLayer> & { size?: number; font?: 'display' | 'serif' | 'sans' | 'hand' | 'marker' } = {}, min = 12): TextLayer | null => {
    if (!value || r.w <= 0 || r.h <= 0) return null
    const { size: sz, font, ...rest } = extra
    const base = makeTextLayer(project, kind, value)
    const size0 = sz ?? Math.round(H * (kind === 'headline' ? (tall ? 0.075 : 0.12) : tall ? 0.04 : 0.058))
    const layer = fitText({
      ...base, ...r, text: value, fontFamily: font ? withBrand(fonts[font]) : kind === 'headline' ? family : withBrand(FONTS.sans), fontSize: size0, color: ink, align: 'left',
      strokeColor: light ? '#ffffff' : '#000000', strokeWidth: kind === 'headline' && !light && tpl.font === 'sans' ? Math.max(2, Math.round(size0 * 0.05)) : 0,
      shadow: kind === 'headline' ? { color: 'rgba(0,0,0,0.5)', blur: Math.round(size0 * 0.12), offsetX: 0, offsetY: Math.round(size0 * 0.05) } : null,
      fontWeight: kind === 'headline' ? (tpl.font === 'impact' || tpl.font === 'serif' || tpl.font === 'marker' ? 400 : tpl.font === 'hand' ? 700 : 800) : 600, ...rest,
    } as TextLayer, measure, Math.round(min * (H / 720)))
    add(layer)
    return layer
  }
  const pill = (text: string, r: R & { rotation?: number }, fill = accent, labelColor?: string) => {
    if (!text) return
    // grow the pill to the label (at the renderer's 0.5 x height font) so short pills never clip their text
    const need = measure(text, `800 ${Math.round(r.h * 0.5)}px Inter, system-ui, sans-serif`) + r.h * 0.9
    const wide = Math.max(r.w, Math.min(need, W * 0.5))
    // a pill on the right half grows to the left, so it never runs off the edge
    const px = r.x + r.w / 2 > W / 2 ? r.x - (wide - r.w) : r.x
    const pr = shapeBase('badge', { ...r, x: px, w: wide }, { label: text, fill, labelColor: labelColor ?? (isLight(fill) ? '#111827' : '#ffffff'), name: 'Badge' })
    add(pr)
  }
  const play = (cx: number, cy: number, dia: number, style: 'dark' | 'accent' | 'glass' = 'dark') => {
    if (o.noPlayButton) return
    const fill = style === 'accent' ? accent : style === 'glass' ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.62)'
    const c = add(shapeBase('circle', { x: cx - dia / 2, y: cy - dia / 2, w: dia, h: dia }, { fill, stroke: style === 'accent' ? 'rgba(0,0,0,0)' : '#ffffff', strokeWidth: style === 'accent' ? 0 : Math.max(3, Math.round(dia * 0.06)), name: 'Play button', shadow: { color: 'rgba(0,0,0,0.4)', blur: Math.round(dia * 0.2), offsetX: 0, offsetY: Math.round(dia * 0.06) } }))
    const tri = add({ ...makeTextLayer(project, 'subtitle', '▶'), x: cx - dia / 2 + dia * 0.06, y: cy - dia * 0.3, w: dia, h: dia * 0.6, align: 'center', fontSize: Math.round(dia * 0.42), color: style === 'accent' ? '#111827' : '#ffffff', fontWeight: 700, name: 'Play icon', fontFamily: FONTS.sans })
    playLayers.push(c.id, tri.id)
  }
  const logo = (r: R, lo: { plate?: boolean } = {}) => {
    if (!has('logo')) { if (o.placeholders && tpl.needs.includes('logo')) placeholder('logo', r); return }
    const pad = lo.plate ? Math.round(r.h * 0.12) : 0
    const asp = (() => { const k = o.assetSizes?.[d.logoUrl]; return k && k.h > 0 ? k.w / k.h : 1 })()
    // the plate is only as wide as the logo needs, so a square logo is not lost on a wide white bar
    const pw = lo.plate ? Math.min(r.w, Math.round((r.h - pad * 2) * asp + pad * 2)) : r.w
    const box = R_(r.x, r.y, pw, r.h)
    if (lo.plate) rect(box, { fill: 'rgba(255,255,255,0.94)', radius: 0.2, shadow: { color: 'rgba(0,0,0,0.3)', blur: Math.round(r.h * 0.3), offsetX: 0, offsetY: Math.round(r.h * 0.1) }, name: 'Logo plate' })
    const l = pic('logo', R_(box.x + pad, box.y + pad, box.w - pad * 2, box.h - pad * 2), { fit: 'contain' })
    if (l && !slotLayers.logo) slotLayers.logo = l.id
  }
  const duration = d.durationSeconds && d.durationSeconds > 0 ? `${Math.floor(d.durationSeconds / 60)}:${String(Math.floor(d.durationSeconds % 60)).padStart(2, '0')}` : ''
  const durationBadge = () => {
    if (!duration) return
    const w = Math.round(W * 0.1), h = Math.round(H * (tall ? 0.04 : 0.07))
    const b = makeShapeLayer(project, 'badge')
    add({ ...b, x: W - w - Math.round(W * 0.03), y: H - h - Math.round(H * 0.035), w, h, label: duration, fill: 'rgba(0,0,0,0.78)', stroke: 'rgba(0,0,0,0)', strokeWidth: 0, name: 'Duration' })
  }

  /** Co-branded thumbnails carry the sender's logo as a small plate in the chosen corner (bottom left unless set), over everything else. */
  const coBrandBadge = () => {
    const url = d.coLogoUrl
    if (!url) return
    const k = o.assetSizes?.[url]
    const asp = k && k.h > 0 ? k.w / k.h : 1
    const h = Math.round(H * (tall ? 0.05 : 0.085)), pad = Math.round(h * 0.14)
    const w = Math.max(h, Math.min(Math.round(h * asp), Math.round(W * 0.22)))
    const bw = w + pad * 2, bh = h + pad * 2, mx = Math.round(W * 0.03), my = Math.round(H * 0.035)
    const pos = d.coLogoPos ?? 'bottom-left'
    const durH = duration && pos === 'bottom-right' ? Math.round(H * (tall ? 0.04 : 0.07)) + Math.round(H * 0.015) : 0
    const box = R_(pos.endsWith('right') ? W - bw - mx : mx, pos.startsWith('top') ? my : H - bh - my - durH, bw, bh)
    rect(box, { fill: 'rgba(255,255,255,0.94)', radius: 0.2, shadow: { color: 'rgba(0,0,0,0.3)', blur: Math.round(h * 0.3), offsetX: 0, offsetY: Math.round(h * 0.1) }, name: 'Sender logo plate' })
    const s = size(url, fallbackSize.logo)
    const base = makeImageLayer(project, url, s.w, s.h, 'logo')
    add({ ...base, x: box.x + pad, y: box.y + pad, w, h, rotation: 0, fit: 'contain', name: 'Sender logo' } as ImageLayer)
  }

  // ---- mockups
  /**
   * The inside of a device or browser when the contact has no website picture. Never a blank box and never an invented page:
   * the brand colours with the business name (real data) and quiet placeholder bars. Previews draw the labelled stand-in instead.
   */
  const brandPage = (r: R & { rotation?: number }, withName: boolean, radius = 0) => {
    rect(r, { fill: from, gradient: { from: shade(from, 0.03), to, angle: 35 }, radius, name: 'Brand page' })
    if (withName && d.businessName) label(d.businessName, { ...R_(r.x + r.w * 0.08, r.y + r.h * 0.08, r.w * 0.84, r.h * 0.24), rotation: r.rotation ?? 0 }, { font: 'display', size: Math.round(r.h * 0.17), min: 8, strokeWidth: 0, shadow: null, name: 'Business name' })
    rect({ ...R_(r.x + r.w * 0.08, r.y + r.h * 0.8, r.w * 0.5, Math.max(3, r.h * 0.035)), rotation: r.rotation ?? 0 }, { fill: rgba(ink, 0.22), radius: 0.5, name: 'Page line' })
    rect({ ...R_(r.x + r.w * 0.08, r.y + r.h * 0.88, r.w * 0.34, Math.max(3, r.h * 0.035)), rotation: r.rotation ?? 0 }, { fill: accent, radius: 0.5, name: 'Page accent' })
  }
  const grp = (cx: number, cy: number, deg: number) => (r: R): R & { rotation: number } => {
    const a = (deg * Math.PI) / 180
    const rx = r.x + r.w / 2 - cx, ry = r.y + r.h / 2 - cy
    return { x: cx + rx * Math.cos(a) - ry * Math.sin(a) - r.w / 2, y: cy + rx * Math.sin(a) + ry * Math.cos(a) - r.h / 2, w: r.w, h: r.h, rotation: deg }
  }
  const shotAspect = () => { const k = o.assetSizes?.[d.screenshotUrl]; return k && k.w > 0 && k.h > 0 ? Math.max(0.7, Math.min(2.0, k.w / k.h)) : 1.6 }
  const shotShadow = (k: number, h: number) => ({ color: 'rgba(0,0,0,0.45)', blur: Math.round(h * 0.08 * k), offsetX: 0, offsetY: Math.round(h * 0.04 * k) })
  const browser = (box: R, deg: number, bo: { dark?: boolean; focusTop?: boolean } = {}) => {
    const asp = shotAspect()
    // size the window to the screenshot's own shape, then fit it in the box
    let ww = box.w
    const mk = (w: number) => { const bar = Math.round(w * 0.05), pad = Math.round(w * 0.012); return { bar, pad, h: bar + Math.round((w - pad * 2) / asp) + pad } }
    let g = mk(ww)
    if (g.h > box.h) { ww = Math.floor((ww * box.h) / g.h); g = mk(ww) }
    const outer: R = R_(box.x + (box.w - ww) / 2, box.y + (box.h - g.h) / 2, ww, g.h)
    const T = grp(outer.x + outer.w / 2, outer.y + outer.h / 2, deg)
    const dark = !!bo.dark
    rect(T(outer), { fill: dark ? '#0f172a' : '#ffffff', radius: 0.02 * (outer.w / outer.h), shadow: shotShadow(1, outer.h), name: 'Browser window' })
    rect(T(R_(outer.x, outer.y, outer.w, g.bar)), { fill: dark ? '#1e293b' : '#e2e8f0', radius: 0.5, name: 'Browser bar' })
    rect(T(R_(outer.x, outer.y + g.bar * 0.5, outer.w, g.bar * 0.5)), { fill: dark ? '#1e293b' : '#e2e8f0', name: 'Browser bar' })
    ;['#ef4444', '#f59e0b', '#22c55e'].forEach((col, i) => add(shapeBase('circle', T(R_(outer.x + g.bar * (0.5 + i * 0.5) - g.bar * 0.14, outer.y + g.bar * 0.36, g.bar * 0.28, g.bar * 0.28)), { fill: col, name: 'Window dot' })))
    const urlBox = R_(outer.x + g.bar * 2.3, outer.y + g.bar * 0.18, outer.w * 0.58, g.bar * 0.64)
    rect(T(urlBox), { fill: dark ? '#0f172a' : '#ffffff', radius: 0.5, name: 'Address bar' })
    if (d.domain) label(d.domain, T(R_(urlBox.x + g.bar * 0.3, urlBox.y + g.bar * 0.1, urlBox.w - g.bar * 0.5, urlBox.h * 0.8)), { size: Math.round(g.bar * 0.34), color: dark ? '#94a3b8' : '#475569', font: 'sans', fontWeight: 600, min: 6 })
    const screen: R = R_(outer.x + g.pad, outer.y + g.bar, outer.w - g.pad * 2, outer.h - g.bar - g.pad)
    if (has('screenshot')) { const l = pic('screenshot', T(screen), { fit: 'cover', focus: { x: 0.5, y: 0 } }); if (l) { used.includes('screenshot') || used.push('screenshot') } }
    else if (o.placeholders && tpl.needs.includes('screenshot')) { placeholder('screenshot', T(screen)) }
    else brandPage(T(screen), true)
    if (tpl.needs.includes('screenshot') && !has('screenshot') && !missing.includes('screenshot')) missing.push('screenshot')
    return { screen: R_(screen.x, screen.y, screen.w, screen.h), outer }
  }
  const laptop = (box: R, deg: number) => {
    const asp = shotAspect()
    const baseH = (w: number) => Math.round(w * 0.035)
    let ww = box.w
    const mk = (w: number) => { const bez = Math.round(w * 0.022); return { bez, sh: Math.round((w - bez * 2) / asp) + bez * 2 } }
    let g = mk(ww)
    if (g.sh + baseH(ww) > box.h) { ww = Math.floor((ww * box.h) / (g.sh + baseH(ww))); g = mk(ww) }
    const outer: R = R_(box.x + (box.w - ww) / 2, box.y + (box.h - g.sh - baseH(ww)) / 2, ww, g.sh)
    const T = grp(box.x + box.w / 2, box.y + box.h / 2, deg)
    rect(T(outer), { fill: '#0b0f19', radius: 0.03 * (outer.w / outer.h), shadow: shotShadow(1.2, outer.h), name: 'Laptop screen' })
    const screen: R = R_(outer.x + g.bez, outer.y + g.bez, outer.w - g.bez * 2, outer.h - g.bez * 2)
    if (has('screenshot')) { pic('screenshot', T(screen), { fit: 'cover', focus: { x: 0.5, y: 0 } }); used.includes('screenshot') || used.push('screenshot') }
    else if (o.placeholders && tpl.needs.includes('screenshot')) placeholder('screenshot', T(screen))
    else brandPage(T(screen), true)
    if (tpl.needs.includes('screenshot') && !has('screenshot') && !missing.includes('screenshot')) missing.push('screenshot')
    const baseR = R_(outer.x - outer.w * 0.06, outer.y + outer.h, outer.w * 1.12, baseH(ww))
    rect(T(baseR), { fill: '#cbd5e1', gradient: { from: '#e2e8f0', to: '#94a3b8', angle: 90 }, radius: 0.5, shadow: shotShadow(0.6, outer.h), name: 'Laptop base' })
    rect(T(R_(outer.x + outer.w * 0.42, baseR.y, outer.w * 0.16, baseR.h * 0.45)), { fill: '#94a3b8', radius: 0.5, name: 'Laptop notch' })
    return { screen: R_(screen.x, screen.y, screen.w, screen.h) }
  }
  const phone = (box: R, deg: number) => {
    const ph = Math.min(box.h, box.w / 0.5)
    const pw = ph * 0.5
    const outer: R = R_(box.x + (box.w - pw) / 2, box.y + (box.h - ph) / 2, pw, ph)
    const T = grp(outer.x + outer.w / 2, outer.y + outer.h / 2, deg)
    rect(T(outer), { fill: '#0b0f19', radius: 0.16, shadow: shotShadow(1, outer.h), stroke: '#334155', strokeWidth: 2, name: 'Phone' })
    const bez = Math.round(pw * 0.06)
    const screen: R = R_(outer.x + bez, outer.y + bez * 1.5, outer.w - bez * 2, outer.h - bez * 3)
    if (has('screenshot')) pic('screenshot', T(screen), { fit: 'cover', mask: 'rounded', focus: { x: 0.5, y: 0 }, name: 'Phone screenshot' })
    else brandPage(T(screen), false, 0.08)
    rect(T(R_(outer.x + outer.w * 0.36, outer.y + bez * 0.5, outer.w * 0.28, bez * 0.6)), { fill: '#1f2937', radius: 0.5, name: 'Phone speaker' })
    return { screen }
  }
  const stripes = (r: R, angle: number, color: string, count: number, gapColor = 'rgba(0,0,0,0)') => {
    rect(r, { fill: gapColor, name: 'Stripe band' })
    const t = Math.max(4, Math.round(r.h * 0.34))
    const len = (r.h - t * 0.7071) / 0.7071
    const step = r.w / Math.max(1, count)
    for (let i = 0; i < count; i++) {
      const cx = r.x + step * (i + 0.5)
      add(shapeBase('rect', { x: cx - t / 2, y: r.y + r.h / 2 - len / 2, w: t, h: len, rotation: angle }, { fill: color, name: 'Stripe' }))
    }
  }
  const confetti = (r: R, n: number, colors: string[]) => {
    // fixed, repeatable positions (no randomness: a preview and its export must match)
    for (let i = 0; i < n; i++) {
      const u = (Math.sin(i * 12.9898) * 43758.5453) % 1, v = (Math.sin(i * 78.233) * 12345.678) % 1
      const px = r.x + Math.abs(u) * r.w, py = r.y + Math.abs(v) * r.h
      const sz = (i % 3 === 0 ? 0.022 : 0.014) * r.h
      add(shapeBase(i % 2 ? 'circle' : 'rect', { x: px, y: py, w: sz, h: i % 2 ? sz : sz * 0.5, rotation: (i * 37) % 180 }, { fill: colors[i % colors.length], opacity: 0.85, name: 'Confetti' }))
    }
  }
  const stack = (): Zone => ({ head: R_(m, S.y + S.h + H * 0.022, W - m * 2, Math.round(H * 0.17)), sub: R_(m, S.y + S.h + H * 0.022 + H * 0.18, W - m * 2, Math.round(H * 0.07)) })

  const ctx: LookCtx = {
    tpl, d, W, H, tall, S, m, from, to, accent, ink, light, hasBrand: !!brand, brand, fonts, headline, subtitle, badge, placeholders: !!o.placeholders, bare,
    has, want, aspect: (slot) => { const k = o.assetSizes?.[srcs[slot]]; return k && k.h > 0 ? k.w / k.h : fallbackSize[slot][0] / fallbackSize[slot][1] },
    bg: (b) => { project = { ...project, background: { ...project.background, ...b } } },
    rect, disc, burst, pic, picUrl, label, head: (r, ov = {}) => stdText('headline', headline, r, ov), sub: (r, ov = {}) => stdText('subtitle', subtitle, r, ov),
    pill, play, logo, grp, mix, shade, rgba, browser, laptop, phone, stripes, confetti, stack,
  }
  const look = LOOKS[tpl.look]
  const zone = look ? look(ctx) : stack()
  if (zone) {
    stdText('headline', headline, zone.head, { highlight: { words: [], color: accent }, ...(zone.headExtra ?? {}) })
    stdText('subtitle', subtitle, zone.sub, { color: tpl.look === 'follow-up' ? ink : accent, fontWeight: 800, ...(zone.subExtra ?? {}) })
  }
  durationBadge()
  coBrandBadge()
  // Report every needed picture that is absent, whether or not this layout drew a placeholder for it.
  for (const s of tpl.needs) if (!has(s) && !missing.includes(s)) missing.push(s)
  return { project, text: { headline, subtitle, badge }, used, missing, animation: tpl.animation ?? null, slotLayers, playLayers }
}

/**
 * Frames for an animated GIF. Frame 0 is exactly the still thumbnail, so email apps that show only the first
 * frame (Outlook on Windows) still show the whole personalized message. Motion is subtle: the play button
 * pulses, the presenter bobs, the website drifts, the greeting underline sweeps.
 */
export function animationFrames(c: Compiled, count: number, opts: { backgrounds?: string[]; kind?: AnimationKind } = {}): DesignProject[] {
  const n = Math.max(2, Math.min(60, Math.round(count)))
  const kind = opts.kind ?? c.animation ?? 'play-pulse'
  const bgs = opts.backgrounds?.filter(Boolean) ?? []
  return Array.from({ length: n }, (_, i) => {
    const phase = (1 - Math.cos((2 * Math.PI * i) / n)) / 2 // 0 at the first frame, 1 mid-loop, back to 0
    // With video frames, each GIF frame shows the next picture from the video; frame 0 is the first one (and is the static fallback).
    const background = bgs.length ? { ...c.project.background, mode: 'image' as const, imageSrc: bgs[Math.min(bgs.length - 1, Math.floor((i / n) * bgs.length))] } : c.project.background
    return { ...c.project, background, layers: c.project.layers.map((l) => {
      if (c.playLayers.includes(l.id)) {
        const k = 1 + 0.12 * phase
        return { ...l, x: l.x - (l.w * (k - 1)) / 2, y: l.y - (l.h * (k - 1)) / 2, w: l.w * k, h: l.h * k, ...(l.kind === 'text' ? { fontSize: (l as TextLayer).fontSize * k } : {}) } as Layer
      }
      if (kind === 'presenter-bob' && (c.slotLayers.presenter === l.id)) return { ...l, y: l.y - c.project.height * 0.02 * phase }
      if (kind === 'website-scroll' && l.kind === 'image' && c.slotLayers.screenshot === l.id) return scrolled(l, phase)
      if (kind === 'annotation-pulse') { const q = pulsed(l, phase, c.project.width); if (q !== l) return q }
      if (kind === 'website-pan' && c.slotLayers.screenshot === l.id) return { ...l, y: l.y - c.project.height * 0.015 * phase }
      if (kind === 'greeting-sweep' && l.kind === 'text' && l.name === 'Headline') return { ...l, opacity: 1 - 0.12 * phase }
      // These start from the plain, fully readable design (phase 0), so the first frame is still the static fallback.
      if (kind === 'headline-pop' && l.kind === 'text' && l.name === 'Headline') { const k = 1 + 0.06 * phase; return { ...l, fontSize: l.fontSize * k, w: l.w * k, h: l.h * k } as Layer }
      if (kind === 'headline-drift' && l.kind === 'text' && (l.name === 'Headline' || l.name === 'Subtitle')) return { ...l, x: l.x + c.project.width * 0.012 * phase }
      if (kind === 'badge-bounce' && l.name === 'Badge') return { ...l, y: l.y - c.project.height * 0.025 * phase }
      return l
    }) }
  })
}

export { fontString }

/** A Compiled-like wrapper for any design (not only a template) so it can be animated: the play button pulses. */
export function compiledFromProject(project: DesignProject, animation: AnimationKind | null = 'play-pulse'): Compiled {
  const playLayers = project.layers.filter((l) => l.name === 'Play button' || l.name === 'Play icon').map((l) => l.id)
  const slotLayers: Compiled['slotLayers'] = {}
  for (const l of project.layers) if (l.kind === 'image') { if (l.role === 'subject' && !slotLayers.presenter) slotLayers.presenter = l.id; if (l.role === 'screenshot' && !slotLayers.screenshot) slotLayers.screenshot = l.id }
  return { project, text: { headline: '', subtitle: '', badge: '' }, used: [], missing: [], animation, slotLayers, playLayers }
}
