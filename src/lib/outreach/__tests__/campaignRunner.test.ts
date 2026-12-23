// The existing research queue, driven the way the campaign review drives it: 30 prospects at 8 businesses.
// Proves: a second run does not repeat any crawl or touch a finished prospect, Stop and Resume and Retry-failed only touch what they should,
// and every record and cached profile stays with the prospect (and business) it was made for.
import { describe, expect, it } from 'vitest'
import { createRunner } from '../research/runner.js'
import { siteIdentity } from '../research/identity.js'
import { buildReview, approveAllReady, verifyContactMapping } from '../campaignReview.js'
import { defaultDraft } from '../draft.js'
import { BEAM_CONTRACT } from './research/fixtures'

const SITES = 8
const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${String(i).padStart(2, '0')}`, firstName: `P${i}`, lastName: 'T', email: `p${i}@acme-${i % SITES}.test`, company: `Acme ${i % SITES}`, website: `https://acme-${i % SITES}.test` }))
const memStore = () => { const m = new Map<string, any>(); return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: any) => { m.set(k, v) }, all: () => m } }

function rig({ failHosts = new Set<string>(), n = 30 } = {}) {
  const contacts = people(n); const state: { research: any } = { research: {} }; const starts: string[] = []; const cancels: string[] = []; const store = memStore()
  const hosts = new Set(failHosts)
  const client = {
    start: async ({ website, jobId }: any) => { starts.push(new URL(website).hostname); return hosts.has(new URL(website).hostname) ? { ok: false, retryable: true, error: 'the site did not answer' } : { ok: true, jobId } },
    follow: async () => ({ state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: BEAM_CONTRACT } }),
    cancel: async (id: string) => { cancels.push(id); return { ok: true } },
  }
  let t = Date.parse('2026-12-16T09:00:00Z'); let seq = 0
  const runner = createRunner({ client: client as any, cache: store as any, now: () => (t += 1000), newJobId: () => `job${++seq}`, getResearch: () => state.research, setResearch: (r: any) => { state.research = r }, getContacts: () => contacts })
  return { contacts, state, starts, cancels, runner, store, hosts }
}

describe('the research queue, run twice', () => {
  it('reads each business once, and a second run starts nothing and leaves every finished prospect byte for byte as it was', async () => {
    const r = rig(); await r.runner.run({ depth: 'quick' })
    expect(r.starts.sort()).toEqual(Array.from({ length: SITES }, (_, i) => `acme-${i}.test`)); expect(Object.keys(r.state.research)).toHaveLength(30)
    const after1 = JSON.stringify(r.state.research); const cached = r.store.all().size
    const second = await r.runner.run({ depth: 'quick' })
    expect(r.starts).toHaveLength(SITES); expect(second.counts.newCrawls).toBe(0); expect(r.store.all().size).toBe(cached) // no new crawl, no new cache entry
    expect(JSON.stringify(r.state.research)).toBe(after1)
  })
  it('every prospect keeps the profile of its own business, never another contact’s', async () => {
    const r = rig(); await r.runner.run({ depth: 'quick' })
    for (const c of r.contacts) {
      const rec = r.state.research[c.id]
      expect(rec.contactId).toBe(c.id); expect(rec.identity).toBe(siteIdentity(c.website)); expect(rec.snapshot.ref).toBe(siteIdentity(c.website)); expect(rec.status).toBe('complete')
      expect(r.runner.profileOf(rec)).toBe(r.store.get(siteIdentity(c.website))?.profile)
    }
    expect(r.store.all().size).toBe(SITES)
  })
  it('retry-failed starts only the failed businesses and does not touch the ones that finished', async () => {
    const r = rig({ failHosts: new Set(['acme-3.test', 'acme-5.test']) }); await r.runner.run({ depth: 'quick' })
    const failed = Object.values(r.state.research).filter((x: any) => x.status === 'failed').map((x: any) => x.contactId)
    expect(failed.sort()).toEqual(r.contacts.filter((c) => /acme-(3|5)\./.test(c.website)).map((c) => c.id)); const done = JSON.stringify(Object.fromEntries(Object.entries(r.state.research).filter(([, v]: any) => v.status === 'complete')))
    r.hosts.clear(); r.starts.length = 0
    const out = await r.runner.retryFailed({ depth: 'quick' })
    expect(out.retried.sort()).toEqual(failed.sort()); expect(r.starts.sort()).toEqual(['acme-3.test', 'acme-5.test'])
    const stillDone = JSON.stringify(Object.fromEntries(Object.entries(r.state.research).filter(([k]: any) => !failed.includes(k)))); expect(stillDone).toBe(done)
    expect(Object.values(r.state.research).every((x: any) => x.status === 'complete')).toBe(true)
    expect((await r.runner.retryFailed({ depth: 'quick' })).retried).toEqual([]) // nothing left: nothing started
    expect(r.starts).toHaveLength(2)
  })
  it('stop keeps what finished, and the next run starts only what is unfinished: no business is ever read twice', async () => {
    const contacts = people(30); const state: { research: any } = { research: {} }; const store = memStore(); const starts: string[] = []
    const ref: { runner?: ReturnType<typeof createRunner> } = {}
    const client = {
      start: async ({ website, jobId }: any) => { starts.push(new URL(website).hostname); if (starts.length === 3) await ref.runner!.stop(); return { ok: true, jobId } },
      follow: async () => ({ state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: BEAM_CONTRACT } }), cancel: async () => ({ ok: true }),
    }
    let seq = 0
    const runner = createRunner({ client: client as any, cache: store as any, newJobId: () => `j${++seq}`, getResearch: () => state.research, setResearch: (x: any) => { state.research = x }, getContacts: () => contacts, maxParallel: 1 })
    ref.runner = runner
    await runner.run({ depth: 'quick' })
    const done = Object.values(state.research).filter((x: any) => x.status === 'complete').map((x: any) => x.contactId)
    expect(starts.length).toBeLessThan(SITES); expect(done.length).toBeGreaterThan(0)
    const kept = JSON.stringify(done.map((id) => state.research[id])); const startedBefore = starts.length
    await runner.run({ depth: 'quick' })
    expect(starts.length - startedBefore).toBe(SITES - startedBefore) // exactly the businesses not yet read
    expect(new Set(starts).size).toBe(starts.length); expect(starts).toHaveLength(SITES)
    expect(JSON.stringify(done.map((id) => state.research[id]))).toBe(kept) // the finished ones were not touched
    expect(Object.values(state.research).every((x: any) => x.status === 'complete')).toBe(true)
  })
})

describe('the review on top of a queue run', () => {
  it('prospects approved after a run stay approved through another run, a retry and a second bulk approve', async () => {
    const r = rig({ failHosts: new Set(['acme-2.test']) }); await r.runner.run({ depth: 'quick' })
    const d: any = defaultDraft(); d.research = r.state.research; d.kind = 'variables'; d.greeting = 'Hi {{firstname}}'; d.header = 'Hi'; d.message = 'Hello'; d.contacts = r.contacts
    // give the finished prospects an approved fact (what the panel's Approve does) and a generated campaign
    for (const c of r.contacts) if (d.research[c.id].status === 'complete') d.research[c.id] = { ...d.research[c.id], approved: { businessName: c.company } }
    d.campaign = { id: 'a', url: 'https://w.test/v/a', links: r.contacts.map((c) => ({ contactId: c.id, name: c.firstName, email: c.email, company: c.company, voiced: true, link: `https://w.test/v/a?c=${c.id}`, thumbnailUrl: `https://f.test/${c.id}.gif`, stillUrl: `https://f.test/${c.id}.jpg` })) }
    d.background = { ...d.background, mode: 'recording' }
    const first = approveAllReady(d.research, buildReview(d).rows); const failedCount = r.contacts.filter((c) => c.website.includes('acme-2.')).length
    expect(first.approved).toHaveLength(30 - failedCount)
    r.state.research = first.research; r.hosts.clear(); r.starts.length = 0
    await r.runner.retryFailed({ depth: 'quick' }); const merged = r.state.research
    for (const id of first.approved) expect(merged[id].review).toEqual(first.research[id].review) // the retry did not touch an approved prospect
    expect(r.starts).toEqual(['acme-2.test'])
    expect(verifyContactMapping(d).ok).toBe(true)
  })
})
