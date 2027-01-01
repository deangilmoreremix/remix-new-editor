import { describe, expect, it } from 'vitest'
import { buildPlanFromRequest } from '../src/plan'
import { buildPublishContent } from '../src/content'
import { costHeadline, costLines, defaultSpendCap, nativeThreadButtonLabel, nativeThreadFacts, publishButtonLabel, publishFacts, spendButtonLabel, spendInputProblem } from '../src/dialogModel'
import { IMG, MODELS } from '../../muapi/test/helpers'
import { POST_BODY } from './helpers'
import { buildNativeActionContent } from '../../muapi/src/publish/nativeActionContent'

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

describe('native thread dialog model (PORT-FIX-02 phase 2b)', () => {
  const part = (id: string, text: string, media: Array<{ path: string; alt: string }> = []) => ({ id, content: `<p>${text}</p>`, media, settings: '{}' })
  const built = () => {
    const b = buildNativeActionContent('thread', {
      provider: 'mastodon', organizationId: 'org_1', integrationId: 'int_1', postId: 'p1', targetId: 'p1', settings: '{}',
      items: [part('p1', 'First'), part('p2', 'Second', [{ path: 'https://cdn.example.com/x.png', alt: 'x' }]), part('p1:firstComment', 'Comment')],
    }, 'user_alice', { accountName: 'Alice', accountHandle: '@alice' })
    if (!b.ok) throw new Error(JSON.stringify(b))
    return b.summary
  }
  it('labels the button with the part count and the platform', () => {
    expect(nativeThreadButtonLabel(built())).toBe('Publish 3-part thread to Mastodon')
  })
  it('lists every part in order with its media, labels the first comment, and says what happens on failure', () => {
    const facts = nativeThreadFacts(built())
    expect(facts.map((f) => f.label)).toEqual(['Where', 'Action', 'Part 1', 'Part 2', 'First comment', 'Post', 'Fingerprint'])
    expect(facts[0].value).toMatch(/Mastodon - Alice \(@alice\)/)
    expect(facts[1].value).toMatch(/3 parts in this order, as one approval/)
    expect(facts[1].value).toMatch(/nothing is retried or reposted/)
    expect(facts[3].value).toMatch(/Second.*https:\/\/cdn\.example\.com\/x\.png/)
    expect(facts[4].value).toMatch(/Comment/)
  })
})
