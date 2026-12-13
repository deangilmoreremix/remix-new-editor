/**
 * What kind of business is this, and what is it related to? A small, fixed hierarchy used to recommend existing demo
 * videos when no demo is made for the business's exact niche.
 *
 *   exact industry  →  related niches  →  parent group  →  broader category  →  general-purpose business video
 *   (plumbing)         (none here)        (home services)   (local services)      (business introduction)
 *
 * Pure and deterministic: no network, no AI, no credits. It describes businesses only. It carries no demo videos, so
 * it cannot invent a template that does not exist: `templateMatch.ts` still ranks only videos that are in the library.
 */

export type MatchLevel = 'exact' | 'related' | 'parent' | 'category' | 'general'

export interface IndustryGroup {
  id: string
  label: string
  /** The broader category the group sits under. */
  category: { id: string; label: string }
  /** A demo-library niche (demoCategories ids) whose demos suit the whole category when nothing closer exists. */
  categoryNiche: string
}

export interface Industry {
  id: string
  label: string
  /** Word beginnings that mean this industry in a business's own wording (matched at a word start, so `plumb` covers plumber and plumbing). */
  aliases: readonly string[]
  group: string
  /** The demo-library niche this industry belongs to, when one exists. */
  niche?: string
  /** Other demo-library niches whose videos still fit. */
  related?: readonly string[]
}

const LOCAL: IndustryGroup['category'] = { id: 'local-services', label: 'Local services' }
const PRO: IndustryGroup['category'] = { id: 'professional-services', label: 'Professional services' }
const HEALTH: IndustryGroup['category'] = { id: 'health-wellbeing', label: 'Health and wellbeing' }
const RETAIL: IndustryGroup['category'] = { id: 'retail-hospitality', label: 'Retail and hospitality' }
const CREATIVE: IndustryGroup['category'] = { id: 'creative-media', label: 'Creative and media' }

export const INDUSTRY_GROUPS: Readonly<Record<string, IndustryGroup>> = Object.freeze({
  'home-services': { id: 'home-services', label: 'Home services', category: LOCAL, categoryNiche: 'general-business' },
  'cleaning-and-care': { id: 'cleaning-and-care', label: 'Cleaning and property care', category: LOCAL, categoryNiche: 'general-business' },
  'professional': { id: 'professional', label: 'Professional services', category: PRO, categoryNiche: 'finance' },
  'marketing': { id: 'marketing', label: 'Marketing and creative agencies', category: PRO, categoryNiche: 'general-business' },
  'health': { id: 'health', label: 'Health and dental care', category: HEALTH, categoryNiche: 'general-business' },
  'fitness': { id: 'fitness', label: 'Fitness and wellness', category: HEALTH, categoryNiche: 'wellness-fitness' },
  'beauty': { id: 'beauty', label: 'Beauty and personal care', category: HEALTH, categoryNiche: 'beauty' },
  'pets': { id: 'pets', label: 'Pet services', category: LOCAL, categoryNiche: 'general-business' },
  'food': { id: 'food', label: 'Food and dining', category: RETAIL, categoryNiche: 'restaurants-food' },
  'retail': { id: 'retail', label: 'Retail and online stores', category: RETAIL, categoryNiche: 'ecommerce' },
  'property': { id: 'property', label: 'Property and housing', category: LOCAL, categoryNiche: 'real-estate' },
  'automotive': { id: 'automotive', label: 'Automotive', category: RETAIL, categoryNiche: 'automotive' },
  'creative': { id: 'creative', label: 'Photography and creative work', category: CREATIVE, categoryNiche: 'general-business' },
})

export const INDUSTRIES: readonly Industry[] = Object.freeze([
  // Home services
  { id: 'plumbing', label: 'Plumbing', aliases: ['plumb', 'drain', 'pipe fitting', 'water heater'], group: 'home-services' },
  { id: 'electrical', label: 'Electrical', aliases: ['electrician', 'electrical', 'wiring', 'rewir'], group: 'home-services' },
  { id: 'roofing', label: 'Roofing', aliases: ['roof', 'gutter', 'shingle'], group: 'home-services' },
  { id: 'hvac', label: 'HVAC', aliases: ['hvac', 'heating', 'air conditioning', 'furnace', 'a/c repair', 'cooling'], group: 'home-services' },
  { id: 'landscaping', label: 'Landscaping', aliases: ['landscap', 'lawn', 'garden', 'tree service', 'yard'], group: 'home-services' },
  { id: 'cleaning', label: 'Cleaning', aliases: ['cleaning', 'cleaner', 'janitor', 'maid', 'pressure wash', 'carpet clean'], group: 'cleaning-and-care' },
  { id: 'pest-control', label: 'Pest control', aliases: ['pest', 'exterminat', 'termite', 'rodent'], group: 'cleaning-and-care' },
  { id: 'moving', label: 'Moving', aliases: ['moving company', 'movers', 'removals', 'relocation', 'packing service'], group: 'cleaning-and-care' },
  // Professional services
  { id: 'accounting', label: 'Accounting', aliases: ['accountant', 'accounting', 'bookkeep', 'tax prep', 'tax service', '=cpa'], group: 'professional', niche: 'finance' },
  { id: 'legal', label: 'Legal services', aliases: ['law firm', 'lawyer', 'attorney', 'legal', 'solicitor', 'paralegal'], group: 'professional', niche: 'finance' },
  { id: 'marketing-agency', label: 'Marketing agency', aliases: ['marketing agency', 'advertising agency', 'digital marketing', 'seo agency', 'branding agency', 'social media agency', 'marketing firm', 'marketing consult'], group: 'marketing' },
  // Health and wellbeing
  { id: 'dentistry', label: 'Dentistry', aliases: ['dentist', 'dental', 'orthodont', 'teeth'], group: 'health' },
  { id: 'fitness', label: 'Fitness', aliases: ['gym', 'fitness', 'personal train', 'crossfit', 'yoga', 'pilates'], group: 'fitness', niche: 'wellness-fitness' },
  { id: 'beauty', label: 'Beauty', aliases: ['salon', 'beauty', 'barber', '=spa', 'makeup', 'nails', 'skincare', 'hair'], group: 'beauty', niche: 'beauty' },
  { id: 'pet-services', label: 'Pet services', aliases: ['pet care', 'pet shop', 'pet store', 'pet sit', 'pets', 'veterinar', 'groomer', 'grooming', 'dog train', 'dog walk', 'kennel'], group: 'pets' },
  // Food, retail, property, vehicles, creative
  { id: 'restaurants', label: 'Restaurants', aliases: ['restaurant', 'cafe', 'bistro', 'bakery', 'pizzeria', 'catering', 'diner', 'bar and grill'], group: 'food', niche: 'restaurants-food' },
  { id: 'ecommerce', label: 'E-commerce', aliases: ['e-commerce', 'ecommerce', 'online store', 'webshop', 'web shop', 'boutique', 'retail'], group: 'retail', niche: 'ecommerce' },
  { id: 'real-estate', label: 'Real estate', aliases: ['real estate', 'realtor', 'realty', 'property management', 'letting', 'estate agent'], group: 'property', niche: 'real-estate' },
  { id: 'automotive', label: 'Automotive', aliases: ['automotive', 'dealership', 'car dealer', 'auto repair', 'mechanic', 'car wash', 'auto detail', 'tyre', 'tire shop'], group: 'automotive', niche: 'automotive' },
  { id: 'photography', label: 'Photography', aliases: ['photograph', 'videograph', 'wedding photo', 'portrait studio'], group: 'creative' },
])

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')

/** An alias starting with `=` is a whole word (`=spa` is a spa, not spaghetti); any other alias matches from a word start. */
const aliasRx = (alias: string): RegExp =>
  alias.startsWith('=')
    ? new RegExp(`(^|[^a-z])${escape(alias.slice(1))}([^a-z]|$)`, 'i')
    : new RegExp(`(^|[^a-z])${escape(alias)}`, 'i')

const ALIAS_RX: ReadonlyArray<{ industry: Industry; rx: RegExp; len: number }> = INDUSTRIES.flatMap((industry) =>
  industry.aliases.map((alias) => ({ industry, len: alias.replace(/^=/, '').length, rx: aliasRx(alias) })),
)

export interface IndustryPath {
  industry: Industry
  group: IndustryGroup
  /** From the most specific to the broadest, ready to show: "Plumbing → Home services → Local services". */
  path: string[]
}

/** What kind of business the text describes. The longest matching phrase wins, so "dry cleaning" is not just "cleaning". */
export function resolveIndustry(text: string): IndustryPath | null {
  const t = (text || '').toLowerCase()
  if (!t.trim()) return null
  let best: { industry: Industry; len: number } | null = null
  for (const { industry, rx, len } of ALIAS_RX) {
    if (rx.test(t) && (!best || len > best.len)) best = { industry, len }
  }
  if (!best) return null
  const group = INDUSTRY_GROUPS[best.industry.group]
  return { industry: best.industry, group, path: [best.industry.label, group.label, group.category.label] }
}

/**
 * A demo's own wording names this trade. Stricter than reading a business's words: the alias must end at a word edge,
 * allowing only a plain suffix (plumb → plumber, plumbing; roof → roofing, never rooftop), so a fantasy clip that happens
 * to contain a similar word is not taken for a trade video.
 */
const SUFFIX = '(s|es|er|ers|ing|ings|ian|ians|ist|ists|ry|y|ics?)?'
const strictRx = (alias: string): RegExp => {
  const word = escape(alias.replace(/^=/, ''))
  return new RegExp(`(^|[^a-z])${word}${alias.startsWith('=') ? '' : SUFFIX}([^a-z]|$)`, 'i')
}
export function mentionsIndustry(text: string, industry: Industry): boolean {
  const t = (text || '').toLowerCase()
  return industry.aliases.some((a) => strictRx(a).test(t))
}

/** Does a piece of text name any other industry in the same group (a sibling trade)? */
export function mentionsGroup(text: string, groupId: string, except: string): Industry | null {
  for (const industry of INDUSTRIES) {
    if (industry.group === groupId && industry.id !== except && mentionsIndustry(text, industry)) return industry
  }
  return null
}

/** Wording of a clip about real work for customers, as opposed to a story that merely contains a similar word. */
export const TRADE_CONTEXT = /\b(repair|repairs|install|installation|contractor|crew|technician|technicians|professional|professionals|company|service|services|team|clinic|studio|shop|firm|office|customer|customers|local|business|quote|appointment|treatment|cleaning|maintenance)\b/i

/** Wording a general-purpose business video tends to carry. A demo needs one of these to count as general-purpose. */
export const GENERAL_PURPOSE_WORDS = /\b(business|company|brand|promo|promotion|promotional|intro|introduction|introducing|welcome|corporate|service|services|spokesperson|advert|advertisement|campaign|about us)\b/i
