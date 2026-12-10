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

const FONTS: Record<FontStyle, string> = {
  impact: 'Impact, Haettenschweiler, "Arial Narrow Bold", sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  sans: 'Inter, system-ui, "Segoe UI", Arial, sans-serif',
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
const expand = (h: string) => (/^#[0-9a-f]{3}$/i.test(h) ? `#${h.slice(1).split('').map((c) => c + c).join('')}` : h)

interface R { x: number; y: number; w: number; h: number }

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
  const from = brand || tpl.palette.from
  const to = brand ? shade(brand, -0.22) : tpl.palette.to
  const accent = d.accentColor ? expand(d.accentColor) : brand ? (isLight(brand) ? '#111827' : '#fde047') : tpl.palette.accent
  const light = isLight(from) && isLight(to)
  const ink = light ? '#0f172a' : '#ffffff'
  const family = [brandFamily(d.brandFont), FONTS[tpl.font]].filter(Boolean).join(', ')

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
  const fallbackSize: Record<Slot, [number, number]> = { screenshot: [1600, 900], presenter: [800, 1000], logo: [400, 400], photo: [1600, 1067], contact: [600, 600], before: [1600, 900], after: [1600, 900], qr: [400, 400] }
  const has = (s: Slot) => !!srcs[s]
  const want = (s: Slot) => (tpl.needs.includes(s) ? (has(s) ? (used.push(s), true) : (missing.push(s), false)) : false)

  const placeholder = (slot: Slot, r: R, label: string, round = false) => {
    const box: ShapeLayer = { ...makeShapeLayer(project, round ? 'circle' : 'rect'), ...r, name: `${label} (preview)`, fill: 'rgba(255,255,255,0.2)', stroke: 'rgba(255,255,255,0.55)', strokeWidth: Math.max(2, Math.round(H * 0.004)) }
    add(box)
    const t = makeTextLayer(project, 'subtitle', label)
    const lh = Math.min(H * 0.06, r.h * 0.3)
    add(fitText({ ...t, x: r.x, y: round ? r.y + r.h / 2 - lh / 2 : r.y + H * 0.015, w: r.w, h: lh, align: 'center', fontSize: Math.round(lh * 0.6), color: '#ffffff', fontWeight: 600, fontFamily: FONTS.sans }, measure, 8))
  }
  const picture = (slot: Slot, r: R, opts: Partial<ImageLayer> = {}) => {
    if (!has(slot)) { if (o.placeholders && tpl.needs.includes(slot)) placeholder(slot, r, ({ screenshot: 'Website screenshot', presenter: 'Presenter', logo: 'Logo', photo: 'Photo', contact: 'Contact photo', before: 'Before', after: 'After', qr: 'QR code' } as const)[slot], opts.mask === 'circle'); return null }
    const s = size(srcs[slot], fallbackSize[slot])
    const base = makeImageLayer(project, srcs[slot], s.w, s.h, slot === 'logo' ? 'logo' : slot === 'presenter' ? 'subject' : slot === 'screenshot' ? 'screenshot' : 'photo')
    const layer = add({ ...base, ...r, fit: slot === 'logo' ? 'contain' : 'cover', ...opts }) as ImageLayer
    slotLayers[slot] = layer.id
    return layer
  }

  // ---- text
  const headline = o.headline?.trim() ? scrubTokens(clampText(o.headline.trim(), 90)) : pickWording(tpl.headlines, d)
  const subtitle = o.subtitle !== undefined && o.headline?.trim() ? scrubTokens(clampText(o.subtitle.trim(), 90)) : pickWording(tpl.subtitles, d)
  const badge = tpl.badge ?? ''
  const text = (kind: 'headline' | 'subtitle', value: string, r: R, extra: Partial<TextLayer> = {}, min = 12): TextLayer | null => {
    if (!value) return null
    const base = makeTextLayer(project, kind, value)
    const size = Math.round(H * (kind === 'headline' ? (tall ? 0.075 : 0.12) : tall ? 0.04 : 0.058))
    const layer = fitText({
      ...base, ...r, text: value, fontFamily: kind === 'headline' ? family : FONTS.sans, fontSize: size, color: ink, align: 'left',
      strokeColor: light ? '#ffffff' : '#000000', strokeWidth: kind === 'headline' && !light ? Math.max(2, Math.round(size * 0.06)) : 0,
      shadow: kind === 'headline' ? { color: 'rgba(0,0,0,0.5)', blur: Math.round(size * 0.12), offsetX: 0, offsetY: Math.round(size * 0.05) } : null,
      fontWeight: kind === 'headline' ? (tpl.font === 'impact' ? 900 : 800) : 600, ...extra,
    } as TextLayer, measure, Math.round(min * (H / 720)))
    add(layer)
    return layer
  }
  const pill = (label: string, r: R, fill = accent) => {
    if (!label) return
    const b = makeShapeLayer(project, 'badge')
    const moved = tall && r.y < H * 0.54 && r.y > H * 0.3 ? { ...r, x: media.x + 10, y: media.y + 10 } : r
    add({ ...b, ...moved, label, fill, stroke: 'rgba(0,0,0,0)', strokeWidth: 0 })
  }
  const play = (cx: number, cy: number, dia: number) => {
    if (o.noPlayButton) return
    const c = add({ ...makeShapeLayer(project, 'circle'), x: cx - dia / 2, y: cy - dia / 2, w: dia, h: dia, fill: 'rgba(0,0,0,0.62)', stroke: '#ffffff', strokeWidth: Math.max(3, Math.round(dia * 0.06)), name: 'Play button' })
    const tri = add({ ...makeTextLayer(project, 'subtitle', '▶'), x: cx - dia / 2 + dia * 0.06, y: cy - dia * 0.3, w: dia, h: dia * 0.6, align: 'center', fontSize: Math.round(dia * 0.42), color: '#ffffff', fontWeight: 700, name: 'Play icon', box: null })
    playLayers.push(c.id, tri.id)
  }
  const duration = d.durationSeconds && d.durationSeconds > 0 ? `${Math.floor(d.durationSeconds / 60)}:${String(Math.floor(d.durationSeconds % 60)).padStart(2, '0')}` : ''
  const durationBadge = () => {
    if (!duration) return
    const w = Math.round(W * 0.1), h = Math.round(H * (tall ? 0.04 : 0.07))
    const b = makeShapeLayer(project, 'badge')
    add({ ...b, x: W - w - Math.round(W * 0.03), y: H - h - Math.round(H * 0.035), w, h, label: duration, fill: 'rgba(0,0,0,0.75)', stroke: 'rgba(0,0,0,0)', strokeWidth: 0, name: 'Duration' })
  }

  const m = Math.round(W * 0.05)
  // text column and media area: side by side on landscape, stacked on tall formats
  const media: R = tall ? { x: m, y: Math.round(H * 0.06), w: W - m * 2, h: Math.round(H * 0.44) } : { x: Math.round(W * 0.52), y: Math.round(H * 0.1), w: Math.round(W * 0.43), h: Math.round(H * 0.8) }
  const col: R = tall ? { x: m, y: Math.round(H * 0.54), w: W - m * 2, h: Math.round(H * 0.34) } : { x: m, y: Math.round(H * 0.3), w: Math.round(W * 0.44), h: Math.round(H * 0.4) }
  const logoR: R = tall ? { x: m, y: Math.round(H * 0.9), w: Math.round(W * 0.28), h: Math.round(H * 0.06) } : { x: m, y: Math.round(H * 0.07), w: Math.round(W * 0.2), h: Math.round(H * 0.14) }
  const headR: R = { x: col.x, y: col.y, w: col.w, h: Math.round(col.h * 0.68) }
  const subR: R = { x: col.x, y: col.y + Math.round(col.h * 0.72), w: col.w, h: Math.round(col.h * 0.28) }
  const bubble = (frac = 0.26): R => { const s = Math.round(Math.min(W, H) * (tall ? frac * 0.8 : frac)); return tall ? { x: media.x + 10, y: media.y + media.h - s - 10, w: s, h: s } : { x: media.x - Math.round(s * 0.25), y: media.y + media.h - Math.round(s * 0.8), w: s, h: s } }
  const presenterBubble = (r: R) => { const l = picture('presenter', r, { mask: 'circle', fit: 'cover' }); if (l) add({ ...makeShapeLayer(project, 'circle'), x: r.x, y: r.y, w: r.w, h: r.h, fill: 'rgba(0,0,0,0)', stroke: '#ffffff', strokeWidth: Math.max(4, Math.round(r.w * 0.04)), name: 'Presenter frame' }) }

  switch (tpl.layout) {
    case 'screenshot': {
      const shot = want('screenshot')
      // Fit the frame to the screenshot's own shape so a website is not cropped into a near-square.
      const known = o.assetSizes?.[d.screenshotUrl]
      const aspect = known && known.w > 0 && known.h > 0 ? Math.max(0.6, Math.min(2.2, known.w / known.h)) : 16 / 10
      const fh = Math.round(Math.min(media.h, media.w / aspect))
      const frame = { x: media.x, w: media.w, h: fh, y: media.y + Math.round((media.h - fh) / 2) }
      if (shot || o.placeholders) {
        if (shot) add({ ...makeShapeLayer(project, 'rect'), ...frame, x: frame.x - 6, y: frame.y - 6, w: frame.w + 12, h: frame.h + 12, fill: '#ffffff', stroke: 'rgba(0,0,0,0)', strokeWidth: 0, name: 'Browser frame' })
        picture('screenshot', frame, { mask: 'rounded' })
        play(frame.x + frame.w / 2, frame.y + frame.h / 2, Math.round(Math.min(frame.w, frame.h) * 0.3))
      } else play(media.x + media.w / 2, media.y + media.h / 2, Math.round(Math.min(media.w, media.h) * 0.3))
      if (want('presenter') || o.placeholders) presenterBubble(bubble())
      want('logo'); picture('logo', logoR)
      if (badge) pill(badge, { x: col.x, y: col.y - Math.round(H * 0.1), w: Math.round(W * (tall ? 0.24 : 0.16)), h: Math.round(H * (tall ? 0.05 : 0.08)) })
      text('headline', headline, headR); text('subtitle', subtitle, subR)
      break
    }
    case 'greeting': {
      const showP = want('presenter') || !!o.placeholders
      // Tall and square shapes stack the presenter above the text, so the headline starts below the circle and is never covered by it.
      const bubbleSize = Math.round(Math.min(W * 0.44, H * 0.3))
      const bubbleR: R = tall ? { x: Math.round((W - bubbleSize) / 2), y: Math.round(H * 0.06), w: bubbleSize, h: bubbleSize } : { x: Math.round(W * 0.66), y: Math.round(H * 0.18), w: Math.round(H * 0.58), h: Math.round(H * 0.58) }
      const headY = tall ? (showP ? bubbleR.y + bubbleR.h + Math.round(H * 0.03) : Math.round(H * 0.3)) : Math.round(H * 0.28)
      const left: R = tall ? { x: m, y: headY, w: W - m * 2, h: Math.round(H * 0.28) } : { x: m, y: headY, w: Math.round(W * 0.58), h: Math.round(H * 0.34) }
      text('headline', headline, left, { fontStyle: 'italic' } as Partial<TextLayer>)
      text('subtitle', subtitle, { x: left.x, y: left.y + left.h + Math.round(H * 0.02), w: left.w, h: Math.round(H * 0.1) })
      if (showP) presenterBubble(bubbleR)
      picture('logo', logoR)
      play(tall ? W / 2 : Math.round(W * 0.2), tall ? Math.round(H * (H > W * 1.3 ? 0.8 : 0.9)) : Math.round(H * 0.82), Math.round(Math.min(W, H) * 0.14))
      break
    }
    case 'spotlight': {
      const subjR: R = tall ? { x: Math.round(W * 0.1), y: Math.round(H * 0.04), w: Math.round(W * 0.8), h: Math.round(H * 0.5) } : { x: Math.round(W * 0.52), y: Math.round(H * 0.04), w: Math.round(W * 0.44), h: Math.round(H * 0.92) }
      if (want('presenter') || o.placeholders) picture('presenter', subjR, { fit: 'contain', outline: 'white' })
      want('logo'); picture('logo', logoR)
      if (badge) pill(badge, { x: col.x, y: col.y - Math.round(H * 0.11), w: Math.round(W * (tall ? 0.34 : 0.22)), h: Math.round(H * (tall ? 0.05 : 0.08)) })
      text('headline', headline, headR, { highlight: { words: [], color: accent } })
      text('subtitle', subtitle, subR)
      play(tall ? W / 2 : Math.round(W * 0.26), tall ? Math.round(H * 0.94) : Math.round(H * 0.86), Math.round(Math.min(W, H) * 0.1))
      break
    }
    case 'before-after': {
      const gap = Math.round(W * 0.02)
      const top = Math.round(H * (tall ? 0.2 : 0.24))
      const ph = Math.round(H * (tall ? 0.36 : 0.62))
      const halves: [R, R] = tall ? [{ x: m, y: top, w: W - m * 2, h: ph }, { x: m, y: top + ph + gap, w: W - m * 2, h: ph }] : [{ x: m, y: top, w: Math.round((W - m * 2 - gap) / 2), h: ph }, { x: m + Math.round((W - m * 2 + gap) / 2), y: top, w: Math.round((W - m * 2 - gap) / 2), h: ph }]
      want('before'); want('after')
      picture('before', halves[0], { mask: 'rounded' }); picture('after', halves[1], { mask: 'rounded' })
      const bw = Math.round(W * 0.16), bh = Math.round(H * 0.06)
      pill('BEFORE', { x: halves[0].x + 12, y: halves[0].y + 12, w: bw, h: bh }, '#ef4444')
      pill('AFTER', { x: halves[1].x + 12, y: halves[1].y + 12, w: bw, h: bh }, '#22c55e')
      text('headline', headline, { x: m, y: Math.round(H * 0.03), w: W - m * 2 - (o.noPlayButton ? 0 : Math.round(W * 0.14)), h: Math.round(H * 0.16) }, { align: 'left' })
      text('subtitle', subtitle, { x: m, y: Math.round(H * (tall ? 0.8 : 0.9)), w: Math.round(W * 0.6), h: Math.round(H * 0.07) })
      play(W - m - Math.round(Math.min(W, H) * 0.06), Math.round(H * 0.1), Math.round(Math.min(W, H) * 0.11))
      picture('logo', { x: W - m - Math.round(W * 0.16), y: Math.round(H * 0.88), w: Math.round(W * 0.16), h: Math.round(H * 0.08) })
      break
    }
    case 'photo-offer': {
      want('photo')
      const photo = srcs.photo
      if (photo) { const s = size(photo, fallbackSize.photo); project = { ...project, background: { ...project.background, mode: 'image', imageSrc: photo, brightness: 62, blur: 0 } }; void s }
      else if (o.placeholders && tpl.needs.includes('photo')) placeholder('photo', { x: Math.round(W * (tall ? 0.05 : 0.6)), y: Math.round(H * (tall ? 0.05 : 0.08)), w: Math.round(W * (tall ? 0.9 : 0.35)), h: Math.round(H * (tall ? 0.38 : 0.28)) }, 'Business photo')
      add({ ...makeShapeLayer(project, 'rect'), x: -60, y: tall ? Math.round(H * 0.5) : -60, w: tall ? W + 120 : Math.round(W * 0.6) + 60, h: tall ? Math.round(H * 0.5) + 60 : H + 120, fill: 'rgba(0,0,0,0.38)', stroke: 'rgba(0,0,0,0)', strokeWidth: 0, name: 'Readability shade' })
      if (badge) pill(badge, { x: col.x, y: col.y - Math.round(H * 0.11), w: Math.round(W * (tall ? 0.26 : 0.17)), h: Math.round(H * (tall ? 0.05 : 0.08)) })
      text('headline', headline, headR); text('subtitle', subtitle, subR, { color: accent, fontWeight: 800 })
      want('logo'); picture('logo', logoR)
      if (tpl.needs.includes('presenter')) { want('presenter'); if (has('presenter') || o.placeholders) presenterBubble({ x: W - m - Math.round(Math.min(W, H) * 0.34), y: H - m - Math.round(Math.min(W, H) * 0.34), w: Math.round(Math.min(W, H) * 0.34), h: Math.round(Math.min(W, H) * 0.34) }) }
      else if (has('presenter')) presenterBubble({ x: W - m - Math.round(Math.min(W, H) * 0.24), y: H - m - Math.round(Math.min(W, H) * 0.24), w: Math.round(Math.min(W, H) * 0.24), h: Math.round(Math.min(W, H) * 0.24) })
      play(Math.round(W * (tall ? 0.5 : 0.78)), Math.round(H * (tall ? 0.3 : 0.4)), Math.round(Math.min(W, H) * 0.16))
      break
    }
    case 'brand': {
      const panel: R = tall ? { x: m, y: Math.round(H * 0.07), w: W - m * 2, h: Math.round(H * 0.3) } : { x: Math.round(W * 0.52), y: Math.round(H * 0.12), w: Math.round(W * 0.42), h: Math.round(H * 0.5) }
      add({ ...makeShapeLayer(project, 'rect'), ...panel, fill: '#ffffff', stroke: 'rgba(0,0,0,0)', strokeWidth: 0, name: 'Logo panel' })
      want('logo')
      if (has('logo')) picture('logo', { x: panel.x + panel.w * 0.1, y: panel.y + panel.h * 0.12, w: panel.w * 0.8, h: panel.h * 0.76 })
      else if (d.businessName) text('headline', clampText(d.businessName, 28), { x: panel.x + 12, y: panel.y + 12, w: panel.w - 24, h: panel.h - 24 }, { color: from, strokeWidth: 0, shadow: null, align: 'center' })
      else if (o.placeholders) placeholder('logo', { x: panel.x + 12, y: panel.y + 12, w: panel.w - 24, h: panel.h - 24 }, 'Logo')
      if (want('presenter') || o.placeholders) presenterBubble(tall ? { x: Math.round(W * 0.35), y: Math.round(H * 0.4), w: Math.round(W * 0.3), h: Math.round(W * 0.3) } : { x: panel.x + panel.w - Math.round(H * 0.26), y: panel.y + panel.h - Math.round(H * 0.1), w: Math.round(H * 0.34), h: Math.round(H * 0.34) })
      text('headline', headline, tall ? { x: m, y: Math.round(H * 0.62), w: W - m * 2, h: Math.round(H * 0.18) } : { x: m, y: Math.round(H * 0.22), w: Math.round(W * 0.44), h: Math.round(H * 0.34) })
      text('subtitle', subtitle, tall ? { x: m, y: Math.round(H * 0.82), w: W - m * 2, h: Math.round(H * 0.07) } : { x: m, y: Math.round(H * 0.6), w: Math.round(W * 0.44), h: Math.round(H * 0.1) }, { color: accent })
      play(tall ? W / 2 : Math.round(W * 0.2), tall ? Math.round(H * 0.94) : Math.round(H * 0.82), Math.round(Math.min(W, H) * 0.12))
      break
    }
    case 'qr-card': {
      const box: R = tall ? { x: Math.round(W * 0.2), y: Math.round(H * 0.1), w: Math.round(W * 0.6), h: Math.round(W * 0.6) } : { x: W - m - Math.round(H * 0.7), y: Math.round(H * 0.15), w: Math.round(H * 0.7), h: Math.round(H * 0.7) }
      if (has('qr')) add({ ...makeShapeLayer(project, 'rect'), ...box, x: box.x - 14, y: box.y - 14, w: box.w + 28, h: box.h + 28, fill: '#ffffff', stroke: 'rgba(0,0,0,0)', strokeWidth: 0, name: 'QR panel' })
      want('qr'); picture('qr', box, { fit: 'contain' })
      want('logo'); picture('logo', logoR)
      text('headline', headline, tall ? { x: m, y: Math.round(H * 0.58), w: W - m * 2, h: Math.round(H * 0.2) } : headR)
      text('subtitle', subtitle, tall ? { x: m, y: Math.round(H * 0.8), w: W - m * 2, h: Math.round(H * 0.08) } : subR, { color: accent })
      break
    }
    case 'profile': {
      const s = Math.round(Math.min(W, H) * (tall ? 0.42 : 0.62))
      const circle: R = tall ? { x: Math.round((W - s) / 2), y: Math.round(H * 0.08), w: s, h: s } : { x: Math.round(W * 0.6), y: Math.round((H - s) / 2), w: s, h: s }
      if (want('contact') || o.placeholders) presenterBubbleFor(circle)
      want('logo'); picture('logo', logoR)
      text('headline', headline, tall ? { x: m, y: Math.round(H * 0.56), w: W - m * 2, h: Math.round(H * 0.22) } : { ...headR, w: Math.round(W * 0.5) })
      text('subtitle', subtitle, tall ? { x: m, y: Math.round(H * 0.8), w: W - m * 2, h: Math.round(H * 0.07) } : { ...subR, w: Math.round(W * 0.5) })
      play(circle.x + circle.w - Math.round(s * 0.08), circle.y + circle.h - Math.round(s * 0.08), Math.round(s * 0.26))
      break
    }
  }
  function presenterBubbleFor(r: R) {
    const l = picture('contact', r, { mask: 'circle', fit: 'cover' })
    if (l) add({ ...makeShapeLayer(project, 'circle'), x: r.x, y: r.y, w: r.w, h: r.h, fill: 'rgba(0,0,0,0)', stroke: '#ffffff', strokeWidth: Math.max(4, Math.round(r.w * 0.03)), name: 'Photo frame' })
  }
  durationBadge()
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
      if (kind === 'website-pan' && c.slotLayers.screenshot === l.id) return { ...l, y: l.y - c.project.height * 0.015 * phase }
      if (kind === 'greeting-sweep' && l.kind === 'text' && l.name === 'Headline') return { ...l, opacity: 1 - 0.12 * phase }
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
