import { describe, expect, it, vi } from 'vitest'
import { canReuse, drainTick, validateBulkCampaign, type DrainDeps, type QueueItem } from '../bulkCampaign'

const NOW = new Date('2026-12-10T12:00:00.000Z')
const iso = (msAgo: number) => new Date(NOW.getTime() - msAgo).toISOString()
const src = { source_url: 'https://acme.example/p' }
const profile = { name: 'Acme', offers: [{ text: '20% off', ...src }] }

const item = (over: Partial<QueueItem> = {}): QueueItem => ({
  id: 'aaaaaaaa-0000-0000-0000-000000000001', clerk_user_id: 'user_1', name: 'Acme', website: 'https://acme.example/',
  host: 'acme.example', category: 'Plumber', location: 'Tampa', phone: null, depth: 'deep', status: 'running',
  job_id: null, attempts: 1, claimed_at: iso(1000), ...over,
})

interface Calls { rpc: Array<[string, Record<string, unknown>]> }
function makeDeps(opts: {
  running?: QueueItem[]; claimed?: QueueItem[]; existing?: unknown[]; savedRows?: unknown[]; upsertFails?: boolean
  beamStatus?: (jobId: string) => unknown; startBeam?: DrainDeps['startBeam']
} = {}): { deps: DrainDeps; calls: Calls; cancel: ReturnType<typeof vi.fn> } {
  const calls: Calls = { rpc: [] }
  const cancel = vi.fn(async () => true)
  const deps: DrainDeps = {
    rpc: async (name, args) => {
      calls.rpc.push([name, args])
      if (name === 'personalization_bulk_running_items') return opts.running ?? []
      if (name === 'personalization_bulk_claim_items') return opts.claimed ?? []
      if (name === 'personalization_business_profiles_upsert' && opts.upsertFails) throw new Error('POST rpc/personalization_business_profiles_upsert failed (HTTP 500)')
      return null
    },
    select: async (path) => (String(path).includes('select=client_id&limit') ? opts.savedRows ?? [] : opts.existing ?? []),
    startBeam: opts.startBeam ?? (async () => ({ jobId: 'job-1' })),
    beamStatus: async (id) => (opts.beamStatus ? opts.beamStatus(id) : { job_id: id, status: 'running', pages_discovered: 0, pages_completed: 0 }) as never,
    cancelBeam: cancel,
    now: () => NOW,
    newId: () => 'abcdef123456',
  }
  return { deps, calls, cancel }
}
const names = (c: Calls) => c.rpc.map((x) => x[0])
const finishArgs = (c: Calls) => c.rpc.find((x) => x[0] === 'personalization_bulk_item_finish')?.[1]

describe('validateBulkCampaign', () => {
  const biz = (n: number, extra = {}) => ({ name: `Biz ${n}`, website: `https://site${n}.example`, ...extra })
  it('accepts a tier and normalises websites', () => {
    const r = validateBulkCampaign({ tier: 30, depth: 'deep', businesses: [biz(1), { name: 'Bare', website: 'bare.example' }] })
    expect(r.ok).toBe(true)
    if (r.ok) { expect(r.value.businesses.map((b) => b.host)).toEqual(['site1.example', 'bare.example']); expect(r.value.businesses[1].website).toBe('https://bare.example/') }
  })
  it('refuses a tier that is not offered or a bad depth', () => {
    expect(validateBulkCampaign({ tier: 60, depth: 'deep', businesses: [biz(1)] }).ok).toBe(false)
    expect(validateBulkCampaign({ tier: 30, depth: 'quick', businesses: [biz(1)] }).ok).toBe(false)
  })
  it('counts duplicates, missing names and unreadable sites as skipped instead of guessing', () => {
    const r = validateBulkCampaign({ tier: 30, depth: 'deep', businesses: [biz(1), biz(1), { name: '', website: 'x.example' }, { name: 'No site', website: '' }, { name: 'File', website: 'ftp://x.example' }, biz(2)] })
    expect(r.ok && r.value.businesses).toHaveLength(2)
    expect(r.ok && r.value.skipped).toBe(4)
  })
  it('refuses more businesses than the tier and an empty usable list', () => {
    expect(validateBulkCampaign({ tier: 30, depth: 'deep', businesses: Array.from({ length: 31 }, (_, i) => biz(i)) }).ok).toBe(false)
    expect(validateBulkCampaign({ tier: 30, depth: 'deep', businesses: Array.from({ length: 200 }, (_, i) => biz(i)) }).ok).toBe(false)
    expect(validateBulkCampaign({ tier: 30, depth: 'deep', businesses: [{ name: 'x', website: '' }] }).ok).toBe(false)
  })
  it('allows the largest tier up to 500', () => {
    const r = validateBulkCampaign({ tier: 500, depth: 'complete_profile', businesses: Array.from({ length: 500 }, (_, i) => biz(i)) })
    expect(r.ok && r.value.businesses.length).toBe(500)
  })
})

describe('canReuse', () => {
  const saved = (depth: string, ageMs: number, assets: unknown = []) => ({ client_id: 'c', client: {}, saved_profile: { schemaVersion: 1, savedAt: iso(ageMs), depth, ...(assets === null ? {} : { assets }) } })
  it('reuses a fresh profile that is deep enough', () => {
    expect(canReuse(saved('deep', 1000), 'deep', NOW)).toBe(true)
    expect(canReuse(saved('complete_profile', 1000), 'deep', NOW)).toBe(true)
  })
  it('does not reuse a stale profile, a shallower one, or nothing', () => {
    expect(canReuse(saved('deep', 8 * 86_400_000), 'deep', NOW)).toBe(false)
    expect(canReuse(saved('deep', 1000), 'complete_profile', NOW)).toBe(false)
    expect(canReuse(null, 'deep', NOW)).toBe(false)
  })
  it('reads a profile once more when it was saved before photo references existed', () => {
    expect(canReuse(saved('deep', 1000, null), 'deep', NOW)).toBe(false)
    expect(canReuse(saved('deep', 1000, []), 'deep', NOW)).toBe(true)
  })
  it('does not reuse the snapshot of a filtered run: a campaign reads everything', () => {
    const filtered = { client_id: 'c', client: {}, saved_profile: { schemaVersion: 1, savedAt: iso(1000), depth: 'complete_profile', assets: [], sections: ['products'], categories: ['product'] } }
    expect(canReuse(filtered, 'deep', NOW)).toBe(false)
    expect(canReuse(filtered, 'complete_profile', NOW)).toBe(false)
    expect(canReuse(filtered, 'complete_profile', NOW, { sections: ['products'], categories: ['product'] })).toBe(true)
    expect(canReuse(saved('complete_profile', 1000), 'complete_profile', NOW)).toBe(true) // an unfiltered one still is
  })
})

describe('drainTick: starting work', () => {
  it('starts claimed items on the worker, up to the shared cap it passes to the claim', async () => {
    const { deps, calls } = makeDeps({ claimed: [item({ id: 'a1111111-0000-0000-0000-000000000001' })] })
    const out = await drainTick(deps, { maxRunning: 3, maxStart: 2 })
    expect(out.started).toBe(1)
    const claim = calls.rpc.find((c) => c[0] === 'personalization_bulk_claim_items')!
    expect(claim[1]).toEqual({ p_limit: 2, p_max_running: 3 })
    expect(calls.rpc.find((c) => c[0] === 'personalization_bulk_item_set_job')![1]).toMatchObject({ p_job_id: 'job-1' })
  })
  it('reuses a fresh saved profile with no crawl', async () => {
    const startBeam = vi.fn()
    const { deps, calls } = makeDeps({
      claimed: [item()], startBeam: startBeam as never,
      existing: [{ client_id: 'c', client: {}, saved_profile: { schemaVersion: 1, savedAt: iso(1000), depth: 'complete_profile', assets: [] } }],
    })
    const out = await drainTick(deps)
    expect(out.reused).toBe(1)
    expect(startBeam).not.toHaveBeenCalled()
    expect(finishArgs(calls)).toMatchObject({ p_status: 'cached' })
  })
  it('retries a failed start once, then marks it failed', async () => {
    const fail = async () => ({ jobId: '', error: 'BEAM_503' })
    const first = makeDeps({ claimed: [item({ attempts: 1 })], startBeam: fail })
    await drainTick(first.deps)
    expect(names(first.calls)).toContain('personalization_bulk_item_requeue')
    const last = makeDeps({ claimed: [item({ attempts: 2 })], startBeam: fail })
    const out = await drainTick(last.deps)
    expect(out.failed).toBe(1)
    expect(finishArgs(last.calls)).toMatchObject({ p_status: 'failed' })
  })
  it('says so when discovery is not set up', async () => {
    const { deps, calls } = makeDeps({ claimed: [item({ attempts: 2 })], startBeam: async () => ({ jobId: '', error: 'BEAM_NOT_CONFIGURED' }) })
    await drainTick(deps)
    expect(finishArgs(calls)).toMatchObject({ p_error: 'Discovery is not set up' })
  })
})

describe('drainTick: running work', () => {
  it('saves a finished profile as the user\'s business and marks the item done', async () => {
    const { deps, calls } = makeDeps({
      running: [item({ job_id: 'job-9' })],
      beamStatus: (id) => ({ job_id: id, status: 'complete', pages_discovered: 5, pages_completed: 5, result: { pages_crawled: 5, business_profile: profile, discovered_assets: [{}, {}, {}] } }),
    })
    const out = await drainTick(deps)
    expect(out.finished).toBe(1)
    const up = calls.rpc.find((c) => c[0] === 'personalization_business_profiles_upsert')![1] as Record<string, any>
    expect(up.p_clerk_user_id).toBe('user_1')
    expect(up.p_host).toBe('acme.example')
    expect(up.p_client.audience).toBe('customer')
    expect(up.p_client.businessName).toBe('Acme')
    expect(up.p_saved_profile.host).toBe('acme.example')
    expect(up.p_client_id).toMatch(/^client-\d+-abcdef$/)
    expect(finishArgs(calls)).toMatchObject({ p_status: 'done', p_pages: 5, p_asset_count: 3 })
  })
  it('ends an item cleanly when the user already keeps the most saved businesses, instead of leaving it running', async () => {
    const full = Array.from({ length: 200 }, (_, i) => ({ client_id: `c${i}` }))
    const { deps, calls } = makeDeps({
      running: [item({ job_id: 'job-9' })], savedRows: full,
      beamStatus: (id) => ({ job_id: id, status: 'complete', pages_discovered: 5, pages_completed: 5, result: { pages_crawled: 5, business_profile: profile, discovered_assets: [{}] } }),
    })
    const out = await drainTick(deps)
    expect(out.failed).toBe(1)
    expect(out.finished).toBe(0)
    expect(names(calls)).not.toContain('personalization_business_profiles_upsert')
    expect(finishArgs(calls)).toMatchObject({ p_status: 'failed' })
    expect(String(finishArgs(calls)?.p_error)).toMatch(/saved businesses are full/i)
  })
  it('a business that is already saved can still be refreshed when the list is full', async () => {
    const full = Array.from({ length: 200 }, (_, i) => ({ client_id: `c${i}` }))
    const { deps, calls } = makeDeps({
      running: [item({ job_id: 'job-9' })], savedRows: full, existing: [{ client_id: 'c7', client: { businessName: 'Acme' }, saved_profile: null }],
      beamStatus: (id) => ({ job_id: id, status: 'complete', pages_discovered: 5, pages_completed: 5, result: { pages_crawled: 5, business_profile: profile, discovered_assets: [] } }),
    })
    expect((await drainTick(deps)).finished).toBe(1)
    expect(names(calls)).toContain('personalization_business_profiles_upsert')
  })
  it('a save that throws after a finished crawl frees the slot: retried once, then failed', async () => {
    const done = (id: string) => ({ job_id: id, status: 'complete', pages_discovered: 5, pages_completed: 5, result: { pages_crawled: 5, business_profile: profile, discovered_assets: [] } })
    const first = makeDeps({ running: [item({ job_id: 'job-9', attempts: 1 })], upsertFails: true, beamStatus: done })
    const o1 = await drainTick(first.deps)
    expect(o1.requeued).toBe(1)
    expect(names(first.calls)).toContain('personalization_bulk_item_requeue')
    const last = makeDeps({ running: [item({ job_id: 'job-9', attempts: 2 })], upsertFails: true, beamStatus: done })
    const o2 = await drainTick(last.deps)
    expect(o2.failed).toBe(1)
    expect(finishArgs(last.calls)).toMatchObject({ p_status: 'failed' })
  })
  it('keeps the photos the website published with the saved business, as small references', async () => {
    const photos = [
      { id: 'a1', category: 'logo', preview_url: 'https://acme.example/logo.svg', source_url: 'https://acme.example/logo.svg', source_page: 'https://acme.example/', quality_score: 0.9, relevance_score: 0.8, subtype: 'primary' },
      { id: 'a2', category: 'irrelevant', preview_url: 'https://acme.example/ad.png', source_url: 'https://acme.example/ad.png' },
      { id: 'a3', category: 'product', preview_url: 'http://acme.example/insecure.png', source_url: 'http://acme.example/insecure.png' },
    ]
    const { deps, calls } = makeDeps({
      running: [item({ job_id: 'job-9' })],
      beamStatus: (id) => ({ job_id: id, status: 'complete', pages_discovered: 5, pages_completed: 5, result: { pages_crawled: 5, business_profile: profile, discovered_assets: photos } }),
    })
    await drainTick(deps)
    const up = calls.rpc.find((c) => c[0] === 'personalization_business_profiles_upsert')![1] as Record<string, any>
    // Only the usable https photo is kept: the ad is irrelevant and the http one is not allowed.
    expect(up.p_saved_profile.assets).toHaveLength(1)
    expect(up.p_saved_profile.assets[0]).toMatchObject({ id: 'a1', category: 'logo', url: 'https://acme.example/logo.svg', sourcePage: 'https://acme.example/' })
  })
  it('updates the user\'s existing saved business for the same website instead of making a second', async () => {
    const { deps, calls } = makeDeps({
      running: [item({ job_id: 'job-9' })],
      existing: [{ client_id: 'client-old', client: { businessName: 'Acme (mine)', offer: 'Mine' }, saved_profile: null }],
      beamStatus: (id) => ({ job_id: id, status: 'complete', pages_discovered: 1, pages_completed: 1, result: { pages_crawled: 1, business_profile: profile, discovered_assets: [] } }),
    })
    await drainTick(deps)
    const up = calls.rpc.find((c) => c[0] === 'personalization_business_profiles_upsert')![1] as Record<string, any>
    expect(up.p_client_id).toBe('client-old')
    expect(up.p_client).toMatchObject({ businessName: 'Acme (mine)', offer: 'Mine' })
  })
  it('fails an item whose website produced nothing, without saving', async () => {
    const { deps, calls } = makeDeps({
      running: [item({ job_id: 'j' })],
      beamStatus: (id) => ({ job_id: id, status: 'complete', pages_discovered: 1, pages_completed: 1, result: { pages_crawled: 1, business_profile: null, discovered_assets: [] } }),
    })
    const out = await drainTick(deps)
    expect(out.failed).toBe(1)
    expect(names(calls)).not.toContain('personalization_business_profiles_upsert')
  })
  it('waits when the worker is still running or cannot be reached', async () => {
    const still = makeDeps({ running: [item({ job_id: 'j' })] })
    expect((await drainTick(still.deps)).stillRunning).toBe(1)
    const down = makeDeps({ running: [item({ job_id: 'j' })], beamStatus: () => ({ error: 'BEAM_UNREACHABLE' }) })
    const out = await drainTick(down.deps)
    expect(out.stillRunning).toBe(1)
    expect(names(down.calls)).not.toContain('personalization_bulk_item_finish')
  })
  it('stops and fails an item that has run too long', async () => {
    const { deps, calls, cancel } = makeDeps({ running: [item({ job_id: 'j', claimed_at: iso(30 * 60_000) })] })
    const out = await drainTick(deps, { runningTimeoutMs: 25 * 60_000 })
    expect(out.failed).toBe(1)
    expect(cancel).toHaveBeenCalledWith('j')
    expect(finishArgs(calls)).toMatchObject({ p_status: 'failed', p_error: 'Took too long' })
  })
  it('still finishes an expired item when the worker never answers the cancel call', async () => {
    vi.useFakeTimers()
    try {
      const { deps, calls } = makeDeps({ running: [item({ job_id: 'j', claimed_at: iso(30 * 60_000) })] })
      deps.cancelBeam = () => new Promise(() => {})
      const pending = drainTick(deps, { runningTimeoutMs: 25 * 60_000 })
      await vi.advanceTimersByTimeAsync(25_000)
      const out = await pending
      expect(out.failed).toBe(1)
      expect(finishArgs(calls)).toMatchObject({ p_status: 'failed', p_error: 'Took too long' })
    } finally { vi.useRealTimers() }
  })
  it('still finishes an expired item whose status call failed and whose cancel call never answers', async () => {
    vi.useFakeTimers()
    try {
      const { deps, calls } = makeDeps({ running: [item({ job_id: 'j', claimed_at: iso(30 * 60_000) })], beamStatus: () => ({ error: 'BEAM_UNREACHABLE' }) })
      deps.cancelBeam = () => new Promise(() => {})
      const pending = drainTick(deps, { runningTimeoutMs: 25 * 60_000 })
      await vi.advanceTimersByTimeAsync(45_000)
      const out = await pending
      expect(out.failed).toBe(1)
      expect(finishArgs(calls)).toMatchObject({ p_status: 'failed', p_error: 'Took too long' })
    } finally { vi.useRealTimers() }
  })
  it('still finishes an expired item when the cancel call throws', async () => {
    const { deps, calls } = makeDeps({ running: [item({ job_id: 'j', claimed_at: iso(30 * 60_000) })] })
    deps.cancelBeam = async () => { throw new Error('connection reset') }
    const out = await drainTick(deps, { runningTimeoutMs: 25 * 60_000 })
    expect(out.failed).toBe(1)
    expect(finishArgs(calls)).toMatchObject({ p_status: 'failed', p_error: 'Took too long' })
  })
  it('does not stall the pass when the worker never answers a status call', async () => {
    vi.useFakeTimers()
    try {
      const { deps, calls } = makeDeps({ running: [item({ job_id: 'job-1' })], beamStatus: () => new Promise(() => {}) })
      const pending = drainTick(deps)
      await vi.advanceTimersByTimeAsync(25_000)
      const out = await pending
      expect(out.stillRunning).toBe(1)
      expect(names(calls)).not.toContain('personalization_bulk_item_finish')
    } finally { vi.useRealTimers() }
  })
  it('retries a worker error once, then fails it', async () => {
    const err = () => ({ job_id: 'j', status: 'error', error: 'boom', pages_discovered: 0, pages_completed: 0 })
    const once = makeDeps({ running: [item({ job_id: 'j', attempts: 1 })], beamStatus: err })
    expect((await drainTick(once.deps)).requeued).toBe(1)
    const twice = makeDeps({ running: [item({ job_id: 'j', attempts: 2 })], beamStatus: err })
    expect((await drainTick(twice.deps)).failed).toBe(1)
  })
  it('resumes a job the worker reports as interrupted, with the same job id', async () => {
    const startBeam = vi.fn(async () => ({ jobId: 'j' }))
    const { deps } = makeDeps({ running: [item({ job_id: 'j' })], startBeam, beamStatus: (id) => ({ job_id: id, status: 'interrupted', pages_discovered: 2, pages_completed: 2 }) })
    const out = await drainTick(deps)
    expect(startBeam).toHaveBeenCalledWith(expect.objectContaining({ job_id: 'j' }), expect.any(String))
    expect(out.stillRunning).toBe(1)
  })
  it('gives an item that was claimed but never started a short grace, then retries it', async () => {
    const fresh = makeDeps({ running: [item({ job_id: null, claimed_at: iso(30_000) })] })
    expect((await drainTick(fresh.deps)).stillRunning).toBe(1)
    const stale = makeDeps({ running: [item({ job_id: null, claimed_at: iso(10 * 60_000), attempts: 1 })] })
    expect((await drainTick(stale.deps)).requeued).toBe(1)
  })
  it('one broken item does not stop the others', async () => {
    const a = item({ id: 'a1111111-0000-0000-0000-000000000001', job_id: 'ja' })
    const b = item({ id: 'b2222222-0000-0000-0000-000000000002', job_id: 'jb', host: 'b.example', website: 'https://b.example/' })
    const { deps } = makeDeps({
      running: [a, b],
      beamStatus: (id) => { if (id === 'ja') throw new Error('network blip'); return { job_id: id, status: 'complete', pages_discovered: 1, pages_completed: 1, result: { pages_crawled: 1, business_profile: profile, discovered_assets: [] } } },
    })
    const out = await drainTick(deps)
    expect(out.finished).toBe(1)
    expect(out.errors).toHaveLength(1)
  })
})
