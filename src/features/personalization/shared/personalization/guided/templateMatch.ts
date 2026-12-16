/**
 * Business → demo video matching for the "Your video" step.
 *
 * Reuses the existing demo library and its taxonomy (`demoCategories.ts`); nothing here is a second library.
 * Pure and deterministic: no network, no AI, no credits. A business is described by its own words (industry,
 * category, product and service names) and by what was found on its site (offers, logo and photo counts), and every
 * demo is scored on how well it fits. Every score comes with the reasons, so the customer can see why a video is
 * on the list, and with what is missing, so nothing is promised that the business cannot supply.
 *
 * This only RANKS. It never picks a video for the customer: the chosen video stays chosen until they pick another.
 */

import type { VideoDemo } from '@ohb/data/types'
import { isExpired, type BeamBusinessProfile } from '../beamProfileContent'
import type { ClientProfile, DiscoveredAsset } from '../types'
import type { ToneId } from '../brandTone'
import {
  businessSubcategoryIds,
  demoText,
  getDemoCategory,
  getDemoCategoryIds,
  getDemoSubcategoryIds,
  scoreBusinessText,
} from './demoCategories'
import {
  GENERAL_PURPOSE_WORDS,
  TRADE_CONTEXT,
  mentionsGroup,
  mentionsIndustry,
  resolveIndustry,
  type MatchLevel,
} from './businessIndustries'

export interface TemplateSignal {
  businessName: string
  /** The business's own words about what it is (industry, category, product and service names). */
  text: string
  /** Only what the business says it IS (its industry and category), without its product and service names. It decides the kind of business first. */
  identity?: string
  productNames: string[]
  serviceNames: string[]
  offerTexts: string[]
  tone: ToneId | null
  logoCount: number
  productPhotoCount: number
  servicePhotoCount: number
  backgroundPhotoCount: number
  /** Optional: only used when a person asked for a shape. Never inferred. */
  wantedAspect?: string
}

export interface TemplateMatch {
  id: string
  demo: VideoDemo
  score: number
  /** Why it is on the list, in plain words. */
  reasons: string[]
  /** What this clip can carry for this business. */
  supports: string[]
  /** What the business still lacks for it. */
  missing: string[]
  /** Honest limits of this clip. */
  limitations: string[]
  /** How close the clip is to the business: its exact kind, a related niche, its parent group, its broader category, or general-purpose. */
  level: MatchLevel | 'niche'
}

export interface TemplateCandidate {
  id: string
  demo: VideoDemo
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'our', 'your', 'from', 'that', 'this', 'are', 'all', 'new', 'best', 'more',
  'services', 'service', 'products', 'product', 'shop', 'store', 'online', 'home', 'about', 'contact',
])

const words = (text: string): string[] =>
  (text.toLowerCase().match(/[a-z][a-z'-]{3,}/g) ?? []).filter((w) => !STOPWORDS.has(w))

/** Words a tone tends to share with a demo's own wording. A nudge, never a requirement. */
const TONE_WORDS: Partial<Record<ToneId, RegExp>> = {
  professional: /\b(professional|corporate|clean|business|trust)/i,
  corporate: /\b(corporate|professional|business|enterprise)/i,
  friendly: /\b(friendly|warm|welcome|community|family)/i,
  luxury: /\b(luxury|premium|elegant|cinematic|high-end|exclusive)/i,
  elegant: /\b(elegant|luxury|refined|premium|classic)/i,
  energetic: /\b(energetic|dynamic|fast|action|workout|power|bold)/i,
  playful: /\b(fun|playful|colorful|colourful|cute|quirky)/i,
  educational: /\b(learn|tutorial|how to|explain|course|lesson)/i,
  technical: /\b(technical|engineering|tech|data|tool)/i,
  inspirational: /\b(inspire|inspirational|motivation|journey|dream)/i,
  promotional: /\b(promo|sale|offer|deal|launch|discount)/i,
  minimalist: /\b(minimal|minimalist|clean|simple)/i,
  'community-focused': /\b(community|local|neighbou?r|together)/i,
  'family-friendly': /\b(family|kids|children|friendly)/i,
}

const PRODUCT_WORDS = /\b(product|products|showcase|menu|dish|dishes|collection|catalog|unbox|unboxing|item|items|packaging|inventory|vehicle|car)\b/i
const SERVICE_WORDS = /\b(service|services|treatment|session|class|repair|cleaning|appointment|consult|clinic|salon|training)\b/i
const PLACE_WORDS = /\b(property|listing|interior|tour|real estate|storefront|restaurant|showroom|studio|office|facility|exterior)\b/i
const PRESENTER_WORDS = /\b(presenter|spokesperson|host|talking|avatar|face|person|interview|testimonial|ugc)\b/i
/** A clip needs at least this much evidence to be recommended. A clip made for the business's niche clears it alone. */
const MIN_RELEVANCE = 40
const OFFER_WORDS = /\b(offer|sale|promo|promotion|discount|special|deal|launch|limited|campaign)\b/i

// One keyword-scoring pass per demo is plenty; the library is fixed for the life of the page.
const categoryCache = new WeakMap<VideoDemo, string[]>()
const demoCategories = (demo: VideoDemo): string[] => {
  let ids = categoryCache.get(demo)
  if (!ids) {
    ids = getDemoCategoryIds(demo)
    categoryCache.set(demo, ids)
  }
  return ids
}

const nicheLabel = (id: string): string => getDemoCategory(id)?.label ?? id

/** The signal for one business, from what the form, the website profile and the discovered assets hold. */
export function templateSignal(input: {
  client?: Partial<ClientProfile> | null
  profile?: BeamBusinessProfile | null
  assets?: readonly DiscoveredAsset[]
  tone?: ToneId | null
  wantedAspect?: string
}): TemplateSignal {
  const client = input.client ?? {}
  const profile = input.profile ?? null
  const clean = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
  const productNames = (profile?.products ?? []).map((p) => clean(p?.name)).filter(Boolean).slice(0, 12)
  const serviceNames = (profile?.services ?? []).map((s) => clean(s?.name)).filter(Boolean).slice(0, 12)
  // An offer that has ended is not a reason to pick a promotional video.
  const offerTexts = (profile?.offers ?? []).filter((o) => !isExpired(o?.valid_until ?? null)).map((o) => clean(o?.text)).filter(Boolean).slice(0, 6)
  if (clean(client.offer)) offerTexts.push(clean(client.offer))

  const live = (input.assets ?? []).filter((a) => !a.rejected)
  const count = (...cats: string[]) => live.filter((a) => cats.includes(a.category)).length
  const text = [
    clean(client.industry), clean(profile?.category), clean(client.productService), clean(client.businessName),
    ...productNames, ...serviceNames,
  ].filter(Boolean).join(' ')

  return {
    businessName: clean(client.businessName) || clean(profile?.name),
    text,
    identity: [clean(client.industry), clean(profile?.category)].filter(Boolean).join(' '),
    productNames,
    serviceNames,
    offerTexts,
    tone: input.tone ?? null,
    logoCount: count('logo'),
    productPhotoCount: count('product'),
    servicePhotoCount: count('service', 'completed_work'),
    backgroundPhotoCount: count('storefront', 'office', 'branded_vehicle'),
    wantedAspect: input.wantedAspect,
  }
}

/** Does the signal say anything about what the business is? Without that, nothing is ranked. */
export const hasBusinessSignal = (signal: TemplateSignal): boolean => signal.text.trim().length > 0

/**
 * Rank the demos for one business, best first. Demos that have nothing to do with the business are left out
 * (a low-relevance clip is not "recommended" just because it exists).
 */
export function recommendTemplates(
  candidates: readonly TemplateCandidate[],
  signal: TemplateSignal,
  limit = Number.POSITIVE_INFINITY,
): TemplateMatch[] {
  if (!hasBusinessSignal(signal)) return []

  const niches = scoreBusinessText(signal.text)
  // `general-business` is a catch-all: it only leads when nothing more specific matched.
  const specific = niches.filter((n) => n.id !== 'general-business' && n.id !== 'viral-trending')
  const primary = (specific[0] ?? niches[0])?.id
  const secondary = specific[1]?.id
  const subs = primary ? businessSubcategoryIds(signal.text, primary) : []
  const itemWords = new Set([...signal.productNames, ...signal.serviceNames].flatMap(words))
  const hasOffer = signal.offerTexts.length > 0
  // What the business says it is decides the kind of business; its service names only decide when that says nothing. A plumber whose service
  // is "drain cleaning" is a plumber, not a cleaning company.
  const industry = (signal.identity ? resolveIndustry(signal.identity) : null) ?? resolveIndustry(signal.text)
  const promoting = hasOffer || signal.serviceNames.length > 0

  const out: TemplateMatch[] = []
  for (const { id, demo } of candidates) {
    const text = demoText(demo)
    const lower = text.toLowerCase()
    const reasons: string[] = []
    let relevance = 0

    const demoNiches = demoCategories(demo)
    // Once the kind of business is known, the loose keyword niche only counts when it agrees with it; otherwise a catch-all
    // niche (hundreds of technology clips) would be offered to a plumber for sharing one word.
    const nicheAgrees = !industry || primary === (industry.industry.niche ?? industry.group.categoryNiche)
    // `general-business` is a catch-all, so being "made for" it says nothing: it earns no credit on its own.
    if (primary && primary !== 'general-business' && nicheAgrees) {
      if (demoNiches[0] === primary) {
        relevance += 50
        reasons.push(`Made for ${nicheLabel(primary)}`)
      } else if (demoNiches.includes(primary)) {
        // A passing keyword is not enough by itself: it needs another reason to make the list.
        relevance += 20
        reasons.push(`Also suits ${nicheLabel(primary)}`)
      } else if (secondary && secondary !== 'general-business' && demoNiches.includes(secondary)) {
        relevance += 10
        reasons.push(`Also suits ${nicheLabel(secondary)}`)
      }
      if (relevance > 0 && subs.length > 0) {
        const demoSubs = getDemoSubcategoryIds(demo, primary)
        if (subs.some((s) => demoSubs.includes(s))) relevance += 10
      }
    }

    // Where the business sits in the hierarchy (plumber → plumbing → home services → local services → any business video).
    // The closest tier a clip reaches counts; tiers never add up, so a general clip cannot outrank a made-for clip.
    let level: TemplateMatch['level'] = relevance > 0 ? 'niche' : 'general'
    if (industry) {
      const { industry: ind, group } = industry
      const primaryOfDemo = demoNiches[0]
      let tier = 0
      let tierReason = ''
      let tierLevel: MatchLevel = 'general'
      const named = mentionsIndustry(text, ind)
      if (named && TRADE_CONTEXT.test(text)) {
        tier = 50; tierLevel = 'exact'; tierReason = `Made for ${ind.label.toLowerCase()}`
      } else if (ind.related?.includes(primaryOfDemo) || (ind.niche && ind.niche === primaryOfDemo && ind.niche !== 'general-business')) {
        tier = 44; tierLevel = 'related'; tierReason = `A related kind of business: ${nicheLabel(primaryOfDemo)}`
      } else {
        const sibling = mentionsGroup(text, group.id, ind.id)
        if (sibling && TRADE_CONTEXT.test(text)) {
          tier = 42; tierLevel = 'parent'; tierReason = `Made for ${sibling.label.toLowerCase()}, the same kind of work (${group.label.toLowerCase()})`
        } else if (group.categoryNiche !== 'general-business' && primaryOfDemo === group.categoryNiche) {
          tier = 41; tierLevel = 'category'; tierReason = `Suits ${group.category.label.toLowerCase()}: ${nicheLabel(primaryOfDemo)}`
        }
      }
      // A general-purpose business video: made for any business, not for another trade.
      if (tier === 0 && primaryOfDemo === 'general-business' && GENERAL_PURPOSE_WORDS.test(text)) {
        tier = 25; tierLevel = 'general'
        tierReason = `A general-purpose business video (no ${ind.label.toLowerCase()}-specific clip)`
        // The marketing objective makes it a closer fit: a service promotion or a business introduction.
        if ((promoting && SERVICE_WORDS.test(text)) || (hasOffer && OFFER_WORDS.test(text))) {
          tier += 15; tierReason += hasOffer ? ', suits a promotion' : ', suits a service promotion'
        } else if (/\b(intro|introduc|welcome|about us|meet)\b/i.test(text)) {
          tier += 15; tierReason += ', suits a business introduction'
        }
      }
      if (tier > relevance) {
        relevance = tier
        reasons.length = 0
        reasons.push(tierReason)
        level = tierLevel
      }
    } else if (relevance === 0 && primary === 'general-business' && demoNiches[0] === 'general-business' && GENERAL_PURPOSE_WORDS.test(text)) {
      // No kind of business recognised, but the business has described itself: a general-purpose clip is still honest.
      relevance = 25
      level = 'general'
      reasons.push('A general-purpose business video')
    }

    // Their own product and service names, found in the clip's own wording.
    let overlap = 0
    const hits: string[] = []
    for (const w of itemWords) {
      if (overlap >= 24) break
      if (new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(lower)) {
        overlap += 8
        if (hits.length < 2) hits.push(w)
      }
    }
    if (overlap > 0) {
      relevance += overlap
      reasons.push(`Mentions ${hits.map((h) => `“${h}”`).join(', ')}`)
    }

    if (hasOffer && OFFER_WORDS.test(text)) {
      relevance += 10
      reasons.push('Suits a published offer')
    }
    const toneRx = signal.tone ? TONE_WORDS[signal.tone] : undefined
    if (toneRx && toneRx.test(text)) {
      relevance += 6
      reasons.push(`Matches a ${signal.tone} tone`)
    }

    // Nothing solid ties this clip to the business: leave it out rather than pad the list.
    if (relevance < MIN_RELEVANCE) continue

    let score = relevance
    const supports: string[] = ['Your name, headline and call to action as text']
    const missing: string[] = []
    const limitations: string[] = []

    if (signal.logoCount > 0) supports.push('Your logo')
    else missing.push('A logo (none found yet)')

    if (PRODUCT_WORDS.test(text)) {
      if (signal.productPhotoCount > 0) supports.push(`Product photos (${signal.productPhotoCount} found)`)
      else missing.push('Product photos (none found yet)')
    }
    if (SERVICE_WORDS.test(text)) {
      if (signal.servicePhotoCount > 0) supports.push(`Service photos (${signal.servicePhotoCount} found)`)
      else missing.push('Service photos (none found yet)')
    }
    if (PLACE_WORDS.test(text)) {
      if (signal.backgroundPhotoCount > 0) supports.push(`Place and background photos (${signal.backgroundPhotoCount} found)`)
      else missing.push('Place or background photos (none found yet)')
    }
    if (PRESENTER_WORDS.test(text)) {
      limitations.push('Shows a person: any presenter or face is always chosen by you, with permission')
    }

    if (demo.branding === 'none') score += 8
    else if (demo.branding === 'logo') {
      score -= 15
      limitations.push('The clip itself shows another brand’s logo or watermark')
    } else if (demo.branding === 'unreviewed') {
      score -= 3
      limitations.push('Not checked yet for logos or watermarks')
    }

    if (signal.wantedAspect && demo.aspectRatio) {
      if (demo.aspectRatio === signal.wantedAspect) {
        score += 5
        supports.push(`The ${signal.wantedAspect} shape you asked for`)
      } else {
        score -= 5
        limitations.push(`Shaped ${demo.aspectRatio}, not the ${signal.wantedAspect} you asked for`)
      }
    }

    if (level === 'general') limitations.push('Not made for this kind of business: it only carries your name, logo, text and photos')
    out.push({ id, demo, score, reasons, supports, missing, limitations, level })
  }

  out.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  return Number.isFinite(limit) ? out.slice(0, limit) : out
}
