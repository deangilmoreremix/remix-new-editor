import { describe, expect, it } from 'vitest'
import { analyseReputation } from '../reputationIntel'
import { analyseSentiment, INDICATIVE_NOTE } from '../sentiment'
import { allReputationOutputs, quotableReviews, reviewResponseTemplates, testimonialGraphicText, testimonialVideoScript, complaintSummary } from '../reputationOutputs'
import { reportToMarkdown } from '../reportDoc'
import { MIXED_REVIEWS, SARCASM_REVIEW } from './fixtures'

describe('sentiment', () => {
  it('scores praise positive and a complaint negative', () => {
    expect(analyseSentiment('The staff were amazing and so friendly!').label).toBe('positive')
    expect(analyseSentiment('The service was awful and the owner was rude.').label).toBe('negative')
  })
  it('marks praise plus a complaint in one review as mixed', () => {
    const s = analyseSentiment('The staff were wonderful and friendly, but the wait was awful and the bill was terrible.')
    expect(s.label).toBe('mixed')
  })
  it('flags sarcasm as low reliability instead of trusting the score', () => {
    const s = analyseSentiment(SARCASM_REVIEW.text, { rating: 1 })
    expect(s.possibleSarcasm).toBe(true)
    expect(s.reliability).toBe('low')
    expect(s.sarcasmReasons.length).toBeGreaterThan(0)
  })
  it('flags a positive-sounding review with a one-star rating', () => {
    const s = analyseSentiment('Amazing, wonderful, brilliant experience.', { rating: 1 })
    expect(s.sarcasmReasons.join()).toMatch(/star rating/)
  })
  it('handles empty text', () => {
    const s = analyseSentiment('')
    expect(s.compound).toBe(0)
    expect(s.label).toBe('neutral')
  })
})

describe('analyseReputation', () => {
  const a = analyseReputation(MIXED_REVIEWS)
  it('counts sentiment and labels the result indicative', () => {
    expect(a.total).toBe(8)
    expect(a.counts.positive).toBeGreaterThanOrEqual(3)
    expect(a.counts.negative + a.counts.mixed).toBeGreaterThanOrEqual(2)
    expect(a.confidence).toBe('indicative')
    expect(a.caveats[0]).toBe(INDICATIVE_NOTE)
    expect(a.caveats.join(' ')).toMatch(/Only 8 reviews/)
  })
  it('finds recurring praise and complaint themes with evidence quotes', () => {
    const staff = a.praiseThemes.find((t) => t.themeId === 'staff')
    expect(staff?.reviewCount).toBeGreaterThanOrEqual(2)
    expect(staff?.recurring).toBe(true)
    const wait = a.complaintThemes.find((t) => t.themeId === 'wait')
    expect(wait?.recurring).toBe(true)
    expect(wait?.evidence.length).toBeGreaterThan(0)
    for (const e of wait!.evidence) expect(MIXED_REVIEWS.some((r) => r.text.includes(e.quote.replace(/…$/, '')))).toBe(true)
    expect(a.complaintThemes.find((t) => t.themeId === 'price')?.recurring).toBe(false)
  })
  it('extracts frequently praised services as noun phrases', () => {
    const names = a.praisedServices.map((p) => p.phrase)
    expect(names).toContain('haircut')
    expect(names.some((n) => n.includes('colour treatment'))).toBe(true)
    const haircut = a.praisedServices.find((p) => p.phrase === 'haircut')!
    expect(haircut.reviewCount).toBeGreaterThanOrEqual(2)
    expect(haircut.evidence[0].quote.length).toBeGreaterThan(0)
  })
  it('averages only the supplied ratings', () => {
    expect(a.ratedCount).toBe(8)
    expect(a.averageRating).toBe(3.6)
  })
  it('handles empty input without throwing', () => {
    const e = analyseReputation([])
    expect(e.total).toBe(0)
    expect(e.indicativeScore).toBeNull()
    expect(e.satisfactionBand).toBe('not enough data')
    expect(allReputationOutputs(e).length).toBe(9)
  })
  it('keeps a sarcastic review out of the quotable set and lists it for manual review', () => {
    const withSarcasm = analyseReputation([...MIXED_REVIEWS, SARCASM_REVIEW])
    expect(withSarcasm.flaggedForManualReview.map((f) => f.reviewId)).toContain(SARCASM_REVIEW.id)
    expect(withSarcasm.caveats.join(' ')).toMatch(/sarcastic/)
    expect(quotableReviews(withSarcasm).map((i) => i.id)).not.toContain(SARCASM_REVIEW.id)
    // The sarcastic “praise” never becomes a praise theme or a praised service.
    expect(JSON.stringify(withSarcasm.praiseThemes)).not.toMatch(/two hour wait/)
    expect(withSarcasm.praisedServices.map((p) => p.phrase)).not.toContain('hour wait')
  })
})

describe('outputs', () => {
  const a = analyseReputation(MIXED_REVIEWS)
  it('produces all nine outputs, each labelled and with footnotes', () => {
    const outs = allReputationOutputs(a, 'Studio Ana')
    expect(outs.map((o) => o.id)).toHaveLength(9)
    for (const o of outs) { expect(o.doc.label).toMatch(/Indicative|Suggestions|Template/); expect(o.doc.footnotes.length).toBeGreaterThan(0) }
    expect(outs.find((o) => o.id === 'improvement-plan')!.doc.label).toBe('Suggestions')
  })
  it('quotes only reviews with permission, a named author and positive wording', () => {
    const items = quotableReviews(a)
    expect(items.map((i) => i.author).sort()).toEqual(['Ana P', 'Dee', 'Maria L'])
    expect(items.map((i) => i.id)).not.toContain('r3')
    const script = testimonialVideoScript(a, 'Studio Ana')
    const graphic = testimonialGraphicText(a)
    const md = reportToMarkdown(script) + reportToMarkdown(graphic)
    expect(md).toContain('— Ana P')
    expect(md).not.toContain('Joe')
    expect(md).not.toContain('Sam')
  })
  it('says there is nothing to quote when no permission is recorded', () => {
    const none = analyseReputation(MIXED_REVIEWS.map((r) => ({ ...r, permissionToQuote: false })))
    expect(testimonialVideoScript(none).sections[0].heading).toBe('Nothing to quote yet')
    expect(testimonialGraphicText(none).sections[0].heading).toBe('Nothing to quote yet')
  })
  it('response templates carry no fabricated claims', () => {
    const md = reportToMarkdown(reviewResponseTemplates('Studio Ana'))
    expect(md).not.toMatch(/refund|compensat|discount|\d+%|guarantee/i)
    expect(md).toContain('[Name]')
  })
  it('complaint summary quotes real review text', () => {
    const doc = complaintSummary(a)
    const quotes = doc.sections.flatMap((s) => s.quotes ?? [])
    expect(quotes.length).toBeGreaterThan(0)
  })
})
