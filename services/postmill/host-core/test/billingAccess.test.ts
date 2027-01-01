import { describe, expect, it } from 'vitest'
import { billingGrantsFeature } from '../src/billingAccess'

const FEATURE = 'smartvideo_full_access'
const NOW = Date.parse('2026-12-26T10:00:00Z')
const item = (over: Record<string, unknown> = {}, features: unknown[] = [{ slug: FEATURE }]) => ({ status: 'active', ended_at: null, plan: { slug: 'pro', features }, ...over })
const sub = (...items: unknown[]) => ({ object: 'commerce_subscription', subscription_items: items })

describe('billingGrantsFeature (Clerk Billing, server side, fail closed)', () => {
  it('grants an active item whose plan lists the exact feature (REST snake_case and SDK camelCase shapes)', () => {
    expect(billingGrantsFeature(sub(item()), FEATURE, NOW)).toBe(true)
    expect(billingGrantsFeature({ subscriptionItems: [{ status: 'active', endedAt: null, plan: { features: [{ slug: FEATURE }] } }] }, FEATURE, NOW)).toBe(true)
    expect(billingGrantsFeature(sub(item({ is_free_trial: true })), FEATURE, NOW)).toBe(true) // a trial is an active item
    expect(billingGrantsFeature(sub(item({}, [{ slug: 'other' }, { slug: `u:${FEATURE}` }])), FEATURE, NOW)).toBe(true) // the claim form of the slug
    expect(billingGrantsFeature(sub(item({ status: 'canceled' }), item()), FEATURE, NOW)).toBe(true) // any one active item is enough
  })
  it('an end in the future is not an end; an end in the past, now or unreadable is', () => {
    expect(billingGrantsFeature(sub(item({ ended_at: NOW + 60_000 })), FEATURE, NOW)).toBe(true)
    expect(billingGrantsFeature(sub(item({ ended_at: NOW })), FEATURE, NOW)).toBe(false)
    expect(billingGrantsFeature(sub(item({ ended_at: NOW - 1 })), FEATURE, NOW)).toBe(false)
    expect(billingGrantsFeature(sub(item({ ended_at: 'garbage' })), FEATURE, NOW)).toBe(false)
  })
  it('denies every other status, however the plan looks', () => {
    for (const status of ['past_due', 'canceled', 'ended', 'expired', 'incomplete', 'upcoming', 'abandoned', 'trialing', '', undefined, 7, null]) {
      expect(billingGrantsFeature(sub(item({ status })), FEATURE, NOW), String(status)).toBe(false)
    }
  })
  it('denies another product\'s feature, a similar slug, no plan, no features and an empty subscription', () => {
    expect(billingGrantsFeature(sub(item({}, [{ slug: 'smartvideo_viral' }])), FEATURE, NOW)).toBe(false)
    expect(billingGrantsFeature(sub(item({}, [{ slug: `${FEATURE}_plus` }, { slug: `x${FEATURE}` }])), FEATURE, NOW)).toBe(false)
    expect(billingGrantsFeature(sub(item({ plan: null })), FEATURE, NOW)).toBe(false)
    expect(billingGrantsFeature(sub(item({ plan: { features: 'smartvideo_full_access' } })), FEATURE, NOW)).toBe(false)
    expect(billingGrantsFeature(sub(item({}, [])), FEATURE, NOW)).toBe(false)
    expect(billingGrantsFeature(sub(item({}, [null, 'smartvideo_full_access', { name: FEATURE }])), FEATURE, NOW)).toBe(false) // only a `slug` counts
    expect(billingGrantsFeature(sub(), FEATURE, NOW)).toBe(false)
  })
  it('denies anything that is not a subscription, and an empty feature name', () => {
    for (const v of [null, undefined, 'x', 1, [], {}, { subscription_items: 'active' }, { subscription_items: [null, 5, 'a'] }, { subscription_items: {} }]) expect(billingGrantsFeature(v, FEATURE, NOW)).toBe(false)
    expect(billingGrantsFeature(sub(item()), '', NOW)).toBe(false)
  })
  it('a customer\'s email or any other field of the subscription never grants anything', () => {
    expect(billingGrantsFeature({ ...sub(), email: 'a@b.c', payer_id: 'x', status: 'active', features: [{ slug: FEATURE }], plan: { features: [{ slug: FEATURE }] } }, FEATURE, NOW)).toBe(false)
  })
})
