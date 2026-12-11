/**
 * Rule-based template recommendations (no AI, no network). Scores each template from the contact's industry,
 * the pictures that really exist, the purpose and the channel, then picks 3-6 that look different from one another
 * (different layout or category). It only ever suggests a template; it never fills in business information.
 */
import { industryOf, type ThumbData } from './data'
import { TEMPLATES, type Purpose, type Slot, type ThumbTemplate } from './templates'

export interface RecommendContext { purpose?: Purpose; channel?: 'email' | 'social' | 'sms' | 'landing' | 'print'; aspect?: 'wide' | 'square' | 'tall'; existingCustomer?: boolean; hasQr?: boolean }
export interface Recommendation { template: ThumbTemplate; score: number; reasons: string[]; missing: Slot[] }

const have = (d: ThumbData): Record<Slot, boolean> => ({ screenshot: !!d.screenshotUrl, presenter: !!d.presenterUrl, logo: !!d.logoUrl, photo: !!(d.photoUrls[0] || d.productUrls[0] || d.serviceUrls[0]), contact: !!d.contactPhotoUrl, before: !!d.beforeUrl, after: !!d.afterUrl, qr: !!d.qrUrl })

export function scoreTemplates(d: ThumbData, ctx: RecommendContext = {}): Recommendation[] {
  const industry = industryOf(`${d.industry} ${d.businessName}`)
  const purpose: Purpose = ctx.purpose ?? (ctx.existingCustomer ? 'customer' : 'prospect')
  const h = have(d)
  return TEMPLATES.map((t) => {
    let score = 0
    const reasons: string[] = []
    const missing = t.needs.filter((s) => !h[s])
    if (industry !== 'general' && t.industries.includes(industry)) { score += 40; reasons.push(`Made for ${industry.replace('-', ' ')} businesses`) }
    else if (t.industries.includes('general')) score += 8
    else if (industry !== 'general') score -= 12 // an industry template for a different industry
    if (t.purposes.includes(purpose)) { score += 18; reasons.push(purpose === 'customer' ? 'Suits an existing customer' : 'Suits a new prospect') }
    else score -= 6
    for (const s of t.needs) { if (h[s]) { score += 9; reasons.push(`Uses their ${s === 'screenshot' ? 'website screenshot' : s === 'contact' ? 'contact photo' : s}`) } else score -= s === 'logo' ? 0 : 11 }
    if (t.needs.every((s) => h[s] || s === 'logo')) score += 10
    if (t.animation && ctx.channel === 'email') { score += 4; reasons.push('Animated for email') }
    if (t.layout === 'qr-card') score += ctx.channel === 'print' ? 25 : h.qr ? 0 : -30
    if (ctx.channel === 'print' && t.layout !== 'qr-card') score -= 5
    if (d.firstName && /\{\{(firstName|fullName)\}\}/.test(t.headlines[0])) { score += 5; reasons.push('Uses their name') }
    if (ctx.aspect === 'tall' && t.layout === 'before-after') score -= 3
    return { template: t, score, reasons: reasons.slice(0, 3), missing }
  }).sort((a, b) => b.score - a.score || a.template.number - b.template.number)
}

/** 3-6 genuinely different suggestions: at most one per layout first, then fill by score. */
export function recommendTemplates(d: ThumbData, ctx: RecommendContext = {}, count = 4): Recommendation[] {
  const n = Math.max(3, Math.min(6, count))
  // A QR card without a QR is never suggested unless the thumbnail is for print, where the card is the point.
  const ranked = scoreTemplates(d, ctx).filter((r) => r.score > -20 && (r.template.layout !== 'qr-card' || !!d.qrUrl || ctx.channel === 'print'))
  const out: Recommendation[] = []
  const layouts = new Set<string>()
  for (const r of ranked) if (!layouts.has(r.template.layout) && out.length < n) { layouts.add(r.template.layout); out.push(r) }
  for (const r of ranked) if (out.length < n && !out.includes(r)) out.push(r)
  return out
}
