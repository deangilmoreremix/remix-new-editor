import { describe, expect, it } from 'vitest'
import { createInMemoryLedgerStore, createPostgrestLedgerStore, createSpendLedger, type SpendLedgerStore } from '../src/spendLedger'
import { handleSettleRequest } from '../src/bridgeSettle'

const T0 = Date.parse('2026-12-26T10:00:00Z')
const ID1 = 'a'.repeat(32)
const ID2 = 'b'.repeat(32)
const ID3 = 'c'.repeat(32)
const mk = (caps = { dailyUsd: 5 as number | null, monthlyUsd: 50 as number | null }, store: SpendLedgerStore = createInMemoryLedgerStore()) => {
  let t = T0
  const ledger = createSpendLedger({ store, caps, now: () => t })
  return { ledger, store, at: (ms: number) => { t = ms } }
}
const grant = (ledger: ReturnType<typeof mk>['ledger'], id: string, usd = 2, userId = 'u1') => ledger.reserve({ userId, ref: `bridge:${id}`, amountUsd: usd, source: 'bridge' })
const day = async (ledger: ReturnType<typeof mk>['ledger'], userId = 'u1') => (await ledger.usage(userId)).day.reservedUsd

describe('settling a bridge reservation (unused part goes back to the daily total)', () => {
  it('the lockout this fixes: three batches that each spent a little no longer use up the day', async () => {
    const { ledger } = mk({ dailyUsd: 5, monthlyUsd: 50 })
    expect(await grant(ledger, ID1)).toMatchObject({ ok: true })
    expect(await grant(ledger, ID2)).toMatchObject({ ok: true })
    // Without a settle the third approval is refused although only 0.20 USD was spent: 4 USD reserved, 2 more does not fit in 5.
    expect(await grant(ledger, ID3)).toMatchObject({ ok: false, code: 'daily_cap' })
    expect(await ledger.settle({ userId: 'u1', ref: `bridge:${ID1}`, spentUsd: 0.1 })).toMatchObject({ ok: true, releasedUsd: 1.9, keptUsd: 0.1, alreadySettled: false })
    expect(await ledger.settle({ userId: 'u1', ref: `bridge:${ID2}`, spentUsd: 0.1 })).toMatchObject({ ok: true, releasedUsd: 1.9 })
    expect(await day(ledger)).toBe(0.2)
    expect(await grant(ledger, ID3)).toMatchObject({ ok: true })
  })

  it('what was spent stays counted, rounded up to whole cents, and the cap still refuses an over-spend', async () => {
    const { ledger } = mk({ dailyUsd: 2, monthlyUsd: 50 })
    await grant(ledger, ID1)
    expect(await ledger.settle({ userId: 'u1', ref: `bridge:${ID1}`, spentUsd: 0.101 })).toMatchObject({ ok: true, releasedUsd: 1.89, keptUsd: 0.11 })
    expect(await day(ledger)).toBe(0.11)
    expect((await ledger.usage('u1')).month.reservedUsd).toBe(0.11)
    // The remaining room is exactly the cap minus what was spent: a request for more than that is refused, as before.
    expect(await ledger.reserve({ userId: 'u1', ref: 'bridge:big', amountUsd: 1.9, source: 'bridge' })).toMatchObject({ ok: false, code: 'daily_cap' })
    expect(await ledger.reserve({ userId: 'u1', ref: 'bridge:fits', amountUsd: 1.89, source: 'bridge' })).toMatchObject({ ok: true })
  })

  it('never gives back more than was reserved: spent above the reservation releases nothing', async () => {
    const { ledger } = mk()
    await grant(ledger, ID1)
    expect(await ledger.settle({ userId: 'u1', ref: `bridge:${ID1}`, spentUsd: 99 })).toMatchObject({ ok: true, releasedUsd: 0, keptUsd: 2 })
    expect(await day(ledger)).toBe(2)
  })

  it('a batch that spent nothing gives the whole reservation back', async () => {
    const { ledger } = mk()
    await grant(ledger, ID1)
    expect(await ledger.settle({ userId: 'u1', ref: `bridge:${ID1}`, spentUsd: 0 })).toMatchObject({ ok: true, releasedUsd: 2, keptUsd: 0 })
    expect(await day(ledger)).toBe(0)
  })

  it('is idempotent: a second call, a retry with a smaller number and two tabs give back once', async () => {
    const { ledger } = mk()
    await grant(ledger, ID1)
    const ref = `bridge:${ID1}`
    expect(await ledger.settle({ userId: 'u1', ref, spentUsd: 1.5 })).toMatchObject({ ok: true, releasedUsd: 0.5, alreadySettled: false })
    expect(await ledger.settle({ userId: 'u1', ref, spentUsd: 1.5 })).toMatchObject({ ok: true, releasedUsd: 0, alreadySettled: true })
    // A second report that claims less spend cannot take more back.
    expect(await ledger.settle({ userId: 'u1', ref, spentUsd: 0 })).toMatchObject({ ok: true, releasedUsd: 0, alreadySettled: true })
    expect(await day(ledger)).toBe(1.5)
    const { ledger: l2 } = mk()
    await grant(l2, ID2)
    const both = await Promise.all([l2.settle({ userId: 'u1', ref: `bridge:${ID2}`, spentUsd: 0.2 }), l2.settle({ userId: 'u1', ref: `bridge:${ID2}`, spentUsd: 0.2 }), l2.settle({ userId: 'u1', ref: `bridge:${ID2}`, spentUsd: 0 })])
    expect(both.filter((r) => r.ok && !r.alreadySettled)).toHaveLength(1)
    expect(await day(l2)).toBeGreaterThanOrEqual(0)
    const given = both.reduce((n, r) => n + (r.ok ? r.releasedUsd : 0), 0)
    expect(given).toBeLessThanOrEqual(2)
    expect(await day(l2)).toBe(Math.round((2 - given) * 100) / 100)
  })

  it('is scoped to the owner: another customer cannot settle (or learn about) a reservation, and nothing changes', async () => {
    const { ledger } = mk()
    await grant(ledger, ID1, 2, 'u1')
    expect(await ledger.settle({ userId: 'u2', ref: `bridge:${ID1}`, spentUsd: 0 })).toMatchObject({ ok: false, code: 'unknown_reservation' })
    expect(await ledger.settle({ userId: 'u2', ref: `bridge:nope`, spentUsd: 0 })).toMatchObject({ ok: false, code: 'unknown_reservation' })
    expect(await day(ledger, 'u1')).toBe(2)
    expect(await day(ledger, 'u2')).toBe(0)
  })

  it('only bridge reservations can be settled: approvals, agent reservations and the marker itself are refused', async () => {
    const { ledger } = mk()
    await ledger.reserve({ userId: 'u1', ref: 'spend:abc', amountUsd: 1, source: 'agent' })
    await ledger.reserve({ userId: 'u1', ref: `bridge:${ID1}x`, amountUsd: 1, source: 'approval' })
    expect(await ledger.settle({ userId: 'u1', ref: 'spend:abc', spentUsd: 0 })).toMatchObject({ ok: false, code: 'unknown_reservation' })
    expect(await ledger.settle({ userId: 'u1', ref: `bridge:${ID1}x`, spentUsd: 0 })).toMatchObject({ ok: false, code: 'not_settleable' })
    await grant(ledger, ID2)
    await ledger.settle({ userId: 'u1', ref: `bridge:${ID2}`, spentUsd: 0.5 })
    expect(await ledger.settle({ userId: 'u1', ref: `bridge:${ID2}:settled`, spentUsd: 0 })).toMatchObject({ ok: false })
    expect(await day(ledger)).toBe(2.5)
  })

  it('a settled reservation can no longer be released in full, and a released one cannot be settled', async () => {
    const { ledger } = mk()
    await grant(ledger, ID1)
    await ledger.settle({ userId: 'u1', ref: `bridge:${ID1}`, spentUsd: 1.5 })
    expect(await ledger.release('u1', `bridge:${ID1}`)).toBe(false)
    expect(await day(ledger)).toBe(1.5)
    await grant(ledger, ID2)
    expect(await ledger.release('u1', `bridge:${ID2}`)).toBe(true)
    expect(await ledger.settle({ userId: 'u1', ref: `bridge:${ID2}`, spentUsd: 0 })).toMatchObject({ ok: true, releasedUsd: 0, alreadySettled: true })
    expect(await day(ledger)).toBe(1.5)
  })

  it('the totals never drop below what the batches reported as spent, across several reservations', async () => {
    const { ledger } = mk({ dailyUsd: 20, monthlyUsd: 100 })
    const spent = [0.4, 1.25, 2, 0]
    const ids = ['d'.repeat(32), 'e'.repeat(32), 'f'.repeat(32), '1'.repeat(32)]
    for (const id of ids) await grant(ledger, id)
    for (let i = 0; i < ids.length; i++) {
      await ledger.settle({ userId: 'u1', ref: `bridge:${ids[i]}`, spentUsd: spent[i] })
      await ledger.settle({ userId: 'u1', ref: `bridge:${ids[i]}`, spentUsd: 0 })
    }
    const u = await ledger.usage('u1')
    expect(u.day.reservedUsd).toBe(3.65)
    expect(u.month.reservedUsd).toBe(3.65)
  })

  it('still works after the token has expired (a later day), and gives back to the period it was reserved in', async () => {
    const { ledger, at } = mk()
    await grant(ledger, ID1)
    at(T0 + 26 * 3_600_000)
    await grant(ledger, ID2)
    expect(await ledger.settle({ userId: 'u1', ref: `bridge:${ID1}`, spentUsd: 0.3 })).toMatchObject({ ok: true, releasedUsd: 1.7 })
    expect(await day(ledger)).toBe(2) // today's reservation is untouched
    expect((await ledger.usage('u1')).month.reservedUsd).toBe(2.3)
    expect(await ledger.settle({ userId: 'u1', ref: `bridge:${ID1}`, spentUsd: 0 })).toMatchObject({ alreadySettled: true })
  })

  it('refuses malformed amounts and malformed references without touching anything', async () => {
    const { ledger } = mk()
    await grant(ledger, ID1)
    for (const spentUsd of [-1, NaN, Infinity, '0' as never, null as never]) expect(await ledger.settle({ userId: 'u1', ref: `bridge:${ID1}`, spentUsd })).toMatchObject({ ok: false, code: 'invalid_amount' })
    expect(await ledger.settle({ userId: 'u1', ref: 'bad ref', spentUsd: 0 })).toMatchObject({ ok: false })
    expect(await ledger.settle({ userId: '', ref: `bridge:${ID1}`, spentUsd: 0 })).toMatchObject({ ok: false })
    expect(await day(ledger)).toBe(2)
  })

  it('fails closed: a store error propagates, nothing is given back, and a retry then works once', async () => {
    const inner = createInMemoryLedgerStore()
    let down = false
    const flaky: SpendLedgerStore = { ...inner, insertEntry: async (e) => { if (down) throw new Error('db down'); return inner.insertEntry(e) }, getEntry: async (u, r) => { if (down) throw new Error('db down'); return inner.getEntry(u, r) } }
    const { ledger } = mk({ dailyUsd: 5, monthlyUsd: 50 }, flaky)
    await grant(ledger, ID1)
    down = true
    await expect(ledger.settle({ userId: 'u1', ref: `bridge:${ID1}`, spentUsd: 0 })).rejects.toThrow('db down')
    down = false
    expect(await day(ledger)).toBe(2)
    expect(await ledger.settle({ userId: 'u1', ref: `bridge:${ID1}`, spentUsd: 0 })).toMatchObject({ ok: true, releasedUsd: 2 })
    expect(await day(ledger)).toBe(0)
  })

  it('a crash after the claim keeps the money counted (never released twice, never under-counted)', async () => {
    const inner = createInMemoryLedgerStore()
    let broken = false
    const store: SpendLedgerStore = { ...inner, casPeriod: async (...a) => { if (broken) throw new Error('crash'); return inner.casPeriod(...a) } }
    const { ledger } = mk({ dailyUsd: 5, monthlyUsd: 50 }, store)
    await grant(ledger, ID1)
    broken = true
    await expect(ledger.settle({ userId: 'u1', ref: `bridge:${ID1}`, spentUsd: 0.5 })).rejects.toThrow('crash')
    broken = false
    expect(await ledger.settle({ userId: 'u1', ref: `bridge:${ID1}`, spentUsd: 0.5 })).toMatchObject({ ok: true, releasedUsd: 0, alreadySettled: true })
    expect(await day(ledger)).toBe(2)
  })
})

describe('PostgREST store: the settled marker carries released_at', () => {
  it('sends released_at only when the entry is already released', async () => {
    const bodies: unknown[] = []
    const store = createPostgrestLedgerStore({ url: 'http://db.test', serviceKey: 'k', fetchImpl: async (_u, init) => { bodies.push(JSON.parse(init.body ?? '{}')); return { ok: true, status: 201, text: async () => '' } } })
    await store.insertEntry({ userId: 'u', ref: 'bridge:x', source: 'bridge', amountUsd: 2, createdAt: '2026-12-26T10:00:00.000Z', releasedAt: null })
    await store.insertEntry({ userId: 'u', ref: 'bridge:x:settled', source: 'bridge', amountUsd: 1.9, createdAt: '2026-12-26T10:00:00.000Z', releasedAt: '2026-12-26T10:00:00.000Z' })
    expect(bodies[0]).not.toHaveProperty('released_at')
    expect(bodies[1]).toMatchObject({ released_at: '2026-12-26T10:00:00.000Z', amount_usd: 1.9 })
  })
})

describe('handleSettleRequest (the endpoint body, shared by both host apps)', () => {
  const withLedger = async () => { const m = mk(); await grant(m.ledger, ID1); return m }
  it('settles the signed-in customer\'s own reservation and answers what it gave back', async () => {
    const { ledger } = await withLedger()
    const out = await handleSettleRequest('u1', { authorizationId: ID1, spentUsd: 0.1 }, () => ledger)
    expect(out).toEqual({ status: 200, body: { ok: true, releasedUsd: 1.9, keptUsd: 0.1, alreadySettled: false } })
    expect((await handleSettleRequest('u1', { authorizationId: ID1, spentUsd: 0.1 }, () => ledger)).body).toMatchObject({ releasedUsd: 0, alreadySettled: true })
  })
  it('answers 404 for another customer\'s reservation and for one that never existed (same answer), and changes nothing', async () => {
    const { ledger } = await withLedger()
    expect(await handleSettleRequest('u2', { authorizationId: ID1, spentUsd: 0 }, () => ledger)).toEqual({ status: 404, body: { error: 'unknown_reservation' } })
    expect(await handleSettleRequest('u1', { authorizationId: ID2, spentUsd: 0 }, () => ledger)).toEqual({ status: 404, body: { error: 'unknown_reservation' } })
    expect(await day(ledger)).toBe(2)
  })
  it('rejects a malformed body: extra keys (a ref, an amount to release), a bad id, a bad or negative number', async () => {
    const { ledger } = await withLedger()
    for (const release of [null, [], 'x', {}, { authorizationId: ID1 }, { authorizationId: ID1, spentUsd: -1 }, { authorizationId: ID1, spentUsd: '0' }, { authorizationId: ID1, spentUsd: 1e9 }, { authorizationId: 'bridge:' + ID1, spentUsd: 0 }, { authorizationId: ID1 + '/../x', spentUsd: 0 }, { authorizationId: ID1, spentUsd: 0, ref: 'spend:abc' }, { authorizationId: ID1, spentUsd: 0, releaseUsd: 5 }]) {
      expect((await handleSettleRequest('u1', release, () => ledger)).status).toBe(400)
    }
    expect(await day(ledger)).toBe(2)
  })
  it('answers 503 when the ledger cannot be read (nothing is given back) and 200 "not configured" when no ledger exists', async () => {
    const inner = createInMemoryLedgerStore()
    const { ledger } = mk(undefined, { ...inner, getEntry: async () => { throw new Error('db down') } })
    expect(await handleSettleRequest('u1', { authorizationId: ID1, spentUsd: 0 }, () => ledger)).toEqual({ status: 503, body: { error: 'ledger_unavailable' } })
    expect(await handleSettleRequest('u1', { authorizationId: ID1, spentUsd: 0 }, () => { throw new Error('no db settings') })).toEqual({ status: 503, body: { error: 'ledger_unavailable' } })
    expect(await handleSettleRequest('u1', { authorizationId: ID1, spentUsd: 0 }, () => null)).toMatchObject({ status: 200, body: { ledger: 'not_configured', releasedUsd: 0 } })
  })
})
