import { describe, expect, it } from 'vitest'
import { MODELS, IMG } from '../../muapi/test/helpers'
import { createPostgrestApprovalRows } from '../src/postgrestStore'
import { makeHost } from './helpers'

const USER = 'user_alice'
const full = (n = 1) => ({ mode: 'full', requests: Array.from({ length: n }, (_, i) => ({ rowKey: `r${i}`, request: { model: MODELS.i2vPriced2, prompt: `p${i}`, imageUrls: [IMG], durationSeconds: 5 } })) })

describe('findApprovedSpend: the approval a person already gave for exactly one plan', () => {
  it('returns the unused, unexpired authorization of THIS user for THIS plan hash, and consuming it ends the lookup', async () => {
    const h = makeHost()
    const auth = (await h.service.handle(USER, { action: 'approve_spend', plan: full(), maxSpendUsd: 1 })).body.authorization as any
    const found = await h.store.findApprovedSpend(USER, auth.planHash)
    expect(found).toMatchObject({ approvedBy: USER, planHash: auth.planHash, maxSpendUsd: 1 })
    expect(Object.keys(found!).sort()).toEqual(['approvedAt', 'approvedBy', 'expiresAt', 'maxJobs', 'maxSpendUsd', 'planHash'])
    expect(await h.store.consume('spend', found!)).toBe(true)
    expect(await h.store.findApprovedSpend(USER, auth.planHash)).toBeNull()
    expect(await h.store.consume('spend', found!)).toBe(false)
  })
  it('never returns another user\'s approval, another plan\'s approval, an expired one, or a publish approval', async () => {
    const h = makeHost()
    const auth = (await h.service.handle(USER, { action: 'approve_spend', plan: full(), maxSpendUsd: 1 })).body.authorization as any
    expect(await h.store.findApprovedSpend('user_bob', auth.planHash)).toBeNull()
    expect(await h.store.findApprovedSpend(USER, 'f'.repeat(64))).toBeNull()
    expect(await h.store.findApprovedSpend('', auth.planHash)).toBeNull()
    h.clock.advance(25 * 60 * 60_000)
    expect(await h.store.findApprovedSpend(USER, auth.planHash)).toBeNull()
  })
  it('newest approval first when the person approved the same plan twice', async () => {
    const h = makeHost()
    const a = (await h.service.handle(USER, { action: 'approve_spend', plan: full(), maxSpendUsd: 1 })).body.authorization as any
    h.clock.advance(60_000)
    const b = (await h.service.handle(USER, { action: 'approve_spend', plan: full(), maxSpendUsd: 2 })).body.authorization as any
    expect(a.planHash).toBe(b.planHash)
    expect((await h.store.findApprovedSpend(USER, a.planHash))?.maxSpendUsd).toBe(2)
  })
  it('over PostgREST it is one read-only GET scoped by user, subject, unused and unexpired (no write)', async () => {
    const calls: Array<{ method: string; url: string }> = []
    const rows = createPostgrestApprovalRows({ url: 'https://p.supabase.co', serviceKey: 'k', fetchImpl: async (url, init) => { calls.push({ method: init.method, url }); return { ok: true, status: 200, text: async () => '[]' } } })
    expect(await rows.findUnused('spend', 'user_a', 'a'.repeat(64), '2026-06-01T00:00:00.000Z')).toBeNull()
    expect(calls).toHaveLength(1)
    expect(calls[0].method).toBe('GET')
    for (const part of ['kind=eq.spend', 'clerk_user_id=eq.user_a', `subject=eq.${'a'.repeat(64)}`, 'used_at=is.null', 'expires_at=gt.', 'order=issued_at.desc', 'limit=1']) expect(calls[0].url).toContain(part)
    // an unsafe subject never reaches the database
    expect(await rows.findUnused('spend', 'user_a', "x'; drop table", '2026-06-01T00:00:00.000Z')).toBeNull()
    expect(calls).toHaveLength(1)
  })
  it('a database outage is an error, never "no approval needed"', async () => {
    const rows = createPostgrestApprovalRows({ url: 'https://p.supabase.co', serviceKey: 'k', fetchImpl: async () => ({ ok: false, status: 503, text: async () => '' }) })
    await expect(rows.findUnused('spend', 'u', 'a'.repeat(64), new Date().toISOString())).rejects.toThrow(/HTTP 503/)
  })
})
