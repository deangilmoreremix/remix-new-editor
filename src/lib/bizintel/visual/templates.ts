/**
 * Marketing graphic templates bound to brand kit slots. Pure: `buildTemplateLayout` turns validated inputs + a brand
 * into a flat list of drawable nodes that the Konva or Canvas 2D renderer draws. Nothing is invented: a missing input
 * becomes a visible "[Add ...]" placeholder and blocks export; statistics must say whether they are a fact (with a
 * source) or an estimate; testimonials render only with the customer's "permission to quote" flag.
 */
import type { BrandSlots } from './brandSlots'

export type SizeId = 'square' | 'portrait' | 'link' | 'story' | 'slide'
export const SIZES: Record<SizeId, { width: number; height: number; label: string }> = {
  square: { width: 1080, height: 1080, label: 'Social square 1080x1080' },
  portrait: { width: 1080, height: 1350, label: 'Social portrait 1080x1350' },
  link: { width: 1200, height: 630, label: 'Link / OG card 1200x630' },
  story: { width: 1080, height: 1920, label: 'Story / vertical 1080x1920' },
  slide: { width: 1920, height: 1080, label: 'Slide 1920x1080' },
}
const SOCIAL: SizeId[] = ['square', 'portrait', 'link', 'story']

export type TemplateId = 'social-post' | 'ad-creative' | 'product-promo' | 'service-promo' | 'testimonial' | 'before-after' | 'statistic' | 'website-mockup' | 'sales-slide'

export interface StatInput { value: string; label: string; kind: 'fact' | 'estimate'; /** Required for a fact: where the number comes from. */ source?: string }

export interface TemplateInputs {
  'social-post': { headline?: string; subhead?: string; cta?: string; imageUrl?: string }
  'ad-creative': { headline?: string; offer?: string; cta?: string; imageUrl?: string; disclaimer?: string }
  'product-promo': { productName?: string; benefit?: string; price?: string; cta?: string; imageUrl?: string }
  'service-promo': { serviceName?: string; benefits?: string[]; areaServed?: string; cta?: string }
  testimonial: { quote?: string; author?: string; /** Must be true (the customer's existing "permission to quote" flag) or nothing is drawn. */ permissionToQuote?: boolean }
  'before-after': { beforeUrl?: string; afterUrl?: string; caption?: string }
  statistic: { title?: string; stats?: StatInput[] }
  'website-mockup': { currentUrl?: string; proposedUrl?: string; siteName?: string; note?: string }
  'sales-slide': { title?: string; bullets?: string[]; footer?: string }
}

export interface TemplateMeta { id: TemplateId; label: string; sizes: SizeId[]; required: string[] }
export const TEMPLATES: TemplateMeta[] = [
  { id: 'social-post', label: 'Social post', sizes: SOCIAL, required: ['headline'] },
  { id: 'ad-creative', label: 'Ad creative', sizes: SOCIAL, required: ['headline', 'cta'] },
  { id: 'product-promo', label: 'Product promo', sizes: SOCIAL, required: ['productName'] },
  { id: 'service-promo', label: 'Service promo', sizes: SOCIAL, required: ['serviceName', 'benefits'] },
  { id: 'testimonial', label: 'Testimonial card', sizes: SOCIAL, required: ['quote', 'author', 'permissionToQuote'] },
  { id: 'before-after', label: 'Before / after example', sizes: SOCIAL, required: ['beforeUrl', 'afterUrl'] },
  { id: 'statistic', label: 'Statistic / infographic card', sizes: SOCIAL, required: ['stats'] },
  { id: 'website-mockup', label: 'Website redesign mockup', sizes: SOCIAL, required: ['currentUrl', 'proposedUrl'] },
  { id: 'sales-slide', label: 'Sales presentation slide', sizes: ['slide'], required: ['title', 'bullets'] },
]

export interface BaseNode { opacity?: number }
export interface RectNode extends BaseNode { type: 'rect'; x: number; y: number; width: number; height: number; fill?: string; stroke?: string; strokeWidth?: number; radius?: number; dash?: number[] }
export interface EllipseNode extends BaseNode { type: 'ellipse'; x: number; y: number; width: number; height: number; fill: string }
export interface TextNode extends BaseNode {
  type: 'text'; x: number; y: number; width: number; height: number; text: string; fontSize: number; fontFamily: string
  fontStyle?: 'normal' | 'bold' | 'italic'; fill: string; align?: 'left' | 'center' | 'right'; verticalAlign?: 'top' | 'middle' | 'bottom'
  lineHeight?: number; maxLines?: number; placeholder?: boolean
}
export interface ImageNode extends BaseNode { type: 'image'; x: number; y: number; width: number; height: number; src: string; fit: 'cover' | 'contain'; radius?: number }
export type LayoutNode = RectNode | EllipseNode | TextNode | ImageNode

export interface Layout {
  templateId: TemplateId
  size: SizeId
  width: number
  height: number
  background: string
  nodes: LayoutNode[]
  /** Names of inputs that were missing and drawn as placeholders. */
  placeholders: string[]
  /** Set when nothing may be drawn or exported (e.g. no permission to quote). */
  blocked?: { reason: 'permission' | 'invalid'; message: string }
  /** Plain-language statements about what the graphic shows, e.g. which statistics are estimates. */
  disclosures: string[]
}

export interface Validation { ok: boolean; errors: string[]; missing: string[] }

const LIMITS = { headline: 90, subhead: 160, cta: 28, text: 140, quote: 240, author: 60, bullet: 90, bullets: 6, stats: 4, statValue: 14, statLabel: 60, source: 80, url: 2048 }
const isStr = (v: unknown): v is string => typeof v === 'string'
const filled = (v: unknown) => isStr(v) && v.trim().length > 0
const imgOk = (v: string) => /^(https?:\/\/|data:image\/|blob:|\/)/i.test(v) && v.length <= LIMITS.url

export function getTemplate(id: string): TemplateMeta | undefined { return TEMPLATES.find((t) => t.id === id) }

/** Checks types and lengths (errors) and lists required inputs that are empty (missing, drawn as placeholders). */
export function validateTemplateInputs(id: TemplateId, input: unknown, size: SizeId = 'square'): Validation {
  const meta = getTemplate(id)
  const errors: string[] = []
  const missing: string[] = []
  if (!meta) return { ok: false, errors: [`Unknown template "${id}"`], missing }
  if (!meta.sizes.includes(size)) errors.push(`${meta.label} does not support the ${SIZES[size]?.label ?? size} size`)
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const text = (k: string, max: number) => { const v = o[k]; if (v == null || v === '') return; if (!isStr(v)) errors.push(`${k} must be text`); else if (v.length > max) errors.push(`${k} is longer than ${max} characters`) }
  const image = (k: string) => { const v = o[k]; if (v == null || v === '') return; if (!isStr(v) || !imgOk(v)) errors.push(`${k} must be an image URL`) }
  const list = (k: string, max: number, itemMax: number) => {
    const v = o[k]; if (v == null) return
    if (!Array.isArray(v)) { errors.push(`${k} must be a list`); return }
    if (v.length > max) errors.push(`${k} has more than ${max} items`)
    v.forEach((x, i) => { if (!isStr(x)) errors.push(`${k}[${i}] must be text`); else if (x.length > itemMax) errors.push(`${k}[${i}] is longer than ${itemMax} characters`) })
  }
  switch (id) {
    case 'social-post': text('headline', LIMITS.headline); text('subhead', LIMITS.subhead); text('cta', LIMITS.cta); image('imageUrl'); break
    case 'ad-creative': text('headline', LIMITS.headline); text('offer', LIMITS.text); text('cta', LIMITS.cta); text('disclaimer', LIMITS.subhead); image('imageUrl'); break
    case 'product-promo': text('productName', LIMITS.headline); text('benefit', LIMITS.text); text('price', 20); text('cta', LIMITS.cta); image('imageUrl'); break
    case 'service-promo': text('serviceName', LIMITS.headline); text('areaServed', 60); text('cta', LIMITS.cta); list('benefits', LIMITS.bullets, LIMITS.bullet); break
    case 'testimonial':
      text('quote', LIMITS.quote); text('author', LIMITS.author)
      if (o.permissionToQuote != null && typeof o.permissionToQuote !== 'boolean') errors.push('permissionToQuote must be true or false')
      break
    case 'before-after': image('beforeUrl'); image('afterUrl'); text('caption', LIMITS.text); break
    case 'statistic': {
      text('title', LIMITS.headline)
      const s = o.stats
      if (s != null) {
        if (!Array.isArray(s)) errors.push('stats must be a list')
        else {
          if (s.length > LIMITS.stats) errors.push(`stats has more than ${LIMITS.stats} items`)
          s.forEach((x: any, i) => {
            if (!x || typeof x !== 'object') { errors.push(`stats[${i}] must be an object`); return }
            if (!filled(x.value) || String(x.value).length > LIMITS.statValue) errors.push(`stats[${i}].value is required (max ${LIMITS.statValue} characters)`)
            if (!filled(x.label) || String(x.label).length > LIMITS.statLabel) errors.push(`stats[${i}].label is required (max ${LIMITS.statLabel} characters)`)
            if (x.kind !== 'fact' && x.kind !== 'estimate') errors.push(`stats[${i}].kind must be "fact" or "estimate"`)
            if (x.kind === 'fact' && !filled(x.source)) errors.push(`stats[${i}] is marked as a fact, so it needs a source`)
            if (x.source != null && String(x.source).length > LIMITS.source) errors.push(`stats[${i}].source is too long`)
          })
        }
      }
      break
    }
    case 'website-mockup': image('currentUrl'); image('proposedUrl'); text('siteName', 60); text('note', LIMITS.text); break
    case 'sales-slide': text('title', LIMITS.headline); text('footer', LIMITS.text); list('bullets', LIMITS.bullets, LIMITS.bullet); break
  }
  for (const k of meta.required) {
    const v = o[k]
    if (k === 'permissionToQuote') { if (v !== true) missing.push(k) }
    else if (k === 'stats') { if (!Array.isArray(v) || v.length === 0) missing.push(k) }
    else if (k === 'benefits' || k === 'bullets') { if (!Array.isArray(v) || !v.some(filled)) missing.push(k) }
    else if (!filled(v)) missing.push(k)
  }
  return { ok: errors.length === 0, errors, missing }
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '\u2026' : s)

interface Ctx { w: number; h: number; u: number; m: number; /** Where content starts, below the logo row. */ top: number; brand: BrandSlots; nodes: LayoutNode[]; placeholders: string[]; disclosures: string[]; tall: boolean }

/** Shrinks a font (down to 55%) until an estimate of its wrapped height fits the box. The renderers still ellipsize as a last resort. */
export function fitFontSize(text: string, width: number, height: number, size: number, lineHeight: number, maxLines = 99): number {
  const words = text.split(/\s+/).filter(Boolean)
  const longest = Math.max(1, ...words.map((w) => w.length))
  for (let fs = size; fs >= size * 0.55; fs -= Math.max(1, size * 0.04)) {
    const cw = fs * 0.56
    const per = Math.max(1, Math.floor(width / cw))
    if (longest > per) continue
    let lines = 1, cur = 0
    for (const w of words) { if (cur && cur + 1 + w.length > per) { lines++; cur = w.length } else cur += (cur ? 1 : 0) + w.length }
    if (lines <= maxLines && lines * fs * lineHeight <= height + 1) return Math.round(fs)
  }
  return Math.round(size * 0.55)
}

function text(c: Ctx, o: Partial<TextNode> & { x: number; y: number; width: number; height: number; text: string; fontSize: number; fill: string; role?: 'heading' | 'body' }): void {
  const { role, ...rest } = o
  rest.fontSize = fitFontSize(rest.text, rest.width, rest.height, rest.fontSize, rest.lineHeight ?? 1.15, rest.maxLines)
  c.nodes.push({ type: 'text', fontFamily: role === 'body' ? c.brand.fontBody : c.brand.fontHeading, fontStyle: role === 'body' ? 'normal' : 'bold', lineHeight: 1.15, ...rest })
}

/** A text slot: the value, or a visible placeholder (and a record of it) when empty. */
function slot(c: Ctx, name: string, value: string | undefined, hint: string, o: Omit<Parameters<typeof text>[1], 'text'>, max?: number): void {
  const has = filled(value)
  if (!has) c.placeholders.push(name)
  text(c, { ...o, text: has ? (max ? clip(value!.trim(), max) : value!.trim()) : `[${hint}]`, placeholder: !has, ...(has ? {} : { opacity: 0.55 }) })
}

function mediaSlot(c: Ctx, name: string, src: string | undefined, box: { x: number; y: number; width: number; height: number }, hint: string, radius = 24): void {
  if (filled(src)) { c.nodes.push({ type: 'image', ...box, src: src!, fit: 'cover', radius }); return }
  c.placeholders.push(name)
  c.nodes.push({ type: 'rect', ...box, fill: 'rgba(148,163,184,0.18)', stroke: c.brand.secondary, strokeWidth: 3 * c.u, dash: [14 * c.u, 10 * c.u], radius })
  c.nodes.push({ type: 'text', x: box.x, y: box.y, width: box.width, height: box.height, text: `[${hint}]`, fontSize: 34 * c.u, fontFamily: c.brand.fontBody, fill: c.brand.secondary, align: 'center', verticalAlign: 'middle', placeholder: true })
}

function logoRow(c: Ctx, fill: string): void {
  const y = c.m * 0.9, h = 70 * c.u
  if (c.brand.logoUrl) {
    // A logo is drawn in its own colours, so on a coloured or dark surface it sits on a light plate to stay visible.
    if (fill !== c.brand.text.onLight) c.nodes.push({ type: 'rect', x: c.m - 14 * c.u, y: y - 10 * c.u, width: 260 * c.u + 28 * c.u, height: h + 20 * c.u, fill: c.brand.neutralLight, radius: 16 * c.u })
    c.nodes.push({ type: 'image', x: c.m, y, width: 260 * c.u, height: h, src: c.brand.logoUrl, fit: 'contain' })
  }
  else slot(c, 'brand.name', c.brand.name, 'Business name', { x: c.m, y, width: c.w - c.m * 2, height: h, fontSize: 36 * c.u, fill, align: 'left', verticalAlign: 'middle', maxLines: 1 }, 40)
}

function cta(c: Ctx, label: string | undefined, x: number, y: number, maxW: number): void {
  if (!filled(label)) { c.placeholders.push('cta'); }
  const t = filled(label) ? clip(label!.trim(), LIMITS.cta) : '[Add call to action]'
  const fs = 38 * c.u
  const w = Math.min(maxW, Math.max(260 * c.u, t.length * fs * 0.62 + 80 * c.u)), h = 84 * c.u
  c.nodes.push({ type: 'rect', x, y, width: w, height: h, fill: c.brand.accent, radius: h / 2, opacity: filled(label) ? 1 : 0.55 })
  c.nodes.push({ type: 'text', x, y, width: w, height: h, text: t, fontSize: fs, fontFamily: c.brand.fontHeading, fontStyle: 'bold', fill: c.brand.text.onAccent, align: 'center', verticalAlign: 'middle', maxLines: 1, placeholder: !filled(label) })
}

/** Media/text split: wide formats put media on the right, tall and square ones put it on top. */
function split(c: Ctx) {
  const { w, h, m } = c
  if (!c.tall) { const mw = Math.round(w * 0.42); return { media: { x: w - m - mw, y: c.top, width: mw, height: h - c.top - m }, text: { x: m, y: c.top, width: w - mw - m * 3, height: h - c.top - m * 1.2 } } }
  const mh = Math.round(h * (h / w > 1.5 ? 0.38 : 0.42))
  return { media: { x: m, y: c.top, width: w - m * 2, height: mh }, text: { x: m, y: c.top + mh + m * 0.6, width: w - m * 2, height: h - (c.top + mh + m * 0.6) - m } }
}

/** A blocked layout shows only a notice (never the content it was asked to draw). */
function blockedLayout(base: Layout, brand: BrandSlots, reason: 'permission' | 'invalid', message: string): Layout {
  const u = Math.sqrt(base.width * base.height) / 1080
  const m = base.width * 0.08
  return { ...base, background: brand.neutralDark, blocked: { reason, message }, nodes: [{ type: 'text', x: m, y: m, width: base.width - m * 2, height: base.height - m * 2, text: message, fontSize: 40 * u, fontFamily: brand.fontBody, fill: brand.text.onDark, align: 'center', verticalAlign: 'middle', placeholder: true }] }
}

export function buildTemplateLayout(id: TemplateId, size: SizeId, brand: BrandSlots, rawInput: unknown): Layout {
  const { width: w, height: h } = SIZES[size]
  const input = (rawInput && typeof rawInput === 'object' ? rawInput : {}) as any
  const v = validateTemplateInputs(id, input, size)
  const base: Layout = { templateId: id, size, width: w, height: h, background: brand.neutralLight, nodes: [], placeholders: [], disclosures: [] }
  if (!v.ok) return blockedLayout(base, brand, 'invalid', v.errors.join('; '))
  // Scale by the geometric mean so wide cards (1200x630) and tall stories (1080x1920) get readable type, not the short side's.
  const u = Math.sqrt(w * h) / 1080
  const m0 = Math.round(Math.min(w, h) * 0.07)
  const c: Ctx = { w, h, u, m: m0, top: Math.max(m0 * 2.2, m0 * 0.9 + 84 * u), brand, nodes: base.nodes, placeholders: base.placeholders, disclosures: base.disclosures, tall: h / w >= 0.9 }
  const finish = (): Layout => ({ ...base, nodes: c.nodes })
  const light = brand.text.onLight, dark = brand.text.onDark

  switch (id) {
    case 'social-post': {
      base.background = brand.primary
      const s = split(c)
      mediaSlot(c, 'imageUrl', input.imageUrl, s.media, 'Add image')
      logoRow(c, brand.text.onPrimary)
      slot(c, 'headline', input.headline, 'Add headline', { ...s.text, height: s.text.height * 0.5, fontSize: (c.tall ? 74 : 60) * u, fill: brand.text.onPrimary, maxLines: 4, verticalAlign: 'top', role: 'heading' }, LIMITS.headline)
      if (filled(input.subhead)) text(c, { ...s.text, y: s.text.y + s.text.height * 0.5, height: s.text.height * 0.25, text: clip(input.subhead.trim(), LIMITS.subhead), fontSize: 34 * u, fill: brand.text.onPrimary, role: 'body', maxLines: 3, opacity: 0.9 })
      cta(c, input.cta, s.text.x, s.text.y + s.text.height - 84 * u, s.text.width)
      break
    }
    case 'ad-creative': {
      base.background = brand.neutralDark
      const s = split(c)
      mediaSlot(c, 'imageUrl', input.imageUrl, s.media, 'Add product or offer image')
      logoRow(c, dark)
      slot(c, 'headline', input.headline, 'Add headline', { ...s.text, height: s.text.height * 0.4, fontSize: (c.tall ? 74 : 62) * u, fill: dark, maxLines: 3, verticalAlign: 'top', role: 'heading' }, LIMITS.headline)
      if (filled(input.offer)) {
        const oy = s.text.y + s.text.height * 0.42, oh = s.text.height * 0.2
        c.nodes.push({ type: 'rect', x: s.text.x, y: oy, width: s.text.width, height: oh, fill: brand.accent, radius: 20 * u })
        text(c, { x: s.text.x + 24 * u, y: oy, width: s.text.width - 48 * u, height: oh, text: clip(input.offer.trim(), LIMITS.text), fontSize: 40 * u, fill: brand.text.onAccent, verticalAlign: 'middle', maxLines: 2, role: 'heading' })
      }
      cta(c, input.cta, s.text.x, s.text.y + s.text.height - 84 * u - (filled(input.disclaimer) ? 40 * u : 0), s.text.width)
      if (filled(input.disclaimer)) text(c, { x: s.text.x, y: s.text.y + s.text.height - 34 * u, width: s.text.width, height: 34 * u, text: clip(input.disclaimer.trim(), LIMITS.subhead), fontSize: 20 * u, fill: dark, opacity: 0.7, role: 'body', maxLines: 1 })
      break
    }
    case 'product-promo': {
      base.background = brand.neutralLight
      const s = split(c)
      mediaSlot(c, 'imageUrl', input.imageUrl, s.media, 'Add product photo')
      logoRow(c, light)
      slot(c, 'productName', input.productName, 'Add product name', { ...s.text, height: s.text.height * 0.3, fontSize: (c.tall ? 70 : 58) * u, fill: light, maxLines: 2, verticalAlign: 'top', role: 'heading' }, LIMITS.headline)
      if (filled(input.benefit)) text(c, { ...s.text, y: s.text.y + s.text.height * 0.3, height: s.text.height * (filled(input.price) ? 0.2 : 0.4), text: clip(input.benefit.trim(), LIMITS.text), fontSize: 34 * u, fill: light, role: 'body', maxLines: 3 })
      if (filled(input.price)) text(c, { x: s.text.x, y: s.text.y + s.text.height - 84 * u - 100 * u, width: s.text.width, height: 90 * u, text: input.price.trim(), fontSize: 76 * u, fill: brand.primary, role: 'heading', maxLines: 1, verticalAlign: 'middle' })
      cta(c, input.cta, s.text.x, s.text.y + s.text.height - 84 * u, s.text.width)
      break
    }
    case 'service-promo': {
      base.background = brand.primary
      logoRow(c, brand.text.onPrimary)
      const x = c.m, ww = w - c.m * 2
      slot(c, 'serviceName', input.serviceName, 'Add service name', { x, y: c.top, width: ww, height: h * 0.2, fontSize: (c.tall ? 76 : 56) * u, fill: brand.text.onPrimary, maxLines: 2, verticalAlign: 'top', role: 'heading' }, LIMITS.headline)
      const bens = (Array.isArray(input.benefits) ? input.benefits : []).filter(filled).slice(0, LIMITS.bullets) as string[]
      if (!bens.length) c.placeholders.push('benefits')
      const list = bens.length ? bens : ['Add a benefit', 'Add a benefit', 'Add a benefit']
      const top = c.top + h * 0.22, rowH = Math.min(110 * u, (h * (c.tall ? 0.42 : 0.3)) / list.length)
      list.forEach((b, i) => {
        const y = top + i * rowH
        c.nodes.push({ type: 'ellipse', x: x, y: y + rowH * 0.28, width: rowH * 0.36, height: rowH * 0.36, fill: brand.accent })
        text(c, { x: x + rowH * 0.6, y, width: ww - rowH * 0.6, height: rowH, text: bens.length ? clip(b.trim(), LIMITS.bullet) : `[${b}]`, fontSize: 36 * u, fill: brand.text.onPrimary, role: 'body', verticalAlign: 'middle', maxLines: 2, placeholder: !bens.length, opacity: bens.length ? 1 : 0.55 })
      })
      if (filled(input.areaServed)) text(c, { x, y: h - c.m * 1.2 - 84 * u - 50 * u, width: ww, height: 40 * u, text: `Serving ${clip(input.areaServed.trim(), 60)}`, fontSize: 28 * u, fill: brand.text.onPrimary, role: 'body', opacity: 0.85, maxLines: 1 })
      cta(c, input.cta, x, h - c.m * 1.2 - 84 * u, ww)
      break
    }
    case 'testimonial': {
      if (input.permissionToQuote !== true) return { ...blockedLayout(base, brand, 'permission', 'This quote can only be used once the customer has given permission to quote it.'), placeholders: ['permissionToQuote'] }
      base.background = brand.neutralDark
      logoRow(c, dark)
      const x = c.m, ww = w - c.m * 2
      text(c, { x, y: c.top - 20 * u, width: 200 * u, height: 220 * u, text: '\u201C', fontSize: 240 * u, fill: brand.accent, role: 'heading', maxLines: 1 })
      slot(c, 'quote', input.quote, 'Add the customer quote', { x, y: c.top + 130 * u, width: ww, height: h * (c.tall ? 0.4 : 0.34), fontSize: (c.tall ? 60 : 46) * u, fill: dark, fontStyle: 'italic', maxLines: 8, verticalAlign: 'top', role: 'body', lineHeight: 1.3 }, LIMITS.quote)
      slot(c, 'author', input.author, 'Add the customer name', { x, y: h - c.m * 1.8, width: ww, height: 50 * u, fontSize: 36 * u, fill: brand.accent, maxLines: 1, role: 'heading' }, LIMITS.author)
      base.disclosures.push('Quoted with the customer\u2019s permission.')
      break
    }
    case 'before-after': {
      base.background = brand.neutralDark
      logoRow(c, dark)
      const gap = 24 * u, top = c.top, bottom = c.m * 2.2
      const avail = { w: w - c.m * 2, h: h - top - bottom }
      const stacked = !c.tall ? false : h / w >= 1.2
      const bw = stacked ? avail.w : (avail.w - gap) / 2, bh = stacked ? (avail.h - gap) / 2 : avail.h
      const b1 = { x: c.m, y: top, width: bw, height: bh }, b2 = stacked ? { x: c.m, y: top + bh + gap, width: bw, height: bh } : { x: c.m + bw + gap, y: top, width: bw, height: bh }
      mediaSlot(c, 'beforeUrl', input.beforeUrl, b1, 'Add before image'); mediaSlot(c, 'afterUrl', input.afterUrl, b2, 'Add after image')
      for (const [b, label, fill, tx] of [[b1, 'BEFORE', brand.secondary, brand.text.onSecondary], [b2, 'AFTER', brand.accent, brand.text.onAccent]] as const) {
        c.nodes.push({ type: 'rect', x: b.x + 16 * u, y: b.y + 16 * u, width: 170 * u, height: 54 * u, fill, radius: 27 * u })
        text(c, { x: b.x + 16 * u, y: b.y + 16 * u, width: 170 * u, height: 54 * u, text: label, fontSize: 26 * u, fill: tx, align: 'center', verticalAlign: 'middle', maxLines: 1, role: 'heading' })
      }
      if (filled(input.caption)) text(c, { x: c.m, y: h - bottom + 20 * u, width: avail.w, height: bottom - 40 * u, text: clip(input.caption.trim(), LIMITS.text), fontSize: 30 * u, fill: dark, role: 'body', maxLines: 2, verticalAlign: 'middle' })
      base.disclosures.push('Before/after images are the customer\u2019s own examples supplied for this graphic.')
      break
    }
    case 'statistic': {
      base.background = brand.neutralDark
      logoRow(c, dark)
      const x = c.m, ww = w - c.m * 2
      slot(c, 'title', input.title, 'Add title', { x, y: c.top, width: ww, height: 110 * u, fontSize: 52 * u, fill: dark, maxLines: 2, verticalAlign: 'top', role: 'heading' }, LIMITS.headline)
      c.placeholders = c.placeholders.filter((p) => p !== 'title') // title is optional context, not required
      base.placeholders.splice(0, base.placeholders.length, ...c.placeholders)
      const stats: StatInput[] = Array.isArray(input.stats) ? input.stats.slice(0, LIMITS.stats) : []
      if (!stats.length) { c.placeholders.push('stats'); mediaSlot(c, 'stats', undefined, { x, y: c.top + 110 * u, width: ww, height: h * 0.45 }, 'Add at least one statistic with its source') }
      const cols = c.tall ? 1 : Math.min(stats.length || 1, 2)
      const rows = Math.ceil((stats.length || 1) / cols)
      const area = { x, y: c.top + 110 * u, w: ww, h: h - c.top - 110 * u - c.m * 1.6 }
      const cw = (area.w - (cols - 1) * 24 * u) / cols, ch = (area.h - (rows - 1) * 24 * u) / rows
      stats.forEach((st, i) => {
        const cx = area.x + (i % cols) * (cw + 24 * u), cy = area.y + Math.floor(i / cols) * (ch + 24 * u)
        c.nodes.push({ type: 'rect', x: cx, y: cy, width: cw, height: ch, fill: 'rgba(255,255,255,0.06)', stroke: brand.accent, strokeWidth: 2 * u, radius: 22 * u })
        const vs = Math.min(110 * u, ch * 0.42)
        text(c, { x: cx + 24 * u, y: cy + 10 * u, width: cw - 48 * u, height: ch * 0.46, text: clip(String(st.value), LIMITS.statValue), fontSize: vs, fill: brand.accent, maxLines: 1, verticalAlign: 'middle', role: 'heading' })
        text(c, { x: cx + 24 * u, y: cy + ch * 0.54, width: cw - 48 * u, height: ch * 0.24, text: clip(String(st.label), LIMITS.statLabel), fontSize: 30 * u, fill: dark, maxLines: 2, role: 'body' })
        const tag = st.kind === 'estimate' ? 'ESTIMATE' : `Source: ${clip(String(st.source ?? ''), 50)}`
        text(c, { x: cx + 24 * u, y: cy + ch - 46 * u, width: cw - 48 * u, height: 34 * u, text: tag, fontSize: 22 * u, fill: dark, opacity: 0.75, maxLines: 1, role: 'body', fontStyle: st.kind === 'estimate' ? 'bold' : 'normal' })
      })
      if (stats.some((s) => s.kind === 'estimate')) base.disclosures.push('Figures marked ESTIMATE are estimates, not measured facts.')
      if (stats.some((s) => s.kind === 'fact')) base.disclosures.push('Figures with a source are as published by that source.')
      break
    }
    case 'website-mockup': {
      base.background = brand.neutralDark
      logoRow(c, dark)
      const top = c.top, bottom = c.m * 2.4, gap = 28 * u
      const avail = { w: w - c.m * 2, h: h - top - bottom }
      const stacked = h / w >= 1.2
      const bw = stacked ? avail.w : (avail.w - gap) / 2, bh = stacked ? (avail.h - gap) / 2 : avail.h
      const frames = [
        { x: c.m, y: top, label: 'Current site', url: input.currentUrl, name: 'currentUrl', hint: 'Add current site screenshot' },
        { x: stacked ? c.m : c.m + bw + gap, y: stacked ? top + bh + gap : top, label: 'Proposed redesign', url: input.proposedUrl, name: 'proposedUrl', hint: 'Add proposed design image' },
      ]
      frames.forEach((f, i) => {
        const bar = 48 * u
        c.nodes.push({ type: 'rect', x: f.x, y: f.y, width: bw, height: bh, fill: brand.neutralLight, radius: 18 * u })
        c.nodes.push({ type: 'rect', x: f.x, y: f.y, width: bw, height: bar, fill: i ? brand.accent : brand.secondary, radius: 18 * u })
        ;[0, 1, 2].forEach((d) => c.nodes.push({ type: 'ellipse', x: f.x + 18 * u + d * 24 * u, y: f.y + bar / 2 - 7 * u, width: 14 * u, height: 14 * u, fill: i ? brand.text.onAccent : brand.text.onSecondary, opacity: 0.7 }))
        text(c, { x: f.x + 110 * u, y: f.y, width: bw - 130 * u, height: bar, text: f.label, fontSize: 22 * u, fill: i ? brand.text.onAccent : brand.text.onSecondary, verticalAlign: 'middle', maxLines: 1, role: 'heading' })
        mediaSlot(c, f.name, f.url, { x: f.x + 8 * u, y: f.y + bar + 8 * u, width: bw - 16 * u, height: bh - bar - 16 * u }, f.hint, 10 * u)
      })
      const caption = [filled(input.siteName) ? input.siteName.trim() : '', filled(input.note) ? input.note.trim() : ''].filter(Boolean).join(' \u2014 ')
      if (caption) text(c, { x: c.m, y: h - bottom + 20 * u, width: avail.w, height: bottom - 40 * u, text: clip(caption, LIMITS.text), fontSize: 30 * u, fill: dark, role: 'body', maxLines: 2, verticalAlign: 'middle' })
      base.disclosures.push('The proposed design is a mockup, not a finished site.')
      break
    }
    case 'sales-slide': {
      base.background = brand.neutralLight
      c.nodes.push({ type: 'rect', x: 0, y: 0, width: 22 * u, height: h, fill: brand.primary })
      logoRow(c, light)
      const x = c.m * 1.6, ww = w - x - c.m
      slot(c, 'title', input.title, 'Add slide title', { x, y: c.top, width: ww, height: 150 * u, fontSize: 74 * u, fill: light, maxLines: 2, verticalAlign: 'top', role: 'heading' }, LIMITS.headline)
      const bs = (Array.isArray(input.bullets) ? input.bullets : []).filter(filled).slice(0, LIMITS.bullets) as string[]
      if (!bs.length) c.placeholders.push('bullets')
      const list = bs.length ? bs : ['Add a point', 'Add a point', 'Add a point']
      const rowH = Math.min(100 * u, (h * 0.5) / list.length), top = c.top + 190 * u
      list.forEach((b, i) => {
        const y = top + i * rowH
        c.nodes.push({ type: 'rect', x, y: y + rowH * 0.36, width: 18 * u, height: 18 * u, fill: brand.accent, radius: 4 * u })
        text(c, { x: x + 44 * u, y, width: ww - 44 * u, height: rowH, text: bs.length ? clip(b.trim(), LIMITS.bullet) : `[${b}]`, fontSize: 40 * u, fill: light, role: 'body', verticalAlign: 'middle', maxLines: 2, placeholder: !bs.length, opacity: bs.length ? 1 : 0.55 })
      })
      if (filled(input.footer)) text(c, { x, y: h - c.m * 1.3, width: ww, height: 40 * u, text: clip(input.footer.trim(), LIMITS.text), fontSize: 24 * u, fill: light, opacity: 0.7, role: 'body', maxLines: 1 })
      break
    }
  }
  base.placeholders = [...new Set(c.placeholders)]
  return finish()
}

/** Export is allowed only when nothing is blocked and no required input is still a placeholder. */
export function exportStatus(layout: Layout): { ok: boolean; reason?: string } {
  if (layout.blocked) return { ok: false, reason: layout.blocked.message }
  if (layout.placeholders.length) return { ok: false, reason: `Still showing placeholders for: ${layout.placeholders.join(', ')}` }
  return { ok: true }
}
