/**
 * Data-driven storyboards for the business video templates. Pure: a typed props object goes in, a list of scenes comes
 * out, and `StoryboardVideo.tsx` animates the scenes with Remotion. No invented content: a missing input becomes a
 * visible "[Add ...]" placeholder scene field and `placeholders` lists it; every number carries a fact (with source) or
 * estimate label.
 */

export type VideoId = 'business-audit' | 'business-intro' | 'promo' | 'website-demo' | 'competitor-comparison' | 'business-stats' | 'proposal' | 'intro-outro' | 'animated-infographic'
export type VideoFormat = 'landscape' | 'square' | 'vertical'
export const VIDEO_FORMATS: Record<VideoFormat, { width: number; height: number }> = { landscape: { width: 1920, height: 1080 }, square: { width: 1080, height: 1080 }, vertical: { width: 1080, height: 1920 } }
export const FPS = 30

export interface Figure { value: string; label: string; kind: 'fact' | 'estimate'; source?: string }
export interface BarRow { label: string; value: number; unit?: string; highlight?: boolean }

export interface VideoPropsMap {
  'business-audit': { businessName?: string; findings?: { title: string; detail?: string }[]; score?: { value: number; max: number; kind: 'fact' | 'estimate'; source?: string }; cta?: string }
  'business-intro': { businessName?: string; tagline?: string; offerings?: string[]; location?: string; logoUrl?: string; cta?: string }
  promo: { name?: string; offerKind?: 'product' | 'service'; benefit?: string; points?: string[]; price?: string; imageUrl?: string; cta?: string }
  'website-demo': { siteName?: string; currentImageUrl?: string; proposedImageUrl?: string; improvements?: string[]; cta?: string }
  'competitor-comparison': { title?: string; metrics?: { label: string; rows: BarRow[]; unit?: string; kind: 'fact' | 'estimate'; source?: string }[] }
  'business-stats': { businessName?: string; stats?: Figure[]; cta?: string }
  proposal: { businessName?: string; preparedFor?: string; summary?: string; deliverables?: string[]; timeline?: { step: string; when: string }[]; price?: string; cta?: string }
  'intro-outro': { mode?: 'intro' | 'outro'; businessName?: string; tagline?: string; website?: string; cta?: string }
  'animated-infographic': { title?: string; bars?: BarRow[]; kind?: 'fact' | 'estimate'; source?: string; takeaway?: string }
}

export type Scene = { frames: number } & (
  | { kind: 'title'; title: string; subtitle?: string; imageUrl?: string; placeholder?: boolean }
  | { kind: 'bullets'; heading: string; items: { text: string; placeholder?: boolean }[] }
  | { kind: 'stat'; value: string; label: string; tag: 'fact' | 'estimate'; source?: string; placeholder?: boolean }
  | { kind: 'bars'; heading: string; rows: BarRow[]; tag: 'fact' | 'estimate'; source?: string; placeholder?: boolean }
  | { kind: 'split'; heading: string; leftLabel: string; rightLabel: string; leftUrl?: string; rightUrl?: string }
  | { kind: 'cta'; title: string; line?: string; placeholder?: boolean }
)

export interface Storyboard { id: VideoId; format: VideoFormat; fps: number; width: number; height: number; scenes: Scene[]; durationInFrames: number; placeholders: string[]; disclosures: string[] }
export interface VideoValidation { ok: boolean; errors: string[]; missing: string[] }

export const VIDEO_META: { id: VideoId; label: string; required: string[] }[] = [
  { id: 'business-audit', label: 'Personalised business audit video', required: ['businessName', 'findings'] },
  { id: 'business-intro', label: 'Business intro', required: ['businessName', 'offerings'] },
  { id: 'promo', label: 'Product / service promo', required: ['name', 'benefit'] },
  { id: 'website-demo', label: 'Website improvement demo', required: ['siteName', 'currentImageUrl', 'proposedImageUrl'] },
  { id: 'competitor-comparison', label: 'Animated competitor comparison', required: ['metrics'] },
  { id: 'business-stats', label: 'Animated business statistics', required: ['stats'] },
  { id: 'proposal', label: 'Proposal video', required: ['businessName', 'summary', 'deliverables'] },
  { id: 'intro-outro', label: 'Intro / outro', required: ['businessName'] },
  { id: 'animated-infographic', label: 'Animated infographic', required: ['title', 'bars'] },
]

const filled = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '\u2026' : s)
const url = (v: unknown) => typeof v === 'string' && /^(https?:\/\/|data:image\/|blob:|\/)/i.test(v) && v.length <= 2048

function checkFigure(errors: string[], path: string, f: any) {
  if (!f || typeof f !== 'object') { errors.push(`${path} must be an object`); return }
  if (f.kind !== 'fact' && f.kind !== 'estimate') errors.push(`${path}.kind must be "fact" or "estimate"`)
  if (f.kind === 'fact' && !filled(f.source)) errors.push(`${path} is marked as a fact, so it needs a source`)
}
const checkBars = (errors: string[], path: string, rows: unknown) => {
  if (!Array.isArray(rows)) { errors.push(`${path} must be a list`); return }
  if (rows.length > 6) errors.push(`${path} has more than 6 rows`)
  rows.forEach((r: any, i) => { if (!r || !filled(r.label) || typeof r.value !== 'number' || !Number.isFinite(r.value) || r.value < 0) errors.push(`${path}[${i}] needs a label and a non-negative number`) })
}

export function validateVideoProps(id: VideoId, input: unknown): VideoValidation {
  const meta = VIDEO_META.find((m) => m.id === id)
  if (!meta) return { ok: false, errors: [`Unknown video "${id}"`], missing: [] }
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, any>
  const errors: string[] = [], missing: string[] = []
  const text = (k: string, max: number) => { const v = o[k]; if (v == null || v === '') return; if (typeof v !== 'string') errors.push(`${k} must be text`); else if (v.length > max) errors.push(`${k} is longer than ${max} characters`) }
  const list = (k: string, max: number, item: number) => { const v = o[k]; if (v == null) return; if (!Array.isArray(v)) { errors.push(`${k} must be a list`); return } if (v.length > max) errors.push(`${k} has more than ${max} items`); v.forEach((x, i) => { if (typeof x !== 'string') errors.push(`${k}[${i}] must be text`); else if (x.length > item) errors.push(`${k}[${i}] is longer than ${item} characters`) }) }
  const image = (k: string) => { const v = o[k]; if (v != null && v !== '' && !url(v)) errors.push(`${k} must be an image URL`) }
  for (const k of ['businessName', 'siteName', 'name', 'preparedFor', 'title']) text(k, 80)
  for (const k of ['tagline', 'benefit', 'summary', 'takeaway', 'location']) text(k, 160)
  for (const k of ['cta', 'price', 'website']) text(k, 40)
  image('logoUrl'); image('imageUrl'); image('currentImageUrl'); image('proposedImageUrl')
  list('offerings', 6, 80); list('points', 6, 80); list('improvements', 6, 90); list('deliverables', 6, 90)
  if (id === 'business-audit') {
    if (o.findings != null) {
      if (!Array.isArray(o.findings)) errors.push('findings must be a list')
      else { if (o.findings.length > 5) errors.push('findings has more than 5 items'); o.findings.forEach((f: any, i: number) => { if (!f || !filled(f.title) || f.title.length > 90) errors.push(`findings[${i}].title is required (max 90 characters)`) }) }
    }
    if (o.score != null) { const s = o.score; if (typeof s.value !== 'number' || typeof s.max !== 'number' || s.max <= 0 || s.value < 0 || s.value > s.max) errors.push('score needs value between 0 and max'); checkFigure(errors, 'score', s) }
  }
  if (id === 'business-stats') {
    if (o.stats != null) { if (!Array.isArray(o.stats)) errors.push('stats must be a list'); else { if (o.stats.length > 5) errors.push('stats has more than 5 items'); o.stats.forEach((s: any, i: number) => { checkFigure(errors, `stats[${i}]`, s); if (!s || !filled(s.value) || !filled(s.label)) errors.push(`stats[${i}] needs a value and a label`) }) } }
  }
  if (id === 'competitor-comparison' && o.metrics != null) {
    if (!Array.isArray(o.metrics)) errors.push('metrics must be a list')
    else { if (o.metrics.length > 4) errors.push('metrics has more than 4 items'); o.metrics.forEach((m: any, i: number) => { if (!m || !filled(m.label)) errors.push(`metrics[${i}].label is required`); checkFigure(errors, `metrics[${i}]`, m); checkBars(errors, `metrics[${i}].rows`, m?.rows) }) }
  }
  if (id === 'animated-infographic') {
    if (o.bars != null) { checkBars(errors, 'bars', o.bars); checkFigure(errors, 'infographic', { kind: o.kind, source: o.source }) }
  }
  if (id === 'proposal' && o.timeline != null) {
    if (!Array.isArray(o.timeline)) errors.push('timeline must be a list')
    else { if (o.timeline.length > 5) errors.push('timeline has more than 5 items'); o.timeline.forEach((t: any, i: number) => { if (!t || !filled(t.step) || !filled(t.when)) errors.push(`timeline[${i}] needs a step and a time`) }) }
  }
  if (id === 'intro-outro' && o.mode != null && o.mode !== 'intro' && o.mode !== 'outro') errors.push('mode must be "intro" or "outro"')
  if (id === 'promo' && o.offerKind != null && o.offerKind !== 'product' && o.offerKind !== 'service') errors.push('offerKind must be "product" or "service"')
  for (const k of meta.required) {
    const v = o[k]
    if (Array.isArray(v) ? v.length === 0 : !(typeof v === 'string' ? filled(v) : v != null)) missing.push(k)
  }
  return { ok: errors.length === 0, errors, missing }
}

const S = 30 // frames per second
const sec = (n: number) => Math.round(n * S)

/** Builds the scene list. Returns a storyboard with `placeholders` for anything still missing; invalid input throws. */
export function buildStoryboard(id: VideoId, input: unknown, format: VideoFormat = 'landscape'): Storyboard {
  const v = validateVideoProps(id, input)
  if (!v.ok) throw new Error(`Invalid video props: ${v.errors.join('; ')}`)
  const o = (input && typeof input === 'object' ? input : {}) as any
  const placeholders: string[] = [], disclosures: string[] = []
  const val = (name: string, value: unknown, hint: string): { text: string; ph: boolean } => {
    if (filled(value)) return { text: (value as string).trim(), ph: false }
    placeholders.push(name); return { text: `[${hint}]`, ph: true }
  }
  const items = (name: string, arr: unknown, hint: string, max = 6): { text: string; placeholder?: boolean }[] => {
    const a = (Array.isArray(arr) ? arr : []).filter(filled).slice(0, max) as string[]
    if (a.length) return a.map((text) => ({ text: clip(text.trim(), 90) }))
    placeholders.push(name); return [{ text: `[${hint}]`, placeholder: true }, { text: `[${hint}]`, placeholder: true }]
  }
  const ctaScene = (name: string, label: unknown, line?: string): Scene => { const c = val(name, label, 'Add call to action'); return { kind: 'cta', title: c.text, line, placeholder: c.ph, frames: sec(3) } }
  const tagOf = (f: { kind?: string }) => (f.kind === 'estimate' ? 'estimate' as const : 'fact' as const)
  const noteTags = (kinds: string[]) => { if (kinds.includes('estimate')) disclosures.push('Figures marked ESTIMATE are estimates, not measured facts.'); if (kinds.includes('fact')) disclosures.push('Figures with a source are as published by that source.') }
  const scenes: Scene[] = []

  switch (id) {
    case 'business-audit': {
      const name = val('businessName', o.businessName, 'Business name')
      scenes.push({ kind: 'title', title: name.text, subtitle: 'Quick online presence review', placeholder: name.ph, frames: sec(3) })
      const fs = (Array.isArray(o.findings) ? o.findings : []).filter((f: any) => filled(f?.title))
      if (!fs.length) placeholders.push('findings')
      scenes.push({ kind: 'bullets', heading: 'What we noticed', items: fs.length ? fs.slice(0, 5).map((f: any) => ({ text: clip(f.title.trim(), 90) })) : [{ text: '[Add a finding]', placeholder: true }, { text: '[Add a finding]', placeholder: true }], frames: sec(2 + Math.max(2, fs.length) * 1.6) })
      if (o.score) { scenes.push({ kind: 'stat', value: `${o.score.value}/${o.score.max}`, label: 'Overall score', tag: tagOf(o.score), source: o.score.source, frames: sec(4) }); noteTags([o.score.kind]) }
      scenes.push(ctaScene('cta', o.cta, 'Happy to walk you through it'))
      break
    }
    case 'business-intro': {
      const name = val('businessName', o.businessName, 'Business name')
      scenes.push({ kind: 'title', title: name.text, subtitle: filled(o.tagline) ? o.tagline.trim() : undefined, imageUrl: filled(o.logoUrl) ? o.logoUrl : undefined, placeholder: name.ph, frames: sec(3.5) })
      scenes.push({ kind: 'bullets', heading: filled(o.location) ? `What we do in ${o.location.trim()}` : 'What we do', items: items('offerings', o.offerings, 'Add an offering'), frames: sec(5) })
      scenes.push(ctaScene('cta', o.cta))
      break
    }
    case 'promo': {
      const name = val('name', o.name, o.offerKind === 'service' ? 'Add service name' : 'Add product name')
      scenes.push({ kind: 'title', title: name.text, imageUrl: filled(o.imageUrl) ? o.imageUrl : undefined, placeholder: name.ph, frames: sec(3) })
      const b = val('benefit', o.benefit, 'Add the main benefit')
      scenes.push({ kind: 'bullets', heading: b.text, items: items('points', o.points, 'Add a selling point', 4), frames: sec(5) })
      if (filled(o.price)) scenes.push({ kind: 'stat', value: o.price.trim(), label: 'Price', tag: 'fact', source: 'Set by the business', frames: sec(3) })
      scenes.push(ctaScene('cta', o.cta))
      break
    }
    case 'website-demo': {
      const name = val('siteName', o.siteName, 'Site name')
      scenes.push({ kind: 'title', title: name.text, subtitle: 'Website improvement ideas', placeholder: name.ph, frames: sec(3) })
      const cur = filled(o.currentImageUrl), prop = filled(o.proposedImageUrl)
      if (!cur) placeholders.push('currentImageUrl'); if (!prop) placeholders.push('proposedImageUrl')
      scenes.push({ kind: 'split', heading: 'Today and a proposed design', leftLabel: 'Current site', rightLabel: 'Proposed redesign', leftUrl: cur ? o.currentImageUrl : undefined, rightUrl: prop ? o.proposedImageUrl : undefined, frames: sec(6) })
      if (Array.isArray(o.improvements) && o.improvements.some(filled)) scenes.push({ kind: 'bullets', heading: 'What would change', items: items('improvements', o.improvements, 'Add an improvement'), frames: sec(5) })
      disclosures.push('The proposed design is a mockup, not a finished site.')
      scenes.push(ctaScene('cta', o.cta))
      break
    }
    case 'competitor-comparison': {
      scenes.push({ kind: 'title', title: filled(o.title) ? o.title.trim() : 'How you compare', placeholder: false, frames: sec(2.5) })
      const ms = Array.isArray(o.metrics) ? o.metrics : []
      if (!ms.length) { placeholders.push('metrics'); scenes.push({ kind: 'bars', heading: '[Add a metric with a source]', rows: [], tag: 'estimate', placeholder: true, frames: sec(4) }) }
      for (const m of ms) scenes.push({ kind: 'bars', heading: m.unit ? `${m.label} (${m.unit})` : m.label, rows: m.rows, tag: tagOf(m), source: m.source, frames: sec(5) })
      noteTags(ms.map((m: any) => m.kind))
      break
    }
    case 'business-stats': {
      const name = val('businessName', o.businessName, 'Business name')
      scenes.push({ kind: 'title', title: name.text, subtitle: 'By the numbers', placeholder: name.ph, frames: sec(2.5) })
      const st = Array.isArray(o.stats) ? o.stats : []
      if (!st.length) { placeholders.push('stats'); scenes.push({ kind: 'stat', value: '[?]', label: '[Add a statistic with its source]', tag: 'estimate', placeholder: true, frames: sec(4) }) }
      for (const s of st) scenes.push({ kind: 'stat', value: s.value.trim(), label: s.label.trim(), tag: tagOf(s), source: s.source, frames: sec(4) })
      noteTags(st.map((s: any) => s.kind))
      scenes.push(ctaScene('cta', o.cta))
      break
    }
    case 'proposal': {
      const name = val('businessName', o.businessName, 'Business name')
      scenes.push({ kind: 'title', title: name.text, subtitle: filled(o.preparedFor) ? `Proposal for ${o.preparedFor.trim()}` : 'Proposal', placeholder: name.ph, frames: sec(3) })
      const sm = val('summary', o.summary, 'Add a summary')
      scenes.push({ kind: 'bullets', heading: sm.text, items: items('deliverables', o.deliverables, 'Add a deliverable'), frames: sec(6) })
      if (Array.isArray(o.timeline) && o.timeline.length) scenes.push({ kind: 'bullets', heading: 'Timeline', items: o.timeline.slice(0, 5).map((t: any) => ({ text: `${clip(t.when.trim(), 24)}: ${clip(t.step.trim(), 70)}` })), frames: sec(5) })
      if (filled(o.price)) scenes.push({ kind: 'stat', value: o.price.trim(), label: 'Proposed investment', tag: 'fact', source: 'Set by the business', frames: sec(3.5) })
      scenes.push(ctaScene('cta', o.cta))
      break
    }
    case 'intro-outro': {
      const name = val('businessName', o.businessName, 'Business name')
      if (o.mode === 'outro') {
        scenes.push({ kind: 'cta', title: filled(o.cta) ? o.cta.trim() : name.text, line: filled(o.website) ? o.website.trim() : filled(o.tagline) ? o.tagline.trim() : undefined, placeholder: name.ph && !filled(o.cta), frames: sec(4) })
      } else scenes.push({ kind: 'title', title: name.text, subtitle: filled(o.tagline) ? o.tagline.trim() : undefined, placeholder: name.ph, frames: sec(3) })
      break
    }
    case 'animated-infographic': {
      const t = val('title', o.title, 'Add a title')
      scenes.push({ kind: 'title', title: t.text, placeholder: t.ph, frames: sec(2.5) })
      const bars: BarRow[] = Array.isArray(o.bars) ? o.bars : []
      if (!bars.length) placeholders.push('bars')
      scenes.push({ kind: 'bars', heading: bars.length ? 'The numbers' : '[Add figures with a source]', rows: bars, tag: tagOf({ kind: o.kind }), source: o.source, placeholder: !bars.length, frames: sec(6) })
      if (bars.length) noteTags([o.kind ?? 'estimate'])
      if (filled(o.takeaway)) scenes.push({ kind: 'cta', title: o.takeaway.trim(), frames: sec(3.5) })
      break
    }
  }
  const { width, height } = VIDEO_FORMATS[format]
  return { id, format, fps: FPS, width, height, scenes, durationInFrames: scenes.reduce((s, x) => s + x.frames, 0), placeholders: [...new Set(placeholders)], disclosures: [...new Set(disclosures)] }
}

/** A video may be exported only when no required input is still a placeholder. */
export function videoExportStatus(sb: Storyboard): { ok: boolean; reason?: string } {
  return sb.placeholders.length ? { ok: false, reason: `Still showing placeholders for: ${sb.placeholders.join(', ')}` } : { ok: true }
}
