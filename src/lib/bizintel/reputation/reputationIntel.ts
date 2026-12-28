/**
 * Customer reputation intelligence, built only from two sources: reviews the business published on its own site
 * (the existing reviewIntel output) and reviews the user imports. Nothing is fetched from Google, Yelp, Trustpilot or
 * any review platform, and this does not replace the Google Reviews API.
 *
 * Every finding carries the sentence it came from. Every score is indicative (see INDICATIVE_NOTE).
 */
import nlp from 'compromise'
import { analyseSentiment, INDICATIVE_NOTE, labelOf, splitSentences, type SentimentLabel, type SentimentResult } from './sentiment'

export interface ReviewItem {
  id: string
  text: string
  author?: string
  rating?: number
  date?: string
  /** "site" = published on the business's own site; "imported" = pasted or loaded by the user. */
  source: 'site' | 'imported'
  sourceUrl?: string
  /** Set by a person. A review is only quoted in a video script or graphic when this is true. */
  permissionToQuote?: boolean
}

export interface SiteReviewLike {
  id: string
  text: string
  author?: string
  rating?: number
  date?: string
  sourceUrl?: string
}

/** Maps the reviewIntel records (structurally typed, so this file is identical in both repos) into review items. */
export function reviewItemsFromSite(records: readonly SiteReviewLike[], permitted: ReadonlySet<string> = new Set()): ReviewItem[] {
  return records.map((r) => ({ id: r.id, text: r.text, author: r.author, rating: r.rating, date: r.date, source: 'site', sourceUrl: r.sourceUrl, permissionToQuote: permitted.has(r.id) }))
}

export interface ThemeDef {
  id: string
  label: string
  words: RegExp
  /** Plain statements VADER scores as neutral ("I waited an hour") that are nonetheless complaints. */
  complaintCue?: RegExp
}

export const THEMES: ThemeDef[] = [
  { id: 'staff', label: 'Staff and attitude', words: /\b(staff|team|owner|manager|receptionist|stylist|technician|therapist|nurse|doctor|dentist|plumber|electrician|waiter|waitress|server|barista|employee|people|rude|friendly|polite|helpful|attentive|welcoming|professional|unprofessional)\b/i },
  { id: 'wait', label: 'Waiting and punctuality', words: /\b(wait|waited|waiting|late|delay|delayed|slow|queue|on time|prompt|punctual|quick|quickly|fast|rushed|took forever|hours?)\b/i, complaintCue: /\b(waited|waiting|late|delayed?|slow|forever|took (over|ages|hours?)|hours? (past|late)|no[- ]show)\b/i },
  { id: 'price', label: 'Price and value', words: /\b(price|prices|pricing|priced|cost|expensive|overpriced|cheap|value|worth|affordable|fee|fees|charge|charged|bill|billing|refund|quote|hidden)\b/i, complaintCue: /\b(overpriced|expensive|hidden|charged (me )?(extra|more)|extra charges?)\b/i },
  { id: 'quality', label: 'Quality of work or product', words: /\b(quality|work|workmanship|result|results|finish|finished|broke|broken|faulty|defect|damaged|perfect|beautiful|fantastic|delicious|fresh|stale|cold|burnt|flawless|sloppy|poor)\b/i },
  { id: 'communication', label: 'Communication and follow-up', words: /\b(communicat\w*|call|called|calls|phone|email|emailed|reply|replied|response|respond\w*|follow[- ]?up|ignored|updates?|informed|explained|answer(ed)?|voicemail|message)\b/i, complaintCue: /\b(nobody|no one) (told|called|replied|responded|got back)|never (called|replied|responded|got back)|ignored|no (reply|response|update)s?\b/i },
  { id: 'booking', label: 'Booking and ordering', words: /\b(book|booked|booking|appointment|schedule|scheduled|reschedul\w*|reservation|order|ordered|checkout|website|online|app|payment)\b/i },
  { id: 'cleanliness', label: 'Cleanliness and atmosphere', words: /\b(clean|cleanliness|dirty|filthy|spotless|tidy|messy|smell|smelly|noisy|noise|atmosphere|ambience|ambiance|cosy|cozy|comfortable|parking|location)\b/i },
  { id: 'delivery', label: 'Delivery and installation', words: /\b(deliver\w*|shipping|shipped|arrived|install\w*|setup|set up|tracking|package|packaging)\b/i },
]

const IMPROVEMENT_PLAYBOOK: Record<string, string[]> = {
  staff: ['Share the specific examples with the team in a short, blame-free huddle.', 'Agree two or three service behaviours (greeting, eye contact, naming the next step) and check them for a month.'],
  wait: ['Tell customers the expected wait or arrival window when they book, and update them if it changes.', 'Look at the busiest hours in your own records and decide whether to add cover at those times.'],
  price: ['Put the full price, and what it includes, in writing before work starts.', 'Check that extra charges are explained up front so the final bill is never a surprise.'],
  quality: ['For each quality complaint, find out what happened and whether it was a one-off or a repeat cause.', 'Add a short final check before a job or product leaves you.'],
  communication: ['Set a reply-time promise you can keep (for example "within one working day") and say it on the site and in voicemail.', 'Send a confirmation message after booking and a short update if anything changes.'],
  booking: ['Walk through your own booking or ordering steps as a customer and write down every point where you got stuck.', 'Make sure the confirmation tells people what happens next.'],
  cleanliness: ['Write a simple opening and closing checklist for the space and sign it off daily.', 'Ask a regular customer to give honest notes on the first impression.'],
  delivery: ['Give a delivery or installation window and tell people who to contact if it slips.', 'Check packaging and handover so items arrive in the condition customers expect.'],
}
export const improvementIdeas = (themeId: string): string[] => IMPROVEMENT_PLAYBOOK[themeId] ?? ['Look at each quote with the team and agree one concrete change to try.']

export interface AnalysedReview {
  item: ReviewItem
  sentiment: SentimentResult
}

export interface Evidence { reviewId: string; quote: string; compound: number; author?: string; source: 'site' | 'imported' }

export interface ThemeFinding {
  themeId: string
  label: string
  /** Number of different reviews that mention the theme in this direction. */
  reviewCount: number
  evidence: Evidence[]
  recurring: boolean
}

export interface PraisedItem { phrase: string; reviewCount: number; evidence: Evidence[] }

export interface ReputationAnalysis {
  total: number
  counts: Record<SentimentLabel, number>
  meanCompound: number
  /** 0-100 mapping of the mean VADER score. Indicative only. */
  indicativeScore: number | null
  satisfactionBand: 'strong' | 'good' | 'mixed' | 'weak' | 'not enough data'
  averageRating: number | null
  ratedCount: number
  praiseThemes: ThemeFinding[]
  complaintThemes: ThemeFinding[]
  praisedServices: PraisedItem[]
  flaggedForManualReview: Array<{ reviewId: string; reasons: string[]; quote: string }>
  reviews: AnalysedReview[]
  caveats: string[]
  confidence: 'indicative'
}

const GENERIC = new Set(['time', 'place', 'day', 'days', 'experience', 'thing', 'things', 'way', 'lot', 'people', 'everyone', 'everything', 'anything', 'something', 'one', 'job', 'business', 'company', 'service', 'services', 'staff', 'team', 'customer', 'customers', 'month', 'months', 'year', 'years', 'week', 'weeks', 'hour', 'hours', 'minute', 'minutes', 'review', 'visit', 'home', 'life', 'money', 'price', 'prices', 'recommend', 'top', 'bit', 'while', 'end', 'first', 'last', 'rest', 'part', 'point', 'side', 'issue', 'issues', 'problem', 'problems', 'owner', 'manager', 'mine', 'yours', 'whole', 'same', 'other', 'others', 'all', 'both', 'each', 'our', 'what', 'who', 'that', 'this', 'there', 'here', 'quote', 'phone', 'email', 'nothing', 'evening', 'morning', 'everything', 'anyone', 'someone'])

function cleanPhrase(raw: string): string[] {
  const stripped = nlp(raw).not('#Adjective').not('#Determiner').not('#Possessive').not('#Pronoun').not('#Value').text('normal')
  return stripped
    .split(/\s+(?:and|&)\s+|,/)
    .map((p) => p.replace(/[^a-z0-9' -]/gi, '').trim().toLowerCase())
    .filter((p) => p.length >= 3 && !GENERIC.has(p) && p.split(' ').every((w) => w.length >= 2) && p.split(' ').length <= 3)
}

const trim = (s: string, n = 220): string => (s.length <= n ? s : `${s.slice(0, n).replace(/\s+\S*$/, '')}…`)

const POSITIVE_SENTENCE = 0.3
const NEGATIVE_SENTENCE = -0.3

function bandOf(score: number | null, n: number): ReputationAnalysis['satisfactionBand'] {
  if (score === null || n < 3) return 'not enough data'
  return score >= 75 ? 'strong' : score >= 60 ? 'good' : score >= 45 ? 'mixed' : 'weak'
}

export function analyseReputation(items: readonly ReviewItem[], opts: { ratingMax?: number; minRecurring?: number } = {}): ReputationAnalysis {
  const ratingMax = opts.ratingMax ?? 5
  const minRecurring = opts.minRecurring ?? 2
  const reviews: AnalysedReview[] = items
    .filter((i) => i.text && i.text.trim())
    .map((item) => ({ item, sentiment: analyseSentiment(item.text, { rating: item.rating, ratingMax }) }))

  const counts: Record<SentimentLabel, number> = { positive: 0, neutral: 0, negative: 0, mixed: 0 }
  for (const r of reviews) counts[r.sentiment.label] += 1
  const total = reviews.length
  const meanCompound = total ? reviews.reduce((a, r) => a + r.sentiment.compound, 0) / total : 0
  const indicativeScore = total ? Math.round((meanCompound + 1) * 50) : null
  const rated = reviews.filter((r) => typeof r.item.rating === 'number' && r.item.rating! >= 0 && r.item.rating! <= ratingMax)
  const averageRating = rated.length ? Math.round((rated.reduce((a, r) => a + (r.item.rating as number), 0) / rated.length) * 10) / 10 : null

  const praise = new Map<string, ThemeFinding & { ids: Set<string> }>()
  const complaint = new Map<string, ThemeFinding & { ids: Set<string> }>()
  const phrases = new Map<string, PraisedItem & { ids: Set<string> }>()

  const add = (map: typeof praise, theme: ThemeDef, ev: Evidence) => {
    let f = map.get(theme.id)
    if (!f) { f = { themeId: theme.id, label: theme.label, reviewCount: 0, evidence: [], recurring: false, ids: new Set() }; map.set(theme.id, f) }
    if (f.ids.has(ev.reviewId)) return
    f.ids.add(ev.reviewId)
    f.reviewCount += 1
    f.evidence.push(ev)
  }

  for (const r of reviews) {
    for (const s of r.sentiment.sentences) {
      const dir = s.compound >= POSITIVE_SENTENCE ? 'p' : s.compound <= NEGATIVE_SENTENCE ? 'n' : null
      const ev: Evidence = { reviewId: r.item.id, quote: trim(s.text), compound: s.compound, author: r.item.author, source: r.item.source }
      if (!dir) {
        // A neutral sentence only counts as a complaint on an explicit cue, and never when its own review reads positive overall.
        if (s.compound < 0.05 && r.sentiment.label !== 'positive') for (const t of THEMES) if (t.complaintCue?.test(s.text)) add(complaint, t, ev)
        continue
      }
      // Praise from a review that may be sarcastic is not trusted: it is listed for manual review instead.
      if (dir === 'p' && r.sentiment.reliability === 'low') continue
      for (const t of THEMES) if (t.words.test(s.text) && !(dir === 'p' && t.complaintCue?.test(s.text) && s.compound < 0.3)) add(dir === 'p' ? praise : complaint, t, ev)
      if (dir === 'p') {
        for (const chunk of nlp(s.text).nouns().out('array') as string[]) {
          for (const phrase of cleanPhrase(chunk)) {
            let p = phrases.get(phrase)
            if (!p) { p = { phrase, reviewCount: 0, evidence: [], ids: new Set() }; phrases.set(phrase, p) }
            if (!p.ids.has(r.item.id)) { p.ids.add(r.item.id); p.reviewCount += 1; p.evidence.push(ev) }
          }
        }
      }
    }
  }

  const finish = (m: typeof praise): ThemeFinding[] =>
    [...m.values()]
      .map(({ ids: _ids, ...f }) => ({ ...f, recurring: f.reviewCount >= minRecurring, evidence: f.evidence.slice(0, 3) }))
      .sort((a, b) => b.reviewCount - a.reviewCount || a.label.localeCompare(b.label))

  const praisedServices = [...phrases.values()]
    .map(({ ids: _ids, ...p }) => ({ ...p, evidence: p.evidence.slice(0, 2) }))
    .sort((a, b) => b.reviewCount - a.reviewCount || a.phrase.localeCompare(b.phrase))
    .slice(0, 12)

  const flagged = reviews
    .filter((r) => r.sentiment.reliability === 'low')
    .map((r) => ({ reviewId: r.item.id, quote: trim(r.item.text), reasons: [...r.sentiment.sarcasmReasons, ...(r.sentiment.likelyNonEnglish ? ['may not be written in English'] : [])] }))

  const caveats = [INDICATIVE_NOTE]
  if (total < 10) caveats.push(`Only ${total} review${total === 1 ? '' : 's'} analysed. With so few, one review can change every figure.`)
  if (flagged.length) caveats.push(`${flagged.length} review${flagged.length === 1 ? '' : 's'} may be sarcastic or not in English, so ${flagged.length === 1 ? 'its' : 'their'} score may be wrong. Read ${flagged.length === 1 ? 'it' : 'them'} yourself.`)
  caveats.push('Sources are limited to reviews on the business’s own site and reviews you imported. This is not a view of Google, Yelp or Trustpilot.')

  return {
    total, counts, meanCompound, indicativeScore, satisfactionBand: bandOf(indicativeScore, total), averageRating, ratedCount: rated.length,
    praiseThemes: finish(praise), complaintThemes: finish(complaint), praisedServices, flaggedForManualReview: flagged, reviews, caveats, confidence: 'indicative',
  }
}

export { labelOf }
