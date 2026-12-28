import { describe, expect, it } from 'vitest'
import { buildPlanFromRequest } from '../src/plan'
import { buildPublishContent } from '../src/content'
import { costHeadline, costLines, defaultSpendCap, publishButtonLabel, publishFacts, spendButtonLabel, spendInputProblem } from '../src/dialogModel'
import { IMG, MODELS } from '../../muapi/test/helpers'
import { POST_BODY } from './helpers'

const plan = (shared: any) => {
  const r = buildPlanFromRequest({ mode: 'hybrid', rows: ['a', 'b'], shared }, 'user_alice')
  if (!r.ok) throw new Error(r.message)
  return r.summary
}

describe('dialog wording and rules', () => {
  it('names the platforms and exact spend in the buttons', () => {
    const s = buildPublishContent(POST_BODY(), 'user_alice')
    if (!s.ok) throw new Error('x')
    expect(publishButtonLabel(s.summary)).toBe('Publish now to YouTube and TikTok')
    expect(publishFacts(s.summary).map((f) => f.label)).toEqual(['Post', 'Where', 'Video', 'Text', 'Fingerprint', 'Estimated platform fee'])
    expect(spendButtonLabel(0.2, 2)).toBe('Approve spend up to $0.20 for 2 jobs')
    expect(spendButtonLabel(5, 1)).toBe('Approve spend up to $5.00 for 1 job')
  })

  it('priced plan: pre-fills the estimate and requires a limit at or above it', () => {
    const p = plan({ model: MODELS.i2vPriced2, prompt: 'p', imageUrls: [IMG], durationSeconds: 5 })
    expect(defaultSpendCap(p)).toBe(0.1)
    expect(costHeadline(p)).toEqual({ text: 'Estimated total $0.10 for 1 job', unknown: false })
    expect(spendInputProblem(p, { cap: 0.05, acceptUnpriced: false }, 100)).toMatch(/at least/)
    expect(spendInputProblem(p, { cap: 0.1, acceptUnpriced: false }, 100)).toBeNull()
  })

  it('unknown price: flagged, no default limit, needs the tick and a limit', () => {
    const p = plan({ model: MODELS.t2i, prompt: 'hero' })
    expect(costLines(p)).toEqual([{ model: MODELS.t2i, rows: 2, price: 'Price unknown', unknown: true }])
    expect(costHeadline(p).unknown).toBe(true)
    expect(defaultSpendCap(p)).toBeNull()
    expect(spendInputProblem(p, { cap: null, acceptUnpriced: true }, 100)).toMatch(/most you are willing/)
    expect(spendInputProblem(p, { cap: 5, acceptUnpriced: false }, 100)).toMatch(/unknown price/)
    expect(spendInputProblem(p, { cap: 5, acceptUnpriced: true }, 100)).toBeNull()
    expect(spendInputProblem(p, { cap: 500, acceptUnpriced: true }, 100)).toMatch(/at most/)
  })
})
