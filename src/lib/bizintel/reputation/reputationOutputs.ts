/**
 * Reports and drafts built from a ReputationAnalysis. Findings are labelled indicative and quote the customer's own
 * words. Drafts (response templates, scripts, graphic text) never state anything the reviews did not say, and quote
 * only reviews a person has marked "permission to quote".
 */
import type { ReportDoc, ReportQuote, ReportSection } from './reportDoc'
import { improvementIdeas, type Evidence, type ReputationAnalysis, type ThemeFinding } from './reputationIntel'

const pct = (n: number, total: number): string => (total ? `${Math.round((n / total) * 100)}%` : '0%')
const q = (e: Evidence): ReportQuote => ({ text: e.quote, author: e.author, source: e.source === 'site' ? 'published on the business site' : 'imported review' })

const FOOT = (a: ReputationAnalysis): string[] => [`Indicative findings from ${a.total} review${a.total === 1 ? '' : 's'}. See the caveats below.`, ...a.caveats]

const dedupe = (qs: ReportQuote[]): ReportQuote[] => qs.filter((x, i) => qs.findIndex((y) => y.text === x.text) === i)

const themeSection = (heading: string, themes: ThemeFinding[], empty: string): ReportSection => ({
  heading,
  bullets: themes.length ? themes.map((t) => `${t.label}: mentioned in ${t.reviewCount} review${t.reviewCount === 1 ? '' : 's'}${t.recurring ? ' (recurring)' : ' (single mention, not yet a pattern)'}`) : [empty],
  quotes: dedupe(themes.flatMap((t) => t.evidence.slice(0, 2).map(q))).slice(0, 8),
})

export function customerReputationReport(a: ReputationAnalysis, business = 'This business'): ReportDoc {
  return {
    id: 'reputation-report', title: `${business}: customer reputation report`, label: 'Indicative',
    sections: [
      { heading: 'At a glance', bullets: [
        `${a.total} review${a.total === 1 ? '' : 's'} read: ${a.counts.positive} positive, ${a.counts.neutral} neutral, ${a.counts.negative} negative, ${a.counts.mixed} mixed (${pct(a.counts.positive, a.total)} positive).`,
        a.indicativeScore === null ? 'No score: there are no reviews.' : `Indicative sentiment score: ${a.indicativeScore} out of 100 (${a.satisfactionBand}).`,
        a.averageRating === null ? 'No star ratings were included.' : `Average of the ${a.ratedCount} star rating${a.ratedCount === 1 ? '' : 's'} supplied: ${a.averageRating}.`,
      ] },
      { heading: 'Frequently praised services and things', bullets: a.praisedServices.length ? a.praisedServices.slice(0, 8).map((p) => `${p.phrase} (${p.reviewCount} review${p.reviewCount === 1 ? '' : 's'})`) : ['No repeated praise for a specific service or product was found.'], quotes: a.praisedServices.slice(0, 3).flatMap((p) => p.evidence.slice(0, 1).map(q)) },
      themeSection('What customers praise', a.praiseThemes, 'No clear praise themes.'),
      themeSection('What customers complain about', a.complaintThemes, 'No complaint themes were found in this set of reviews.'),
    ],
    footnotes: FOOT(a),
  }
}

export function satisfactionAssessment(a: ReputationAnalysis, business = 'This business'): ReportDoc {
  const verdict = {
    strong: 'Wording across these reviews is strongly positive.',
    good: 'Wording across these reviews is mostly positive.',
    mixed: 'Wording across these reviews is mixed.',
    weak: 'Wording across these reviews leans negative.',
    'not enough data': 'There are too few reviews to say anything dependable.',
  }[a.satisfactionBand]
  return {
    id: 'satisfaction-assessment', title: `${business}: customer satisfaction assessment`, label: 'Indicative',
    sections: [
      { heading: 'Reading', paragraphs: [verdict, a.indicativeScore === null ? '' : `Indicative score ${a.indicativeScore}/100 from the average of review sentiment. It is a guide to the tone of the words, not a satisfaction survey.`].filter(Boolean) },
      { heading: 'Breakdown', bullets: (['positive', 'neutral', 'mixed', 'negative'] as const).map((k) => `${k}: ${a.counts[k]} (${pct(a.counts[k], a.total)})`) },
      ...(a.flaggedForManualReview.length ? [{ heading: 'Check these by hand', bullets: a.flaggedForManualReview.map((f) => `${f.reasons.join('; ')}`), quotes: a.flaggedForManualReview.slice(0, 5).map((f) => ({ text: f.quote })) }] : []),
    ],
    footnotes: FOOT(a),
  }
}

export function complaintSummary(a: ReputationAnalysis, business = 'This business'): ReportDoc {
  const recurring = a.complaintThemes.filter((t) => t.recurring)
  return {
    id: 'complaint-summary', title: `${business}: complaint summary`, label: 'Indicative',
    sections: [
      { heading: 'Recurring complaint topics', bullets: recurring.length ? recurring.map((t) => `${t.label}: ${t.reviewCount} reviews`) : ['No topic was raised by two or more reviews.'], quotes: recurring.flatMap((t) => t.evidence.slice(0, 2).map(q)).slice(0, 8) },
      { heading: 'Raised once', bullets: a.complaintThemes.filter((t) => !t.recurring).map((t) => t.label), quotes: a.complaintThemes.filter((t) => !t.recurring).flatMap((t) => t.evidence.slice(0, 1).map(q)).slice(0, 5) },
    ],
    footnotes: FOOT(a),
  }
}

export function improvementPlan(a: ReputationAnalysis, business = 'This business'): ReportDoc {
  const ordered = [...a.complaintThemes].sort((x, y) => Number(y.recurring) - Number(x.recurring) || y.reviewCount - x.reviewCount)
  return {
    id: 'improvement-plan', title: `${business}: improvement plan (suggestions)`, label: 'Suggestions',
    sections: ordered.length
      ? ordered.slice(0, 5).map((t, i) => ({ heading: `${i + 1}. ${t.label}`, paragraphs: [`Why: ${t.reviewCount} review${t.reviewCount === 1 ? '' : 's'} raised it${t.recurring ? ' (a pattern)' : ' (once, so confirm it is real before acting)'}.`], bullets: improvementIdeas(t.themeId), quotes: t.evidence.slice(0, 2).map(q) }))
      : [{ heading: 'No complaint themes found', paragraphs: ['Keep doing what customers praise, and keep collecting reviews so a problem shows up early.'] }],
    footnotes: ['These are starting points drawn from common practice, not guarantees. Choose the ones that fit the business.', ...FOOT(a)],
  }
}

export function retentionRecommendations(a: ReputationAnalysis, business = 'This business'): ReportDoc {
  const praised = a.praiseThemes.slice(0, 3).map((t) => t.label.toLowerCase())
  return {
    id: 'retention', title: `${business}: customer retention recommendations (suggestions)`, label: 'Suggestions',
    sections: [
      { heading: 'Build on what is working', bullets: praised.length ? praised.map((p) => `Customers speak well of ${p}. Say so in follow-up messages and on your site, in their words.`) : ['Collect more reviews first so strengths become clear.'] },
      { heading: 'Keep customers coming back', bullets: [
        'Send a short thank-you within a day of a visit or job, with a single easy way to reply.',
        'Ask satisfied customers for permission to quote them, and record the permission.',
        'Follow up on any complaint within the reply time you promise, and ask whether the fix worked.',
        'Offer a reason to return that fits what you sell (a reminder, a seasonal check, a loyalty note). Do not promise discounts you have not decided on.',
      ] },
      ...(a.complaintThemes.some((t) => t.recurring) ? [{ heading: 'Remove reasons to leave', bullets: a.complaintThemes.filter((t) => t.recurring).slice(0, 3).map((t) => `Address “${t.label.toLowerCase()}”: it appears in ${t.reviewCount} reviews.`) }] : []),
    ],
    footnotes: FOOT(a),
  }
}

export function reputationManagementProposal(a: ReputationAnalysis, business = 'This business'): ReportDoc {
  return {
    id: 'reputation-proposal', title: `${business}: reputation management proposal (suggestions)`, label: 'Suggestions',
    sections: [
      { heading: 'Where things stand', paragraphs: [`Based on ${a.total} review${a.total === 1 ? '' : 's'} from the business site and imports (indicative): ${a.satisfactionBand}.`] },
      { heading: 'Proposed routine', bullets: [
        'Weekly: read new reviews, reply to each one, and log anything that needs a fix.',
        'Monthly: re-run this analysis with the latest reviews and compare themes with last month.',
        'Quarterly: pick one recurring complaint and one praised strength to act on and publicise.',
      ] },
      { heading: 'Responding', bullets: ['Use the response templates (positive, neutral, negative) and add one real detail from the review.', 'Never offer compensation or state a cause in public until you have checked the facts.'] },
      { heading: 'Gathering more reviews', bullets: ['Ask after a good experience, in person or by message, and make it easy to say yes.', 'Never pay for, write, or filter reviews. Platforms and consumer rules forbid it.'] },
      { heading: 'Limits', bullets: ['This work reads only your own site and text you imported. It does not monitor Google, Yelp or Trustpilot.'] },
    ],
    footnotes: FOOT(a),
  }
}

export function reviewResponseTemplates(business = '[Business]'): ReportDoc {
  return {
    id: 'review-response-templates', title: 'Review response templates', label: 'Template',
    sections: [
      { heading: 'Positive review', paragraphs: [`Thank you, [Name]. It means a lot to the team at ${business} to hear this. [Add one detail they mentioned, in your own words.] We look forward to seeing you again.`] },
      { heading: 'Neutral or mixed review', paragraphs: [`Thank you for the feedback, [Name]. We are glad [the part they liked] worked for you, and we would like to understand [the part they did not]. If you are happy to, please contact us at [contact method] so we can listen properly.`] },
      { heading: 'Negative review', paragraphs: [`[Name], we are sorry your experience with ${business} fell short. This is not what we want for our customers. We would like to understand what happened and put it right if we can. Please contact us at [contact method] and we will respond [within the time you can promise].`] },
    ],
    footnotes: ['Templates only. They make no claim about what happened, what will be offered, or who was at fault. Check the facts and add your own words before posting.'],
  }
}

export interface QuotableItem { id: string; quote: string; author: string }

const excerpt = (text: string, max: number): string => {
  const t = text.replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max)
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '))
  return stop >= 20 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : max).replace(/[,;:\s]+$/, '')}…`
}

/** Positive, attributed, permitted, and not flagged as possibly sarcastic. */
export function quotableReviews(a: ReputationAnalysis, max = 140): QuotableItem[] {
  return a.reviews
    .filter((r) => r.item.permissionToQuote === true && !!r.item.author?.trim() && r.sentiment.label === 'positive' && !r.sentiment.possibleSarcasm)
    .sort((x, y) => y.sentiment.compound - x.sentiment.compound)
    .map((r) => ({ id: r.item.id, quote: excerpt(r.item.text, max), author: r.item.author!.trim() }))
}

const NO_PERMISSION: ReportSection = { heading: 'Nothing to quote yet', paragraphs: ['No review has both a named author and your “permission to quote” tick, and reads as clearly positive. Tick permission only for customers who agreed to be quoted.'] }

export function testimonialVideoScript(a: ReputationAnalysis, business = '[Business]', max = 3): ReportDoc {
  const items = quotableReviews(a).slice(0, max)
  return {
    id: 'testimonial-video-script', title: 'Testimonial video script (draft)', label: 'Suggestions',
    sections: items.length ? [
      { heading: 'Opening (3 seconds)', paragraphs: [`On screen: ${business} logo. Text: “What customers say.”`] },
      ...items.map((it, i) => ({ heading: `Scene ${i + 1}`, paragraphs: [`On screen: “${it.quote}” — ${it.author}`, 'Voiceover: read the words exactly as written, or leave the scene silent with the text on screen.'] })),
      { heading: 'Close', paragraphs: [`On screen: ${business}, with your contact or booking line.`] },
    ] : [NO_PERMISSION],
    footnotes: ['Only quotes with a named author and a recorded permission are used, word for word. Add no claims, numbers or ratings that the customer did not give.'],
  }
}

export function testimonialGraphicText(a: ReputationAnalysis, max = 160): ReportDoc {
  const items = quotableReviews(a, max).slice(0, 5)
  return {
    id: 'testimonial-graphic-text', title: 'Testimonial graphic text (draft)', label: 'Suggestions',
    sections: items.length ? items.map((it, i) => ({ heading: `Graphic ${i + 1}`, paragraphs: [`“${it.quote}”`, `— ${it.author}`] })) : [NO_PERMISSION],
    footnotes: ['Words are the customer’s own, unedited apart from cutting at a sentence end. Quote only with permission.'],
  }
}

export interface ReputationOutputSet { id: string; label: string; doc: ReportDoc }

export function allReputationOutputs(a: ReputationAnalysis, business?: string): ReputationOutputSet[] {
  const docs: Array<[string, ReportDoc]> = [
    ['Reputation report', customerReputationReport(a, business)],
    ['Satisfaction assessment', satisfactionAssessment(a, business)],
    ['Complaint summary', complaintSummary(a, business)],
    ['Improvement plan', improvementPlan(a, business)],
    ['Retention recommendations', retentionRecommendations(a, business)],
    ['Reputation management proposal', reputationManagementProposal(a, business)],
    ['Review response templates', reviewResponseTemplates(business)],
    ['Testimonial video script', testimonialVideoScript(a, business)],
    ['Testimonial graphic text', testimonialGraphicText(a)],
  ]
  return docs.map(([label, doc]) => ({ id: doc.id, label, doc }))
}
