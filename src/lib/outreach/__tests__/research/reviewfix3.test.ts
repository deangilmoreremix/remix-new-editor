import { describe, it, expect } from 'vitest'
import { createRunner } from '../../research/runner.js'
import { createResearchClient } from '../../research/client.js'
import { BEAM_VO05, NOW5 } from './vo05.fixtures'

const H = 'https://acme-plumbing.example'
const mem = () => { const m = new Map<string, any>(); return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: any) => { m.set(k, v) }, all: m } }
function setup() {
  const sent: any[] = []; let body: any = BEAM_VO05; let followState: any = null
  const client = { start: async (req: any) => { sent.push(req); return { ok: true, jobId: req.jobId } },
    follow: async () => followState || ({ state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: body } }), cancel: async () => ({ ok: true }) }
  let research: Record<string, any> = {}; const contacts = [{ id: '7', firstName: 'Dana', company: 'Acme', website: H, email: 'd@acme-plumbing.example' }]
  const cache = mem()
  const runner = createRunner({ client: client as any, cache: cache as any, getResearch: () => research, setResearch: (r: any) => { research = r }, getContacts: () => contacts, now: () => NOW5, newJobId: () => `j${sent.length + 1}` })
  return { sent, runner, cache, get research() { return research }, setBody: (b: any) => { body = b }, setFollow: (f: any) => { followState = f } }
}

describe('explicit refresh bypasses the service result cache', () => {
  it('the client sends cacheReuse:false only when asked, and nothing otherwise', async () => {
    const posts: any[] = []
    const client = createResearchClient({ fetchImpl: (async (_u: string, init: any) => { posts.push(JSON.parse(init.body)); return { ok: true, status: 202, headers: { get: () => null }, json: async () => ({ jobId: 'j' }) } }) as any })
    await client.start({ website: H, depth: 'deep', jobId: 'j' }); await client.start({ website: H, depth: 'deep', cacheReuse: false, jobId: 'j' })
    expect(posts[0].cacheReuse).toBeUndefined(); expect(posts[1].cacheReuse).toBe(false)
  })
  it('a refresh, and a repeated Look again with the same kinds, send cacheReuse:false; a plain run does not', async () => {
    const s = setup()
    await s.runner.run({ selectedIds: ['7'], depth: 'deep' }); expect(s.sent[0].cacheReuse).toBeUndefined()
    await s.runner.run({ selectedIds: ['7'], depth: 'deep', refresh: true }); expect(s.sent[1].cacheReuse).toBe(false)
    await s.runner.run({ selectedIds: ['7'], depth: 'deep', content: ['products'] }); await s.runner.run({ selectedIds: ['7'], depth: 'deep', content: ['products'] })
    expect(s.sent[2].cacheReuse).toBe(false); expect(s.sent[3].cacheReuse).toBe(false)
  })
})

describe('depth is labelled by what was scanned', () => {
  it('Quick scan, then a products-only Complete scan, then a full Complete request: three discovery requests, never a full-profile claim', async () => {
    const s = setup()
    await s.runner.run({ selectedIds: ['7'], depth: 'quick' })
    await s.runner.run({ selectedIds: ['7'], depth: 'complete_profile', content: ['products'] })
    const entry = s.cache.all.get([...s.cache.all.keys()][0])
    expect(entry.depth).toBe('quick'); expect(entry.scans).toEqual([{ kinds: ['products'], depth: 'complete_profile', at: expect.any(String) }])
    await s.runner.run({ selectedIds: ['7'], depth: 'complete_profile' })
    expect(s.sent).toHaveLength(3)
    expect([...s.cache.all.values()][0].depth).toBe('complete_profile')
  })
})

describe('a scoped scan survives a reload or lost connection', () => {
  it('stores the chosen kinds and refresh intent on the record', async () => {
    const s = setup(); s.setFollow({ state: 'resumable', error: 'lost contact' })
    await s.runner.run({ selectedIds: ['7'], depth: 'deep', content: ['products'] })
    expect(s.research['7']).toMatchObject({ status: 'resumable', scope: ['products'], refresh: true })
  })
  it('resume merges only the chosen kinds into the earlier profile and keeps it non-partial; nothing is erased', async () => {
    const s = setup()
    await s.runner.run({ selectedIds: ['7'], depth: 'complete_profile' })
    const key = [...s.cache.all.keys()][0]; const before = s.cache.all.get(key).profile
    s.setBody({ ...BEAM_VO05, business_profile: { products: [{ ...BEAM_VO05.business_profile.products[0], price: '$999.00' }] }, discovered_assets: [] })
    s.setFollow({ state: 'resumable', error: 'lost contact' })
    await s.runner.run({ selectedIds: ['7'], depth: 'complete_profile', content: ['products'] })
    s.setFollow(null)
    await s.runner.resume(['7'], 'complete_profile')
    const entry = s.cache.all.get(key)
    expect(entry.partial).toBeUndefined(); expect(entry.depth).toBe('complete_profile')
    expect(entry.profile.products[0].value.price).toBe('$999.00')
    expect(entry.profile.businessName).toEqual(before.businessName); expect(entry.profile.services).toEqual(before.services)
    expect(s.research['7'].status).toBe('complete')
  })
  it('resume of a first-ever scoped scan stays partial and does not answer a full request', async () => {
    const s = setup(); s.setFollow({ state: 'resumable', error: 'x' })
    await s.runner.run({ selectedIds: ['7'], depth: 'deep', content: ['offers'] }); s.setFollow(null); await s.runner.resume(['7'], 'deep')
    expect([...s.cache.all.values()][0].partial).toBe(true)
    await s.runner.run({ selectedIds: ['7'], depth: 'quick' }); expect(s.sent).toHaveLength(2)
  })
})
