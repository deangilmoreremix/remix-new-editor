/**
 * Maps the Scrapling worker's reusable business profile onto the client-form
 * fields the finder may auto-fill. Extracted facts only: nothing is invented,
 * and offers / CTAs are deliberately NOT auto-filled — they stay reviewable
 * suggestions until the user approves them (validity and ownership unknown).
 * The result goes through `mergeAutoFilledContent`, so typed values win.
 */
import type { AutoFilledValues } from './businessContentFromResearch'

type Maybe<T> = T | null | undefined
interface Sourced { value?: Maybe<string>; source_url?: Maybe<string> }
interface NamedItem { name?: Maybe<string> }

/** Every extracted fact says where it came from (page URL), how, and how sure the heuristic is (not a probability). */
export interface Sourcing { source_url: string; method?: string; confidence?: number; /** The customer corrected this row by hand. `edited_from` is the website's own wording. */ edited?: boolean; edited_from?: string }
export interface ProfileProduct extends NamedItem, Sourcing {
  description?: Maybe<string>; price?: Maybe<string>; image_url?: Maybe<string>
  /** Only what the page published; absent means not published. */
  amount?: Maybe<string>; currency?: Maybe<string>; availability?: Maybe<'in_stock' | 'out_of_stock' | 'preorder' | 'limited'>
  category?: Maybe<string>; variants?: Maybe<string[]>; item_url?: Maybe<string>; featured?: Maybe<boolean>; image_urls?: Maybe<string[]>
  area_served?: Maybe<string>
  /** Named properties the page lists as structured data (a product's features, a service's stated outputs). Never read from prose. */
  features?: Maybe<string[]>; benefits?: Maybe<string[]>
  /** Demonstration videos the item's own page publishes (never searched for). */
  video_urls?: Maybe<string[]>
  /** Where the item's page lets a shopper buy it / a customer book it. Only what the page published. */
  purchase_url?: Maybe<string>; booking_url?: Maybe<string>
}
/** `season`: the season or holiday the offer's own words name ("black friday", "winter"); absent when it names none. */
export interface ProfileOffer extends Sourcing {
  text: string; valid_until?: Maybe<string>; season?: Maybe<string>
  /** What the offer's own words state; a part it does not state is absent. */
  discount?: Maybe<string>; promo_code?: Maybe<string>; conditions?: Maybe<string>; limited?: Maybe<boolean>
}
/** A person the business itself publishes (owner, founder, team member). Listed only; never placed on a video without consent. */
export interface ProfilePerson extends Sourcing { name: string; role?: Maybe<string>; image_url?: Maybe<string> }
/** What the site says about its own history, word for word ("Founded in 1987"). */
export interface ProfileHistory extends Sourcing { text: string; year?: Maybe<number> }
export interface ProfileCta extends Sourcing {
  url: string; text: string; intent: 'booking' | 'purchase' | 'contact' | 'quote' | 'other'
  /** The kind of link, from its own words and address: reservation, appointment, booking, shopping, quote or contact. */
  detail?: Maybe<string>
}
export interface ProfileTestimonial extends Sourcing {
  text: string; author?: Maybe<string>
  /** Only when the page marked it up as a rated Review. */
  rating?: Maybe<number>
  /** 'review': structured Review markup. 'success_story': a case-study block. Absent: a quote found on the page. */
  kind?: Maybe<'review' | 'success_story'>
  /** When it was published, as the page wrote it. */
  date?: Maybe<string>
  /** The product or service it is about (or a success story's heading), when the page said. */
  about?: Maybe<string>
}
/** The average the site itself publishes. Copied, never computed here. */
export interface ProfileRatingSummary extends Sourcing { value: number; count?: Maybe<number>; best?: Maybe<number> }
export interface ProfileSellingPoint extends Sourcing { text: string; kind: string }
export interface ProfileFaq extends Sourcing { question: string; answer: string }
/** A question the site published with no answer text. Never has an answer: the customer supplies it (a `faq_answer` edit) or it stays open. */
export interface ProfileUnansweredQuestion extends Sourcing { question: string }
export interface ProfileEvent extends Sourcing { name: string; start_date?: Maybe<string>; end_date?: Maybe<string>; location?: Maybe<string>; url?: Maybe<string> }
export interface ProfileHours extends Sourcing { day: string; open?: Maybe<string>; close?: Maybe<string> }
export interface ProfileLocation extends Sourcing { location_id: string; name?: Maybe<string>; address?: Maybe<string>; city?: Maybe<string>; phone?: Maybe<string> }

export interface BeamBusinessProfile {
  name?: Maybe<string>
  category?: Maybe<string>
  address?: Maybe<string>
  website?: Maybe<string>
  /** How the worker read the profile (static page, rendered page, structured data...). Saved with the business so its origin stays known. */
  extraction_method?: Maybe<string>
  phone?: Maybe<Sourced>
  email?: Maybe<Sourced>
  social_profiles?: Maybe<Record<string, string>>
  products?: Maybe<ProfileProduct[]>
  services?: Maybe<ProfileProduct[]>
  offers?: Maybe<ProfileOffer[]>
  ctas?: Maybe<ProfileCta[]>
  testimonials?: Maybe<ProfileTestimonial[]>
  rating_summary?: Maybe<ProfileRatingSummary>
  selling_points?: Maybe<ProfileSellingPoint[]>
  faqs?: Maybe<ProfileFaq[]>
  /** Questions found with no answer ("question found, answer needed"). Additive; absent on a worker that has not been redeployed. */
  unanswered_questions?: Maybe<ProfileUnansweredQuestion[]>
  events?: Maybe<ProfileEvent[]>
  opening_hours?: Maybe<ProfileHours[]>
  history?: Maybe<ProfileHistory[]>
  people?: Maybe<ProfilePerson[]>
  /** Which top-level facts the customer corrected by hand (about_text, slogan, headline). */
  edited_fields?: Maybe<string[]>
  /** The website's own wording for the description, slogan and headline when the customer corrected them, so a second edit still targets the right wording. */
  edited_originals?: Maybe<{ about?: string; slogan?: string; headline?: string }>
  locations?: Maybe<ProfileLocation[]>
  videos?: Maybe<string[]>
  about_text?: Maybe<string>
  about_source_url?: Maybe<string>
  content_hash?: Maybe<string>
  brand?: Maybe<{
    messaging?: Maybe<string>; headline?: Maybe<string>; slogan?: Maybe<string>; tagline?: Maybe<string>
    primary_color?: Maybe<string>; secondary_color?: Maybe<string>; accent_color?: Maybe<string>; background_color?: Maybe<string>; palette?: Maybe<string[]>; typography?: Maybe<string>; heading_font?: Maybe<string>; body_font?: Maybe<string>
    /** Only what the site's own CSS states for headings and body text. */
    heading_weight?: Maybe<number>; body_weight?: Maybe<number>; heading_style?: Maybe<string>; body_style?: Maybe<string>
    logo_variants?: Maybe<string[]>; tone_of_voice?: Maybe<string>; personality?: Maybe<string>
  }>
}

const clean = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
// https only, no embedded credentials (Task 08): a profile link filled into the client form must be safe to open.
const isHttp = (v: string): boolean => /^https:\/\/[^\s"'<>\\]+$/i.test(v) && !v.slice(8).split(/[/?#]/)[0].includes('@')
const asList = (v: unknown): Array<{ name?: unknown } | null | undefined> => (Array.isArray(v) ? v : [])

export function businessContentFromBeamProfile(profile: Maybe<BeamBusinessProfile>): AutoFilledValues {
  const out: AutoFilledValues = {}
  if (!profile || typeof profile !== 'object') return out
  const set = (key: keyof AutoFilledValues, value: string) => { if (value) out[key] = value }

  set('businessName', clean(profile.name))
  set('industry', clean(profile.category))
  set('location', clean(profile.address))
  set('phone', clean(profile.phone?.value))
  set('email', clean(profile.email?.value))
  set('brandDescription', clean(profile.brand?.messaging))

  const social = (profile.social_profiles && typeof profile.social_profiles === 'object' ? profile.social_profiles : {}) as Record<string, unknown>
  for (const key of ['facebook', 'instagram', 'linkedin', 'youtube', 'tiktok'] as const) {
    const url = clean(social[key])
    if (isHttp(url)) out[key] = url
  }

  const names = [...asList(profile.products), ...asList(profile.services)]
    .map((item) => clean((item as { name?: unknown } | null | undefined)?.name))
    .filter(Boolean)
  const unique = Array.from(new Set(names)).slice(0, 8)
  set('productService', unique.join(', '))
  return out
}

// ── Review-and-apply ─────────────────────────────────────────────────────────
// Nothing below runs on its own: each function turns ONE fact the user chose to
// apply into a client-form patch. Facts keep their wording; nothing is rewritten.

export type ApplicableFact =
  | { kind: 'offer'; fact: ProfileOffer }
  | { kind: 'cta'; fact: ProfileCta }
  | { kind: 'product'; fact: ProfileProduct }
  | { kind: 'selling_point'; fact: ProfileSellingPoint }
  | { kind: 'about'; text: string }
  | { kind: 'slogan'; text: string }
  | { kind: 'headline'; text: string }
  | { kind: 'location'; fact: ProfileLocation }

export function isExpired(validUntil: Maybe<string>, now: Date = new Date()): boolean {
  if (!validUntil) return false
  const t = Date.parse(validUntil)
  return Number.isFinite(t) && t < now.getTime()
}

/** The terms an offer states, as one short line: discount, code, conditions and whether it says it is limited. Empty when it states none. */
export function offerTerms(o: ProfileOffer): string {
  return [o.discount, o.promo_code ? `code ${o.promo_code}` : '', o.conditions, o.limited ? 'limited' : ''].filter((x): x is string => Boolean(x && x.trim())).join(' · ')
}

/** Hours as readable lines, grouped when consecutive days share the same times. Never invents a closed day. */
export function describeProfileHours(hours: Maybe<ProfileHours[]>): string[] {
  const order = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
  const rows = (hours ?? []).filter((h) => order.includes(h.day) && h.open && h.close)
    .sort((a, b) => order.indexOf(a.day) - order.indexOf(b.day))
  const lines: string[] = []
  let i = 0
  while (i < rows.length) {
    let j = i
    while (j + 1 < rows.length && rows[j + 1].open === rows[i].open && rows[j + 1].close === rows[i].close
      && order.indexOf(rows[j + 1].day) === order.indexOf(rows[j].day) + 1) j += 1
    const cap = (d: string) => d.slice(0, 3).replace(/^./, (c) => c.toUpperCase())
    lines.push(`${i === j ? cap(rows[i].day) : `${cap(rows[i].day)}–${cap(rows[j].day)}`} ${rows[i].open}–${rows[i].close}`)
    i = j + 1
  }
  return lines
}

export function clientPatchForFact(item: ApplicableFact, current: { productService?: string; phone?: string } = {}): Record<string, string> {
  switch (item.kind) {
    case 'offer': return { offer: clean(item.fact.text) }
    case 'cta': return isHttp(item.fact.url) ? { callToAction: clean(item.fact.text) } : {}
    case 'product': {
      const name = clean(item.fact.name)
      if (!name) return {}
      const have = (current.productService ?? '').split(',').map((x) => x.trim()).filter(Boolean)
      return have.some((x) => x.toLowerCase() === name.toLowerCase()) ? {} : { productService: [...have, name].join(', ') }
    }
    case 'selling_point': return { ctaHeadline: clean(item.fact.text) }
    case 'about': return { brandDescription: clean(item.text) }
    case 'slogan': return { ctaHeadline: clean(item.text) }
    case 'headline': return { ctaHeadline: clean(item.text) }
    case 'location': {
      // Picking a branch is the user's explicit choice, so its place replaces the current one. Its phone only
      // fills an empty phone: a number the user typed is never swapped out.
      const place = clean(item.fact.address) || [clean(item.fact.name), clean(item.fact.city)].filter(Boolean).join(', ')
      const phone = clean(item.fact.phone)
      return {
        ...(place ? { location: place } : {}),
        ...(phone && !clean(current.phone) ? { phone } : {}),
      }
    }
  }
}

/** "700 italic", "400", "italic" or "": the weight and style the site's CSS states, as short text. */
export const fontLook = (weight: number | null | undefined, style: string | null | undefined): string =>
  [typeof weight === 'number' && weight >= 100 && weight <= 900 && weight % 100 === 0 ? String(weight) : '', style === 'italic' ? 'italic' : ''].filter(Boolean).join(' ')
