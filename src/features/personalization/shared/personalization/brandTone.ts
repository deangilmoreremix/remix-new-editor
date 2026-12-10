/**
 * Brand tone: what the business's own wording sounds like (inferred), and plain deterministic lines in that tone
 * built only from facts the website published. No model, no network, no credits.
 *
 * Two things are kept apart on purpose:
 *  - EXTRACTED wording: the slogan, headline and description the site actually published. Shown as theirs.
 *  - INFERRED tone: a guess from word choice (and, when the wording says nothing, the kind of business).
 *    It is labelled as a guess, shows the words it came from, and changes nothing until a person approves a tone.
 *
 * Templates never state a fact that was not given to them (no "trusted", "award-winning", "best", "#1", no
 * prices, no ratings). A template whose variable is missing is not produced, so nothing is invented to fill a gap.
 */
import { cityOf, displayDomain } from './copy/copyVariants'

export type ToneId =
  | 'professional' | 'corporate' | 'friendly' | 'conversational' | 'luxury' | 'elegant' | 'energetic' | 'playful'
  | 'educational' | 'technical' | 'inspirational' | 'promotional' | 'minimalist' | 'community' | 'family'

export const TONES: ReadonlyArray<{ id: ToneId; label: string; hint: string }> = [
  { id: 'professional', label: 'Professional', hint: 'Clear, steady, informative' },
  { id: 'corporate', label: 'Corporate', hint: 'Formal, organization-level' },
  { id: 'friendly', label: 'Friendly', hint: 'Warm and welcoming' },
  { id: 'conversational', label: 'Conversational', hint: 'Speaks directly to “you”' },
  { id: 'luxury', label: 'Luxury', hint: 'Refined, exclusive feel' },
  { id: 'elegant', label: 'Elegant', hint: 'Graceful and polished' },
  { id: 'energetic', label: 'Energetic', hint: 'Action-oriented and upbeat' },
  { id: 'playful', label: 'Playful', hint: 'Light and fun' },
  { id: 'educational', label: 'Educational', hint: 'Explains and teaches' },
  { id: 'technical', label: 'Technical', hint: 'Precise and capability-focused' },
  { id: 'inspirational', label: 'Inspirational', hint: 'Motivating and aspirational' },
  { id: 'promotional', label: 'Promotional', hint: 'Offer-led and direct' },
  { id: 'minimalist', label: 'Minimalist', hint: 'Short, plain, uncluttered' },
  { id: 'community', label: 'Community-focused', hint: 'Local and neighbourly' },
  { id: 'family', label: 'Family-friendly', hint: 'Welcoming to all ages' },
]
const TONE_IDS = new Set<string>(TONES.map((t) => t.id))
export const isToneId = (v: unknown): v is ToneId => typeof v === 'string' && TONE_IDS.has(v)
export const toneLabel = (id: ToneId): string => TONES.find((t) => t.id === id)?.label ?? id

const LEXICON: Record<ToneId, string[]> = {
  professional: ['professional', 'expert', 'experienced', 'certified', 'licensed', 'reliable', 'dependable', 'quality', 'qualified', 'trained'],
  corporate: ['enterprise', 'global', 'organization', 'organisation', 'industry', 'leading', 'solutions', 'partners', 'strategy', 'stakeholders', 'corporate'],
  friendly: ['welcome', 'friendly', 'warm', 'happy', 'smile', 'love', 'glad', 'cozy', 'delighted', 'hospitality'],
  conversational: [],
  luxury: ['luxury', 'luxurious', 'exclusive', 'premier', 'premium', 'bespoke', 'curated', 'exquisite', 'high-end', 'prestigious', 'five-star'],
  elegant: ['elegant', 'elegance', 'graceful', 'timeless', 'sophisticated', 'refined', 'classic', 'beautiful', 'tasteful', 'polished'],
  energetic: ['energy', 'energize', 'energise', 'power', 'powerful', 'strong', 'stronger', 'burn', 'train', 'active', 'fast', 'dynamic', 'sweat', 'workout', 'performance', 'challenge'],
  playful: ['fun', 'play', 'playful', 'enjoy', 'delight', 'tasty', 'yum', 'wow', 'exciting', 'adventure', 'giggle'],
  educational: ['learn', 'learning', 'guide', 'teach', 'teaching', 'training', 'course', 'courses', 'education', 'lessons', 'workshop', 'understand', 'tips'],
  technical: ['technology', 'platform', 'engineered', 'precision', 'software', 'systems', 'specifications', 'advanced', 'data', 'automation', 'integration', 'engineering'],
  inspirational: ['inspire', 'inspired', 'dream', 'achieve', 'transform', 'journey', 'believe', 'passion', 'potential', 'empower', 'possible'],
  promotional: ['sale', 'save', 'discount', 'deal', 'deals', 'offer', 'offers', 'limited time', 'special', 'free', '% off', 'bonus', 'today only'],
  minimalist: ['simple', 'simply', 'clean', 'minimal', 'minimalist', 'essential', 'essentials', 'pure', 'plain'],
  community: ['community', 'neighborhood', 'neighbourhood', 'local', 'neighbors', 'neighbours', 'support', 'serving', 'volunteer', 'together', 'church', 'town'],
  family: ['family', 'families', 'kids', 'children', 'parents', 'generations', 'family-owned', 'family-friendly', 'grandparents'],
}

/** When the wording says nothing, the kind of business is a weak hint. Always labelled as such. */
const CATEGORY_PRIOR: Array<[RegExp, ToneId]> = [
  [/fitness|gym|yoga|crossfit|trainer|sport/i, 'energetic'],
  [/law|attorney|account|consult|insurance|financ|dental|dentist|medical|clinic|plumb|electric|hvac|contractor|roof/i, 'professional'],
  [/spa|salon|beauty|jewel|boutique|florist|wedding/i, 'elegant'],
  [/restaurant|cafe|coffee|bakery|pizza|bar|food|catering/i, 'friendly'],
  [/real estate|realtor|property|broker/i, 'professional'],
  [/school|tutor|academy|education|course|training/i, 'educational'],
  [/software|tech|it services|electronic|engineer|saas/i, 'technical'],
  [/church|nonprofit|non-profit|charity|community|foundation/i, 'community'],
  [/child|daycare|day care|pediatric|toy|kids|family/i, 'family'],
  [/auto|car dealer|dealership|retail|store|shop|outlet/i, 'promotional'],
]

export interface ToneGuess {
  tone: ToneId
  confidence: 'low' | 'medium' | 'high'
  /** Always true: a tone is a reading of the wording, never something the business stated. */
  inferred: true
  basis: 'wording' | 'category'
  /** The words (or the kind of business) the guess came from, so a person can judge it. */
  evidence: string[]
  alternatives: ToneId[]
}

const tokens = (s: string): string[] => s.toLowerCase().match(/[a-z][a-z'-]*/g) ?? []

/** Reads the business's own published wording (and, only if that is silent, its category) and proposes a tone. */
export function classifyTone(input: { texts: ReadonlyArray<string | null | undefined>; category?: string | null }): ToneGuess | null {
  const text = input.texts.map((t) => (t ?? '').trim()).filter(Boolean).join(' \n ')
  const lower = text.toLowerCase()
  const words = tokens(text)
  const score: Partial<Record<ToneId, number>> = {}
  const seen: Partial<Record<ToneId, string[]>> = {}
  const hit = (tone: ToneId, w: string, n: number) => {
    if (n <= 0) return
    score[tone] = (score[tone] ?? 0) + Math.min(n, 2)
    ;(seen[tone] ??= []).push(w)
  }
  if (words.length > 0) {
    for (const [tone, list] of Object.entries(LEXICON) as Array<[ToneId, string[]]>) {
      for (const w of list) {
        const n = w.includes(' ') || w.includes('%') ? lower.split(w).length - 1 : words.filter((x) => x === w).length
        hit(tone, w, n)
      }
    }
    const direct = words.filter((w) => w === 'you' || w === 'your' || w === "you're" || w === "let's" || w === 'we').length
    if (words.length >= 8 && direct / words.length >= 0.06) hit('conversational', 'speaks to “you” and “we”', 2)
    const bangs = (text.match(/!/g) ?? []).length
    if (bangs >= 2) hit('energetic', 'exclamation marks', 2)
  }
  const ranked = (Object.entries(score) as Array<[ToneId, number]>).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  if (ranked.length > 0) {
    const [top, second] = ranked
    const lead = top[1] - (second?.[1] ?? 0)
    const confidence: ToneGuess['confidence'] = top[1] >= 4 && lead >= 2 ? 'high' : top[1] >= 2 ? 'medium' : 'low'
    return { tone: top[0], confidence, inferred: true, basis: 'wording', evidence: (seen[top[0]] ?? []).slice(0, 4), alternatives: ranked.slice(1, 4).map((r) => r[0]) }
  }
  const cat = (input.category ?? '').trim()
  if (cat) {
    for (const [re, tone] of CATEGORY_PRIOR) {
      if (re.test(cat)) return { tone, confidence: 'low', inferred: true, basis: 'category', evidence: [`kind of business: ${cat}`], alternatives: [] }
    }
  }
  return null
}

export interface ToneVars {
  business?: string
  /** A product or service name the person chose. */
  item?: string
  isService?: boolean
  offer?: string
  website?: string
  location?: string
}

export type ToneSlot = 'headline' | 'subheadline' | 'intro' | 'closing' | 'cta' | 'promo' | 'caption'

type Pack = Record<ToneSlot, string[]>

/**
 * Plain, structural phrasing per tone. Placeholders: {biz} {item} {offer} {site} {city}. Nothing here is a claim
 * about the business: only verbs, framing and punctuation change with the tone.
 */
const PACKS: Record<ToneId, Pack> = {
  professional: {
    headline: ['{item} from {biz}', 'Introducing {item}', '{biz}: {item}'],
    subheadline: ['{biz}{ in city}', 'Information about {item}'],
    intro: ['This is {biz}.', 'Here is an introduction to {biz}.'],
    closing: ['To learn more, visit {site}.', 'Contact {biz} for details.'],
    cta: ['Contact {biz}', 'Visit {site}', 'Learn more at {site}'],
    promo: ['Currently offered: {offer}', '{offer}'],
    caption: ['{biz}', '{item}', 'Details at {site}'],
  },
  corporate: {
    headline: ['{biz}: {item}', '{item}, from {biz}'],
    subheadline: ['{biz}{ in city}', 'An overview of {item}'],
    intro: ['{biz} presents {item}.', 'An introduction to {biz}.'],
    closing: ['For further information, visit {site}.', 'Contact {biz}.'],
    cta: ['Contact {biz}', 'Visit {site}'],
    promo: ['Current offer: {offer}'],
    caption: ['{biz}', '{item}'],
  },
  friendly: {
    headline: ['Say hello to {item}', 'Welcome to {biz}', 'Meet {item}'],
    subheadline: ['Say hello to {biz}{ in city}', 'We would love to show you {item}'],
    intro: ['Hi, and welcome to {biz}.', 'Welcome to {biz}.'],
    closing: ['Come say hello at {site}.', 'We hope to see you at {biz}.'],
    cta: ['Say hello at {site}', 'Visit {biz}', 'Get in touch'],
    promo: ['Something to enjoy: {offer}', '{offer}'],
    caption: ['Welcome to {biz}', 'Meet {item}'],
  },
  conversational: {
    headline: ['Looking for {item}?', 'Here is {item}', 'Let us show you {item}'],
    subheadline: ['Here is {biz}{ in city}', 'Have a look at {item}'],
    intro: ['Let me tell you about {biz}.', 'Here is {biz}.'],
    closing: ['Have a look at {site}.', 'Get in touch with {biz}.'],
    cta: ['Have a look at {site}', 'Talk to {biz}', 'Get in touch'],
    promo: ['Have you seen this? {offer}', '{offer}'],
    caption: ['Meet {biz}', 'Have a look at {item}'],
  },
  luxury: {
    headline: ['Experience {item}', 'Discover {item}', '{item} by {biz}'],
    subheadline: ['{biz}{ in city}', 'An introduction to {item}'],
    intro: ['Welcome to {biz}.', 'Discover {biz}.'],
    closing: ['Discover more at {site}.', 'Enquire with {biz}.'],
    cta: ['Discover more at {site}', 'Enquire with {biz}'],
    promo: ['An invitation: {offer}', '{offer}'],
    caption: ['{biz}', 'Experience {item}'],
  },
  elegant: {
    headline: ['Discover {item}', '{item}, by {biz}', 'Welcome to {biz}'],
    subheadline: ['{biz}{ in city}', 'A closer look at {item}'],
    intro: ['Welcome to {biz}.', 'Allow us to introduce {biz}.'],
    closing: ['Discover more at {site}.', 'We look forward to hearing from you.'],
    cta: ['Discover more at {site}', 'Contact {biz}'],
    promo: ['Now offered: {offer}', '{offer}'],
    caption: ['{biz}', 'Discover {item}'],
  },
  energetic: {
    headline: ['Get ready for {item}!', 'Meet {item}!', '{biz} is ready for you!'],
    subheadline: ['{biz}{ in city}', 'See {item} in action'],
    intro: ['Welcome to {biz}!', 'This is {biz}!'],
    closing: ['Start at {site}!', 'Get going with {biz}!'],
    cta: ['Get started at {site}', 'Join {biz}', 'Start today'],
    promo: ['Go for it: {offer}', '{offer}!'],
    caption: ['Meet {biz}!', 'Try {item}!'],
  },
  playful: {
    headline: ['Hello, {item}!', 'Say hi to {item}', 'Fun starts at {biz}'],
    subheadline: ['Meet {biz}{ in city}', 'Take a peek at {item}'],
    intro: ['Hello from {biz}!', 'Welcome to {biz}!'],
    closing: ['Come and see us at {site}!', 'See you at {biz}!'],
    cta: ['Take a peek at {site}', 'Come and see {biz}'],
    promo: ['Look at this: {offer}', '{offer}!'],
    caption: ['Hello from {biz}', 'Say hi to {item}'],
  },
  educational: {
    headline: ['Learn about {item}', 'A closer look at {item}', 'How {item} works'],
    subheadline: ['From {biz}{ in city}', 'What to know about {item}'],
    intro: ['In this video, {biz} introduces {item}.', 'Let us look at {item}.'],
    closing: ['To learn more, visit {site}.', 'Read more about {item} at {site}.'],
    cta: ['Learn more at {site}', 'Read more'],
    promo: ['Worth knowing: {offer}', '{offer}'],
    caption: ['About {item}', '{biz}'],
  },
  technical: {
    headline: ['{item}: the details', '{item} from {biz}', 'Inside {item}'],
    subheadline: ['{biz}{ in city}', 'Specifications and details for {item}'],
    intro: ['{biz} presents {item}.', 'An overview of {item}.'],
    closing: ['Full details at {site}.', 'Contact {biz} for specifications.'],
    cta: ['See details at {site}', 'Contact {biz}'],
    promo: ['Available now: {offer}', '{offer}'],
    caption: ['{item}', '{biz}'],
  },
  inspirational: {
    headline: ['Begin with {item}', 'Take the next step with {biz}', 'Imagine {item}'],
    subheadline: ['{biz}{ in city}', 'Start with {item}'],
    intro: ['Welcome to {biz}.', 'Every start begins somewhere. This is {biz}.'],
    closing: ['Take the next step at {site}.', 'Start with {biz}.'],
    cta: ['Take the next step', 'Begin at {site}', 'Start with {biz}'],
    promo: ['Your next step: {offer}', '{offer}'],
    caption: ['Begin with {item}', '{biz}'],
  },
  promotional: {
    headline: ['{offer}', 'Now at {biz}: {item}', 'Don’t miss {item}'],
    subheadline: ['At {biz}{ in city}', 'Take a look at {item}'],
    intro: ['Here is what is on at {biz}.', 'Welcome to {biz}.'],
    closing: ['Find out more at {site}.', 'Visit {biz} now.'],
    cta: ['See it at {site}', 'Visit {biz} now', 'Find out more'],
    promo: ['Don’t miss: {offer}', 'Now on: {offer}'],
    caption: ['{offer}', 'Now at {biz}'],
  },
  minimalist: {
    headline: ['{item}', '{biz}', '{item}. {biz}.'],
    subheadline: ['{biz}', '{city}'],
    intro: ['{biz}.'],
    closing: ['{site}'],
    cta: ['{site}', 'Contact {biz}'],
    promo: ['{offer}'],
    caption: ['{biz}', '{item}'],
  },
  community: {
    headline: ['{biz}{, in city}', 'Your neighbours at {biz}', 'Meet {item}'],
    subheadline: ['Here in {city}', '{biz}{ in city}'],
    intro: ['This is {biz}{ in city}.', 'Welcome to {biz}.'],
    closing: ['Come and see us at {site}.', 'Stop by {biz}.'],
    cta: ['Come and see us', 'Visit {biz}', 'Find us at {site}'],
    promo: ['This week: {offer}', '{offer}'],
    caption: ['{biz}', 'Here in {city}'],
  },
  family: {
    headline: ['Welcome to {biz}', 'Something for everyone: {item}', 'Meet {item}'],
    subheadline: ['{biz}{ in city}', 'Take a look at {item}'],
    intro: ['Welcome to {biz}.', 'Come and meet {biz}.'],
    closing: ['Bring the family to {site}.', 'We would love to see you at {biz}.'],
    cta: ['Visit {biz}', 'Find out more at {site}'],
    promo: ['For your family: {offer}', '{offer}'],
    caption: ['Welcome to {biz}', 'Meet {item}'],
  },
}

const LIMITS: Record<ToneSlot, number> = { headline: 60, subheadline: 70, intro: 120, closing: 120, cta: 32, promo: 120, caption: 50 }

const clean = (v: string | undefined | null): string => (v ?? '').replace(/\s+/g, ' ').trim()

/** Fills one template, or returns null when any placeholder it uses has no value (so nothing is made up). */
function fill(template: string, v: { biz: string; item: string; offer: string; site: string; city: string }): string | null {
  let missing = false
  const out = template
    .replace(/\{( in |, in )city\}/g, (_m, pre: string) => (v.city ? `${pre}${v.city}` : ''))
    .replace(/\{(biz|item|offer|site|city)\}/g, (_m, key: 'biz' | 'item' | 'offer' | 'site' | 'city') => { const val = v[key]; if (!val) { missing = true; return '' } return val })
  if (missing) return null
  return clean(out).replace(/\s+([.,!?:])/g, '$1').replace(/([.!?])\1+/g, '$1')
}

export interface ToneContent {
  tone: ToneId
  headline: string[]
  subheadline: string[]
  intro: string[]
  closing: string[]
  cta: string[]
  promo: string[]
  caption: string[]
  /** A short script built from the intro, the chosen item, the offer and the closing line. For review; never spoken from here. */
  script: string
  /** Opening title and closing message, for the existing opening and closing frames. */
  openingTitle: string | null
  closingMessage: string | null
  /** Plain headline and sub-line for a landing page, in the same tone. */
  landing: { headline: string | null; subheadline: string | null }
}

/** Tone-aware lines for each slot, using only what is known. Every list is already de-duplicated and length-limited. */
export function toneContent(tone: ToneId, vars: ToneVars): ToneContent {
  const v = {
    biz: clean(vars.business), item: clean(vars.item), offer: clean(vars.offer),
    site: displayDomain(vars.website), city: cityOf(vars.location),
  }
  const pack = PACKS[tone]
  const make = (slot: ToneSlot): string[] => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const t of pack[slot]) {
      const line = fill(t, v)
      if (!line || line.length > LIMITS[slot]) continue
      const key = line.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push(line)
    }
    return out
  }
  const headline = make('headline'), subheadline = make('subheadline'), intro = make('intro'), closing = make('closing')
  const cta = make('cta'), promo = make('promo'), caption = make('caption')
  const scriptParts = [intro[0], v.item ? headline.find((h) => h.includes(v.item)) : undefined, promo[0], closing[0]].filter(Boolean) as string[]
  const stop = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`)
  return {
    tone, headline, subheadline, intro, closing, cta, promo, caption,
    script: scriptParts.map(stop).join(' '),
    openingTitle: headline[0] ?? intro[0] ?? null,
    closingMessage: closing[0] ?? null,
    landing: { headline: headline[0] ?? null, subheadline: subheadline[0] ?? null },
  }
}
