import { describe, expect, it } from 'vitest'
import { planGeneration } from '../src/planner'
import { isHumanPrincipal, validateSpendAuthorization, type SpendAuthorization } from '../src/spend'
import { FakeClock, IMG, MODELS, authFor } from './helpers'

const clock = new FakeClock()
const priced = planGeneration({ tenantId: 't1', mode: 'hybrid', rowKeys: ['a', 'b'], shared: { model: MODELS.i2vPriced, prompt: 'p', imageUrls: [IMG], durationSeconds: 8 } })
const unpriced = planGeneration({ tenantId: 't1', mode: 'hybrid', rowKeys: ['a'], shared: { model: MODELS.t2i, prompt: 'p' } })
const check = (a: SpendAuthorization | null | undefined, plan = priced, now = clock.now()) => validateSpendAuthorization(a, plan, now)

describe('SpendAuthorization', () => {
  it('accepts a complete, current, plan-bound authorization', () => {
    expect(check(authFor(priced, clock))).toEqual([])
  })
  it('is required', () => {
    expect(check(null)[0]).toMatch(/required/)
    expect(check(undefined)[0]).toMatch(/required/)
  })
  it('must be bound to this exact plan', () => {
    expect(check(authFor(priced, clock, { planHash: 'other' })).join(' ')).toMatch(/different plan/)
    expect(check(authFor(unpriced, clock), priced).join(' ')).toMatch(/different plan/)
  })
  it('expires and cannot be future-dated or longer than allowed', () => {
    expect(check(authFor(priced, clock, { expiresAt: new Date(clock.now() - 1).toISOString() })).join(' ')).toMatch(/expired/)
    expect(check(authFor(priced, clock, { approvedAt: new Date(clock.now() + 10 * 60_000).toISOString() })).join(' ')).toMatch(/future/)
    expect(check(authFor(priced, clock, { expiresAt: new Date(clock.now() + 3 * 86_400_000).toISOString() })).join(' ')).toMatch(/longer than the allowed/)
    expect(check(authFor(priced, clock, { expiresAt: 'soon' })).join(' ')).toMatch(/expiresAt is not a valid date/)
  })
  it('needs a human approver', () => {
    for (const who of ['', '  ', 'agent:claude', 'system', 'mcp:tool', 'cron', 'scheduler-1'.replace('-1', ':1')]) {
      expect(check(authFor(priced, clock, { approvedBy: who })).join(' '), who).toMatch(/approvedBy/)
    }
    expect(isHumanPrincipal('user_2abc')).toBe(true)
    expect(isHumanPrincipal('Pat Smith')).toBe(true)
  })
  it('enforces job and spend limits against the plan estimate', () => {
    expect(check(authFor(priced, clock, { maxJobs: 0 })).join(' ')).toMatch(/maxJobs/)
    expect(check(authFor(priced, clock, { maxSpendUsd: 0 })).join(' ')).toMatch(/maxSpendUsd/)
    expect(check(authFor(priced, clock, { maxSpendUsd: 0.1 })).join(' ')).toMatch(/exceeds the authorized/)
    expect(check(authFor(priced, clock, { maxSpendUsd: 0.3 }))).toEqual([])
  })
  it('does not let an unpriced plan through unless the approver accepts that', () => {
    expect(check(authFor(unpriced, clock, { acceptUnpriced: false }), unpriced).join(' ')).toMatch(/price of this plan is unknown/)
    expect(check(authFor(unpriced, clock, { acceptUnpriced: true }), unpriced)).toEqual([])
  })
  it('never covers a plan that has blockers', () => {
    const blocked = planGeneration({ tenantId: 't1', mode: 'hybrid', rowKeys: ['a'], shared: { model: 'nope' } })
    expect(check(authFor(blocked, clock), blocked).join(' ')).toMatch(/blockers/)
  })
})
