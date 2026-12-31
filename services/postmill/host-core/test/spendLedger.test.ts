import { describe, expect, it } from 'vitest'
import { createInMemoryLedgerStore, createPostgrestLedgerStore, createSpendLedger, ledgerCapsFromEnv, toCents, type SpendLedgerStore } from '../src/spendLedger'
import { makeHost } from './helpers'

const T0 = Date.parse('2026-12-26T10:00:00Z')
const mk = (caps = { dailyUsd: 1 as number | null, monthlyUsd: 3 as number | null }, store: SpendLedgerStore = createInMemoryLedgerStore()) => {
  let t = T0
  const ledger = createSpendLedger({ store, caps, now: () => t })
  return { ledger, store, at: (ms: number) => { t = ms } }
}

describe('per-account spend ledger', () => {
  it('reserves, counts a reference once, and refuses what would pass the daily cap before anything is reserved', async () => {
    const { ledger } = mk()
    expect(await ledger.reserve({ userId: 'u1', ref: 'a', amountUsd: 0.6, source: 'approval' })).toMatchObject({ ok: true, duplicate: false })
    expect(await ledger.reserve({ userId: 'u1', ref: 'a', amountUsd: 0.6, source: 'approval' })).toMatchObject({ ok: true, duplicate: true })
    expect((await ledger.usage('u1')).day.reservedUsd).toBe(0.6)
    const over = await ledger.reserve({ userId: 'u1', ref: 'b', amountUsd: 0.5, source: 'approval' })
    expect(over).toMatchObject({ ok: false, code: 'daily_cap' })
    expect((await ledger.usage('u1')).day.reservedUsd).toBe(0.6)
    expect((await ledger.usage('u1')).month.reservedUsd).toBe(0.6) // the refused one gave its month share back
    expect(await ledger.reserve({ userId: 'u1', ref: 'c', amountUsd: 0.4, source: 'approval' })).toMatchObject({ ok: true })
    expect((await ledger.usage('u1')).day.remainingUsd).toBe(0)
  })
  it('the monthly cap holds across days, a new day opens a new daily window, and customers do not share totals', async () => {
    const { ledger, at } = mk()
    await ledger.reserve({ userId: 'u1', ref: 'd1', amountUsd: 1, source: 'approval' })
    at(T0 + 86_400_000)
    await ledger.reserve({ userId: 'u1', ref: 'd2', amountUsd: 1, source: 'approval' })
    at(T0 + 2 * 86_400_000)
    await ledger.reserve({ userId: 'u1', ref: 'd3', amountUsd: 1, source: 'approval' })
    at(T0 + 3 * 86_400_000)
    expect(await ledger.reserve({ userId: 'u1', ref: 'd4', amountUsd: 0.01, source: 'approval' })).toMatchObject({ ok: false, code: 'monthly_cap' })
    expect(await ledger.reserve({ userId: 'u2', ref: 'x', amountUsd: 1, source: 'approval' })).toMatchObject({ ok: true })
  })
  it('rounds up to whole cents and refuses malformed amounts and references', async () => {
    expect(toCents(0.001)).toBe(0.01)
    expect(toCents(0.1 + 0.2)).toBe(0.3)
    const { ledger } = mk()
    for (const amountUsd of [0, -1, NaN, Infinity, '1' as never]) expect(await ledger.reserve({ userId: 'u', ref: 'r', amountUsd, source: 'approval' })).toMatchObject({ ok: false, code: 'invalid_amount' })
    expect(await ledger.reserve({ userId: 'u', ref: 'bad ref!', amountUsd: 0.1, source: 'approval' })).toMatchObject({ ok: false })
    expect(await ledger.reserve({ userId: '', ref: 'r', amountUsd: 0.1, source: 'approval' })).toMatchObject({ ok: false })
  })
  it('concurrent approvals cannot both pass a cap that has room for one (compare and swap)', async () => {
    const { ledger } = mk({ dailyUsd: 1, monthlyUsd: 10 })
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => ledger.reserve({ userId: 'u1', ref: `p${i}`, amountUsd: 0.4, source: 'approval' })))
    expect(results.filter((r) => r.ok)).toHaveLength(2)
    expect((await ledger.usage('u1')).day.reservedUsd).toBe(0.8)
  })
  it('release gives back once, to the period the reservation was made in, and an unknown reference releases nothing', async () => {
    const { ledger, at } = mk()
    await ledger.reserve({ userId: 'u1', ref: 'r1', amountUsd: 0.5, source: 'approval' })
    at(T0 + 3_600_000)
    expect(await ledger.release('u1', 'r1')).toBe(true)
    expect(await ledger.release('u1', 'r1')).toBe(false)
    expect(await ledger.release('u1', 'nope')).toBe(false)
    expect((await ledger.usage('u1')).day.reservedUsd).toBe(0)
  })
  it('a store failure propagates (nothing is approved) and gives back what it had reserved', async () => {
    const inner = createInMemoryLedgerStore()
    const store: SpendLedgerStore = { ...inner, insertEntry: async () => { throw new Error('db down') } }
    const { ledger } = mk(undefined, store)
    await expect(ledger.reserve({ userId: 'u1', ref: 'r', amountUsd: 0.5, source: 'approval' })).rejects.toThrow('db down')
    expect([...inner.periods.values()].every((p) => p.reservedUsd === 0)).toBe(true)
  })
  it('the database constraint is a second backstop: reserved can never exceed the stored cap', async () => {
    const inner = createInMemoryLedgerStore()
    await inner.createPeriod({ userId: 'u', kind: 'day', key: '2026-12-26', reservedUsd: 0, capUsd: 1 })
    await expect(inner.casPeriod('u', 'day', '2026-12-26', 0, { reservedUsd: 2, capUsd: 1 })).rejects.toThrow(/check constraint/)
  })
  it('needs at least one cap, and reads caps from the environment strictly', () => {
    expect(() => createSpendLedger({ store: createInMemoryLedgerStore(), caps: { dailyUsd: null, monthlyUsd: null } })).toThrow()
    expect(ledgerCapsFromEnv({})).toBeNull()
    expect(ledgerCapsFromEnv({ POSTMILL_SPEND_DAILY_CAP_USD: '5' })).toEqual({ dailyUsd: 5, monthlyUsd: null })
    expect(() => ledgerCapsFromEnv({ POSTMILL_SPEND_DAILY_CAP_USD: 'abc' })).toThrow()
    expect(() => ledgerCapsFromEnv({ POSTMILL_SPEND_DAILY_CAP_USD: '-1' })).toThrow()
    expect(() => ledgerCapsFromEnv({ POSTMILL_SPEND_DAILY_CAP_USD: '9', POSTMILL_SPEND_MONTHLY_CAP_USD: '5' })).toThrow()
  })
})

describe('the ledger inside spend approvals (approve_spend)', () => {
  const PLAN = { mode: 'full', requests: [{ rowKey: 'r0', request: { model: 'wan2.7-image-to-video', prompt: 'p', imageUrls: ['https://cdn.example.com/a.png'], durationSeconds: 5 } }] }
  it('reserves the authorized maximum, refuses past the cap without signing or storing anything, and is off when no cap is configured', async () => {
    const h = makeHost({ POSTMILL_SPEND_DAILY_CAP_USD: '0.5', SUPABASE_URL: 'https://x.example.com', SUPABASE_SERVICE_ROLE_KEY: 'k' }, { ledgerStore: createInMemoryLedgerStore() })
    const a: any = await h.service.handle('user_a', { action: 'approve_spend', plan: PLAN, maxSpendUsd: 0.3 })
    expect(a.body.ok).toBe(true)
    expect(a.body.usage.day.reservedUsd).toBe(0.3)
    const b: any = await h.service.handle('user_a', { action: 'approve_spend', plan: { ...PLAN, requests: [{ ...PLAN.requests[0], request: { ...PLAN.requests[0].request, prompt: 'other' } }] }, maxSpendUsd: 0.3 })
    expect(b.status).toBe(422)
    expect(b.body.error.code).toBe('daily_cap')
    expect(h.rows.rows.size).toBe(1)
    const open = makeHost()
    expect(((await open.service.handle('user_a', { action: 'approve_spend', plan: PLAN, maxSpendUsd: 0.3 })) as any).body.usage).toBeUndefined()
  })
  it('a failed record releases the reservation', async () => {
    const ledgerStore = createInMemoryLedgerStore()
    const h = makeHost({ POSTMILL_SPEND_DAILY_CAP_USD: '5', SUPABASE_URL: 'https://x.example.com', SUPABASE_SERVICE_ROLE_KEY: 'k' }, { ledgerStore })
    h.rows.insert = async () => { throw new Error('db down') }
    await expect(h.service.handle('user_a', { action: 'approve_spend', plan: PLAN, maxSpendUsd: 0.3 })).rejects.toThrow('db down')
    expect([...ledgerStore.periods.values()].every((p) => p.reservedUsd === 0)).toBe(true)
  })
  it('without the agent switch the agent actions answer not_configured', async () => {
    const h = makeHost({ POSTMILL_SPEND_DAILY_CAP_USD: '5', SUPABASE_URL: 'https://x.example.com', SUPABASE_SERVICE_ROLE_KEY: 'k' }, { ledgerStore: createInMemoryLedgerStore() })
    for (const action of ['list_agent_spend', 'approve_agent_spend', 'reject_agent_spend', 'list_agent_jobs', 'claim_agent_job', 'report_agent_job']) {
      expect(((await h.service.handle('user_a', { action, planHash: 'x', jobId: 'x', outcome: 'failed' })) as any).status, action).toBe(503)
    }
  })
})

describe('PostgREST ledger store (a fake server, NOT Supabase)', () => {
  it('addresses the postmill schema, uses a version compare and swap, and maps rows', async () => {
    const calls: Array<{ url: string; method: string; headers: Record<string, string>; body?: string }> = []
    const store = createPostgrestLedgerStore({
      url: 'https://x.example.com', serviceKey: 'svc',
      fetchImpl: async (url, init) => {
        calls.push({ url, ...init })
        if (init.method === 'GET') return { ok: true, status: 200, text: async () => JSON.stringify([{ user_id: 'u', period_kind: 'day', period_key: '2026-12-26', reserved_usd: '0.30', cap_usd: '1', version: 2 }]) }
        if (init.method === 'PATCH') return { ok: true, status: 200, text: async () => JSON.stringify([{}]) }
        return { ok: true, status: 201, text: async () => '' }
      },
    })
    expect(await store.getPeriod('u', 'day', '2026-12-26')).toEqual({ userId: 'u', kind: 'day', key: '2026-12-26', reservedUsd: 0.3, capUsd: 1, version: 2 })
    expect(await store.casPeriod('u', 'day', '2026-12-26', 2, { reservedUsd: 0.5, capUsd: 1 })).toBe(true)
    expect(calls[1].url).toContain('version=eq.2')
    expect(JSON.parse(calls[1].body!)).toMatchObject({ reserved_usd: 0.5, version: 3 })
    expect(calls.every((c) => c.headers['Accept-Profile'] === 'postmill' && c.headers['Content-Profile'] === 'postmill')).toBe(true)
  })
  it('a lost compare and swap, a duplicate and a server error are told apart', async () => {
    const make = (status: number, body: unknown) => createPostgrestLedgerStore({ url: 'https://x.example.com', serviceKey: 'k', fetchImpl: async () => ({ ok: status < 400, status, text: async () => JSON.stringify(body) }) })
    expect(await make(200, []).casPeriod('u', 'day', 'k', 1, { reservedUsd: 1, capUsd: 2 })).toBe(false)
    expect(await make(409, {}).insertEntry({ userId: 'u', ref: 'r', source: 's', amountUsd: 1, createdAt: 'x', releasedAt: null })).toBe(false)
    await expect(make(500, {}).getPeriod('u', 'day', 'k')).rejects.toThrow(/HTTP 500/)
  })
})
