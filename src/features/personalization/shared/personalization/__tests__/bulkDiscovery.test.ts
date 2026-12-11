import { describe, expect, it, vi } from 'vitest'
import { BULK_MAX_BATCH, RateLimitedError, bulkSummary, planBulk, retryFailed, runBulk, type BulkApi, type BulkTarget } from '../bulkDiscovery'
import { snapshotProfile } from '../savedProfile'

const t = (n: number, website = `https://biz${n}.example`): BulkTarget => ({ id: `b${n}`, name: `Biz ${n}`, website })
const prof: any = { name: 'X', products: [{ name: 'P', source_url: 'https://biz1.example/p' }] }
const noSleep = async () => {}

function fakeApi(over: Partial<BulkApi> = {}): BulkApi & { starts: string[]; cancels: string[] } {
  const starts: string[] = []; const cancels: string[] = []
  return {
    starts, cancels,
    start: async (url) => { starts.push(url); return { jobId: `job-${starts.length}` } },
    poll: async () => ({ status: 'complete', pages: 5, profile: prof, assetCount: 3 }),
    cancel: async (id) => { cancels.push(id) },
    ...over,
  }
}

describe('planBulk', () => {
  it('drops duplicates and sites with no address before any worker is used', () => {
    const { items } = planBulk([t(1), t(2, 'https://www.biz1.example/about'), { id: 'x', name: 'No site', website: '' }, t(3)])
    expect(items.map((i) => i.status)).toEqual(['queued', 'skipped', 'skipped', 'queued'])
    expect(items[1].error).toMatch(/Same website/)
  })
  it('caps the batch and says how many were left out', () => {
    const many = Array.from({ length: BULK_MAX_BATCH + 5 }, (_, i) => t(i))
    const { items, overLimit } = planBulk(many)
    expect(items.filter((i) => i.status === 'queued')).toHaveLength(BULK_MAX_BATCH)
    expect(overLimit).toBe(5)
  })
  it('reuses a fresh saved profile and refreshes a stale one or on request', () => {
    const now = new Date('2026-12-09T00:00:00Z')
    const fresh = snapshotProfile(prof, 'deep', 'biz1.example', new Date('2026-12-08T00:00:00Z'), [])!
    const stale = snapshotProfile(prof, 'deep', 'biz1.example', new Date('2026-11-01T00:00:00Z'), [])!
    expect(planBulk([t(1)], [{ website: 'biz1.example', savedProfile: fresh }], { now }).items[0].status).toBe('cached')
    expect(planBulk([t(1)], [{ website: 'biz1.example', savedProfile: stale }], { now }).items[0].status).toBe('queued')
    expect(planBulk([t(1)], [{ website: 'biz1.example', savedProfile: fresh }], { now, refresh: true }).items[0].status).toBe('queued')
    expect(planBulk([t(2)], [{ website: 'biz1.example', savedProfile: fresh }], { now }).items[0].status).toBe('queued')
  })
  it('reuses a saved profile only when it is at least as deep as the requested depth', () => {
    const now = new Date('2026-12-09T00:00:00Z')
    const at = new Date('2026-12-08T00:00:00Z')
    const photo = { id: 'a', category: 'logo', url: 'https://biz1.example/l.svg', sourcePage: 'https://biz1.example/' } as never
    const deep = snapshotProfile(prof, 'deep', 'biz1.example', at, [photo])!
    const complete = snapshotProfile(prof, 'complete_profile', 'biz1.example', at, [photo])!
    const status = (saved: typeof deep, depth?: 'deep' | 'complete_profile') =>
      planBulk([t(1)], [{ website: 'biz1.example', savedProfile: saved }], { now, depth }).items[0].status
    expect(status(deep)).toBe('cached')
    expect(status(deep, 'deep')).toBe('cached')
    expect(status(deep, 'complete_profile')).toBe('queued')
    expect(status(complete, 'deep')).toBe('cached')
    expect(status(complete, 'complete_profile')).toBe('cached')
  })
  it('does not reuse the snapshot of a filtered run for a request that asks for everything', () => {
    // The reproduction: Complete discovery with only product images, saved, then a full-profile campaign.
    const now = new Date('2026-12-09T00:00:00Z')
    const at = new Date('2026-12-08T00:00:00Z')
    const photo = { id: 'a', category: 'product', url: 'https://biz1.example/p.jpg', sourcePage: 'https://biz1.example/' } as never
    const photosOnly = snapshotProfile(prof, 'complete_profile', 'biz1.example', at, [photo], { sections: ['products'], categories: ['product'] })!
    const full = snapshotProfile(prof, 'complete_profile', 'biz1.example', at, [photo])!
    const status = (saved: typeof full, scope?: { sections?: string[]; categories?: string[] }) =>
      planBulk([t(1)], [{ website: 'biz1.example', savedProfile: saved }], { now, depth: 'complete_profile', scope }).items[0].status
    expect(status(photosOnly)).toBe('queued') // read again: contact, services and branding were never read
    expect(status(photosOnly, { sections: ['products'], categories: ['product'] })).toBe('cached') // the same filtered request is met
    expect(status(full)).toBe('cached')
    expect(status(full, { sections: ['products'] })).toBe('cached')
  })
  it('reads a business once more when its saved profile has no photo references yet, then reuses it', () => {
    const now = new Date('2026-12-09T00:00:00Z')
    const before = snapshotProfile(prof, 'deep', 'biz1.example', new Date('2026-12-08T00:00:00Z'))!
    expect(planBulk([t(1)], [{ website: 'biz1.example', savedProfile: before }], { now }).items[0].status).toBe('queued')
    const photo = { id: 'a', category: 'logo', url: 'https://biz1.example/l.svg', sourcePage: 'https://biz1.example/' } as never
    const after = snapshotProfile(prof, 'deep', 'biz1.example', new Date('2026-12-08T00:00:00Z'), [photo])!
    const item = planBulk([t(1)], [{ website: 'biz1.example', savedProfile: after }], { now }).items[0]
    expect(item.status).toBe('cached')
    expect(item.assets).toHaveLength(1)
  })
})

describe('runBulk', () => {
  it('waits as asked and retries the same business when the route is rate limited', async () => {
    const waits: number[] = []
    let tries = 0
    const api = fakeApi({ start: async (url) => { tries += 1; if (tries <= 2) throw new RateLimitedError(20_000); return { jobId: `job-${url}` } } })
    const items = planBulk([t(1)]).items
    const out = await runBulk({ items, depth: 'deep', api, sleep: async (ms) => { waits.push(ms) }, pollMs: 0 })
    expect(out[0].status).toBe('done')
    expect(tries).toBe(3)
    expect(waits.filter((w) => w === 20_000)).toHaveLength(2)
  })
  it('fails a business only after the retries are used up, and never retries other errors', async () => {
    let tries = 0
    const limited = fakeApi({ start: async () => { tries += 1; throw new RateLimitedError(1000) } })
    const a = await runBulk({ items: planBulk([t(1)]).items, depth: 'deep', api: limited, sleep: async () => {}, pollMs: 0 })
    expect(a[0].status).toBe('failed')
    expect(tries).toBe(6)
    let other = 0
    const broken = fakeApi({ start: async () => { other += 1; throw new Error('boom') } })
    const b = await runBulk({ items: planBulk([t(2)]).items, depth: 'deep', api: broken, sleep: async () => {}, pollMs: 0 })
    expect(b[0].status).toBe('failed')
    expect(other).toBe(1)
  })
  it('caps the wait at about a minute even if the route asks for longer', async () => {
    const waits: number[] = []
    let tries = 0
    const api = fakeApi({ start: async () => { tries += 1; if (tries === 1) throw new RateLimitedError(600_000); return { jobId: 'j' } } })
    await runBulk({ items: planBulk([t(1)]).items, depth: 'deep', api, sleep: async (ms) => { waits.push(ms) }, pollMs: 0 })
    expect(Math.max(...waits)).toBeLessThanOrEqual(65_000)
  })
  it('never runs more jobs at once than the concurrency limit', async () => {
    let live = 0; let peak = 0
    const api = fakeApi({
      start: async () => { live += 1; peak = Math.max(peak, live); await Promise.resolve(); return { jobId: 'j' } },
      poll: async () => { live -= 1; return { status: 'complete', profile: prof } },
    })
    const items = planBulk(Array.from({ length: 8 }, (_, i) => t(i))).items
    const out = await runBulk({ items, depth: 'deep', api, concurrency: 2, sleep: noSleep })
    expect(out.every((i) => i.status === 'done')).toBe(true)
    expect(peak).toBeLessThanOrEqual(2)
  })
  it('saves each finished business and isolates one failure from the rest', async () => {
    const saved: string[] = []
    let n = 0
    const api = fakeApi({ poll: async () => (++n === 2 ? { status: 'error', error: 'blocked' } : { status: 'complete', profile: prof }) })
    const out = await runBulk({ items: planBulk([t(1), t(2), t(3)]).items, depth: 'deep', api, concurrency: 1, sleep: noSleep, onFinish: (i) => { saved.push(i.target.id) } })
    expect(out.map((i) => i.status)).toEqual(['done', 'failed', 'done'])
    expect(out[1].error).toBe('blocked')
    expect(saved).toEqual(['b1', 'b3'])
    expect(bulkSummary(out)).toMatchObject({ done: 2, failed: 1 })
  })
  it('a failing save fails only that business', async () => {
    const out = await runBulk({ items: planBulk([t(1), t(2)]).items, depth: 'deep', api: fakeApi(), concurrency: 1, sleep: noSleep, onFinish: (i) => { if (i.target.id === 'b1') throw new Error('storage full') } })
    expect(out.map((i) => i.status)).toEqual(['failed', 'done'])
  })
  it('cancel stops the running worker jobs and never starts the rest', async () => {
    const signal = { cancelled: false }
    const api = fakeApi({ poll: async () => { signal.cancelled = true; return { status: 'running' } } })
    const out = await runBulk({ items: planBulk([t(1), t(2), t(3)]).items, depth: 'deep', api, concurrency: 1, signal, sleep: noSleep })
    expect(out.map((i) => i.status)).toEqual(['cancelled', 'cancelled', 'cancelled'])
    expect(api.starts).toHaveLength(1)
    expect(api.cancels).toEqual(['job-1'])
  })
  it('times out a job that never finishes', async () => {
    const api = fakeApi({ poll: async () => ({ status: 'running' }) })
    const out = await runBulk({ items: planBulk([t(1)]).items, depth: 'deep', api, sleep: noSleep, maxPolls: 3 })
    expect(out[0]).toMatchObject({ status: 'failed', error: 'Took too long' })
  })
  it('skips cached and skipped items without touching the worker', async () => {
    const api = fakeApi()
    const items = planBulk([t(1), { id: 'x', name: 'n', website: '' }]).items
    items[0].status = 'cached'
    await runBulk({ items, depth: 'deep', api, sleep: noSleep })
    expect(api.starts).toHaveLength(0)
  })
  it('retryFailed re-runs only failed/cancelled businesses', async () => {
    const calls = vi.fn()
    let n = 0
    const api = fakeApi({ start: async (u) => { calls(u); return { jobId: 'j' } }, poll: async () => (++n === 1 ? { status: 'error', error: 'x' } : { status: 'complete', profile: prof }) })
    const first = await runBulk({ items: planBulk([t(1), t(2)]).items, depth: 'deep', api, concurrency: 1, sleep: noSleep })
    expect(first.map((i) => i.status)).toEqual(['failed', 'done'])
    calls.mockClear()
    const second = await runBulk({ items: retryFailed(first), depth: 'deep', api, concurrency: 1, sleep: noSleep })
    expect(calls).toHaveBeenCalledTimes(1)
    expect(second.map((i) => i.status)).toEqual(['done', 'done'])
  })
})

describe('bulkReadiness', () => {
  it('counts only what each business published and names what is missing', async () => {
    const { bulkReadiness } = await import('../bulkDiscovery')
    const a = bulkReadiness({ name: 'A', brand: { logo_variants: ['https://a/l.png'] }, products: [{ name: 'x', source_url: 'https://a' }] })
    expect(a).toMatchObject({ found: 3, of: 7 })
    expect(a.missing).toContain('a published offer')
    expect(bulkReadiness(null).found).toBe(0)
  })
})
