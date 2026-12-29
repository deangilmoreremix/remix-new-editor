/**
 * Adapter between the app's personalization profile (the canonical token schema in
 * src/components/personalize/tokenSchema.js) and the thumbnail templates.
 * No second token format: values are read with resolveToken, text with resolveTokensInText.
 * Nothing is invented: a field with no value stays empty and templates fall back to a shorter wording.
 */
// @ts-expect-error plain JS module
import type { BrandingMode, SenderBrand } from './branding'
import type { CoLogoPos } from './brandKit'
import { resolveToken, resolveTokensInText, TOKEN_PATTERN } from '../../../../../../../components/personalize/tokenSchema.js'
import { fixPersonName, fixBusinessName } from '../../../../../../../lib/nameCase.js'

export type Industry = 'general' | 'real-estate' | 'restaurant' | 'automotive' | 'fitness' | 'beauty' | 'professional' | 'ecommerce' | 'agency'

export interface ThumbData {
  firstName: string
  lastName: string
  fullName: string
  businessName: string
  website: string
  /** Display domain, e.g. "abcdental.com". */
  domain: string
  industry: string
  location: string
  headline: string
  subtitle: string
  greeting: string
  offer: string
  cta: string
  landingUrl: string
  durationSeconds: number | null
  brandColor: string
  accentColor: string
  /** A second brand colour (used for the second end of the background). Empty = the template's own. */
  secondaryColor?: string
  brandFont: string
  /** Picture URLs. Empty string = not available (never replaced by a made-up picture). */
  logoUrl: string
  /** Second logo for co-branded thumbnails (the sender's, shown as a small badge). Empty = none. */
  coLogoUrl?: string
  /** Which corner the sender's logo badge sits in. */
  coLogoPos?: CoLogoPos
  /** Whose brand this data wears and the sender's brand, carried so Bulk can brand every contact the same way. */
  brandMode?: BrandingMode
  senderBrand?: SenderBrand
  screenshotUrl: string
  presenterUrl: string
  contactPhotoUrl: string
  photoUrls: string[]
  productUrls: string[]
  serviceUrls: string[]
  beforeUrl: string
  afterUrl: string
  qrUrl: string
  /** True for the labelled sample used by template previews; never set for real contacts. */
  isSample?: boolean
  custom: Record<string, string>
}

const clean = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim() : '')
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const hex = (v: string, fallback: string) => (HEX.test(v.trim()) ? v.trim() : fallback)

export const domainOf = (url: string): string => {
  const raw = clean(url)
  if (!raw) return ''
  try { return new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.replace(/^www\./, '') } catch { return '' }
}

/** Only https pictures, data: images and blob: pictures are accepted; javascript:, file: and the like are dropped. */
export const safeImageUrl = (u: unknown): string => {
  const s = clean(u)
  return /^(https:\/\/|data:image\/(png|jpe?g|webp|gif);|blob:)/i.test(s) ? s : ''
}

export function industryOf(raw: string): Industry {
  // "real-estate" and "real_estate" are the same trade as "real estate".
  const s = raw.toLowerCase().replace(/[-_]+/g, ' ')
  const has = (...w: string[]) => w.some((x) => s.includes(x))
  if (has('real estate', 'realtor', 'property', 'realty', 'broker')) return 'real-estate'
  if (has('restaurant', 'cafe', 'café', 'bistro', 'food', 'bar ', 'pizza', 'catering')) return 'restaurant'
  if (has('auto', 'car ', 'dealer', 'vehicle', 'motor')) return 'automotive'
  if (has('fitness', 'gym', 'trainer', 'yoga', 'crossfit')) return 'fitness'
  if (has('salon', 'beauty', 'spa', 'wellness', 'barber', 'nail')) return 'beauty'
  if (has('dental', 'dentist', 'law', 'attorney', 'account', 'clinic', 'medical', 'consult', 'insurance', 'professional')) return 'professional'
  if (has('ecommerce', 'e-commerce', 'e commerce', 'shop', 'store', 'retail', 'boutique')) return 'ecommerce'
  if (has('agency', 'marketing', 'seo', 'design studio', 'advertising')) return 'agency'
  return 'general'
}

type Profile = Record<string, any>

/** Build ThumbData from a personalization profile (what the Personalization Modal and Lead Finder store). */
export function toThumbData(profile: Profile | null | undefined, extra: Partial<ThumbData> = {}): ThumbData {
  const p = profile || {}
  const get = (k: string): string => clean(resolveToken(p, k) ?? '')
  const assets = (p.personalization?.assets || p.assets || {}) as Profile
  const urls = (list: unknown): string[] => (Array.isArray(list) ? list : []).map((x: any) => safeImageUrl(typeof x === 'string' ? x : x?.url)).filter(Boolean)
  const firstName = fixPersonName(get('firstName'))
  const lastName = fixPersonName(get('lastName'))
  const website = get('website')
  const custom: Record<string, string> = {}
  for (const [k, v] of Object.entries((p.variables || {}) as Profile)) if (clean(v) && typeof v !== 'object') custom[k] = clean(v)
  const base: ThumbData = {
    firstName, lastName,
    fullName: fixPersonName(get('fullName')) || [firstName, lastName].filter(Boolean).join(' '),
    businessName: fixBusinessName(get('businessName') || get('company')),
    website, domain: domainOf(website),
    industry: get('industry'), location: get('location'),
    headline: get('ctaHeadline') === get('callToAction') ? '' : get('ctaHeadline'),
    subtitle: get('brandDescription'), greeting: clean(custom.greeting),
    offer: get('offer'), cta: get('callToAction'),
    landingUrl: clean(p.landingUrl || p.personalization?.landingUrl), durationSeconds: null,
    brandColor: hex(get('brandColor'), ''), accentColor: hex(get('accentColor'), ''), brandFont: clean(p.brand?.font || p.brand?.fonts?.[0]),
    logoUrl: safeImageUrl(get('logoUrl')), screenshotUrl: safeImageUrl(get('websiteShotUrl')),
    presenterUrl: safeImageUrl(p.presenterUrl || assets.presenter), contactPhotoUrl: safeImageUrl(get('avatarUrl')),
    photoUrls: urls(assets.photos || assets.brandReferences), productUrls: urls(assets.products), serviceUrls: urls(assets.services),
    beforeUrl: safeImageUrl(assets.before), afterUrl: safeImageUrl(assets.after), qrUrl: '', custom,
  }
  return { ...base, ...extra }
}

/** A contact as the app's studios hold one (Video Outreach, Lead Finder results, saved business profiles, CSV rows). */
export interface ContactInput {
  firstName?: string; lastName?: string; fullName?: string
  company?: string; businessName?: string
  website?: string; industry?: string
  city?: string; location?: string
  offer?: string; cta?: string; jobTitle?: string; email?: string
  /** Any other contact or CRM fields, kept as custom values the {{token}} resolver can read. */
  custom?: Record<string, string>
}

/**
 * The ONE way a contact becomes thumbnail values, whichever screen asks (Video Outreach, the designer, bulk). It builds the
 * canonical profile and reads it with the app's own token resolver, so a name, company, location or custom field resolves
 * the same everywhere. Nothing is invented: a field the contact does not have stays empty.
 */
export function thumbDataFromContact(c: ContactInput | null | undefined, extra: Partial<ThumbData> = {}): ThumbData {
  const x = c || {}
  const v = (s: unknown) => clean(s)
  const variables: Record<string, string> = {
    ...(x.custom || {}),
    firstName: v(x.firstName), lastName: v(x.lastName), fullName: v(x.fullName),
    businessName: v(x.businessName) || v(x.company), company: v(x.company) || v(x.businessName),
    website: v(x.website), industry: v(x.industry), location: v(x.location) || v(x.city),
    offer: v(x.offer), callToAction: v(x.cta), jobTitle: v(x.jobTitle), email: v(x.email),
  }
  return toThumbData({ variables }, extra)
}

/**
 * The Personalization Modal's brand block ({ businessName, headline, offer, cta, website, logoUrl, productUrl, serviceUrl })
 * as thumbnail values. Only what is present and safe is returned; nothing is invented, and a picture address that is not
 * https, data or blob is dropped.
 */
export function brandToThumbData(b: Record<string, unknown> | null | undefined): Partial<ThumbData> {
  if (!b || typeof b !== 'object') return {}
  const out: Partial<ThumbData> = {}
  const t = (k: string) => clean(b[k])
  if (t('businessName')) out.businessName = t('businessName')
  if (t('offer')) out.offer = t('offer')
  if (t('cta')) out.cta = t('cta')
  if (t('headline') && t('headline') !== t('cta')) out.headline = t('headline')
  if (t('website')) { out.website = t('website'); out.domain = domainOf(t('website')) }
  const logo = safeImageUrl(b.logoUrl); if (logo) out.logoUrl = logo
  const product = safeImageUrl(b.productUrl); if (product) out.productUrls = [product]
  const service = safeImageUrl(b.serviceUrl); if (service) out.serviceUrls = [service]
  const shot = safeImageUrl(b.websiteShotUrl); if (shot) out.screenshotUrl = shot
  const presenter = safeImageUrl(b.presenterUrl); if (presenter) out.presenterUrl = presenter
  return out
}

/** The labelled sample used to preview templates. It is clearly not a real prospect. */
export const SAMPLE_DATA: ThumbData = {
  firstName: 'Alex', lastName: 'Morgan', fullName: 'Alex Morgan', businessName: 'Sample Business Co', website: 'https://example.com', domain: 'example.com',
  industry: '', location: 'Austin', headline: '', subtitle: '', greeting: '', offer: '20% off this month', cta: 'Watch your video', landingUrl: 'https://example.com/v/sample',
  durationSeconds: 90, brandColor: '', accentColor: '', brandFont: '', logoUrl: '', screenshotUrl: '', presenterUrl: '', contactPhotoUrl: '',
  photoUrls: [], productUrls: [], serviceUrls: [], beforeUrl: '', afterUrl: '', qrUrl: '', isSample: true, custom: {},
}

const TOKEN_KEYS: (keyof ThumbData)[] = ['firstName', 'lastName', 'fullName', 'businessName', 'domain', 'industry', 'location', 'offer', 'cta', 'headline', 'subtitle', 'greeting']

/** The profile shape resolveToken understands, built from ThumbData (used for template strings). */
export const profileOf = (d: ThumbData) => ({ variables: { ...d.custom, ...Object.fromEntries(TOKEN_KEYS.map((k) => [k, d[k] as string])), website: d.website, company: d.businessName, callToAction: d.cta } })

/** True when every {{token}} in the text has a value. */
export function tokensResolve(text: string, d: ThumbData): boolean {
  const p = profileOf(d)
  const rx = new RegExp(TOKEN_PATTERN.source, 'g')
  for (const m of text.matchAll(rx)) {
    const body = m[1].trim()
    if (/^(?:d|default)\s/.test(body)) continue // has its own quoted fallback
    const name = body.replace(/^(?:up|uppercase)\s+/, '')
    if (!clean(resolveToken(p, name) ?? '')) return false
  }
  return true
}

/** Removes anything that still looks like a token, so an unresolved {{name}} can never be exported. */
export const scrubTokens = (s: string): string => s.replace(/\{\{[^{}]*\}\}/g, '').replace(/\{[a-z_]+\}/gi, (m) => (/^\{[a-z]+(_[a-z]+)*\}$/i.test(m) ? '' : m)).replace(/\s{2,}/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/^[\s,.\-–—:]+/, '').trim()

/**
 * Pick the first wording whose tokens all resolve (ordered most to least personal), resolve it with the canonical resolver and scrub.
 * Returns '' when nothing fits, so the layout can leave the line out instead of showing a placeholder.
 */
export function pickWording(options: string[], d: ThumbData): string {
  const p = profileOf(d)
  for (const o of options) if (tokensResolve(o, d)) { const out = scrubTokens(resolveTokensInText(o, p)); if (out) return out }
  return ''
}

/** Shorten at a word boundary with an ellipsis; never cuts a surrogate pair. */
export function clampText(text: string, max: number): string {
  const chars = Array.from(text)
  if (chars.length <= max) return text
  const cut = chars.slice(0, max - 1).join('')
  const sp = cut.lastIndexOf(' ')
  return `${(sp > max * 0.5 ? cut.slice(0, sp) : cut).trimEnd()}…`
}
