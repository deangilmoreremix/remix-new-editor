import { afterEach, describe, expect, it } from 'vitest'
import { createRunner } from '../../research/runner.js'
import { defaultDraft, campaignLinks, registerTokenSource } from '../../draft.js'
import { personalLink } from '../../../editor/personalize/perContact.js'
import { profileFromQuery } from '../../../editor/publish/publishClient.js'
import { BEAM_CONTRACT, NOW } from './fixtures'

// A second round of review findings, each with the case that failed before the fix.
const contact = (id: string, website: string) => ({ id, firstName: 'A', lastName: id, email: `${id}@x.example`, company: 'Co', website, address: '' })
const body = { providerAttempts: ['scrapling_beam'], result: { ...BEAM_CONTRACT, discovered_assets: [] } }
const tick = (ms = 2) => new Promise((r) => setTimeout(r, ms))
const until = async (fn: () => boolean) => { for (let i = 0; i < 50 && !fn(); i++) await tick() }

type Svc = { follow?: (id: string, o: any) => Promise<unknown> | unknown; enrich?: (site: string) => unknown; cancelGate?: () => Promise<void> | void }
function setup(contacts: any[], svc: Svc = {}, seed: Record<string, any> = {}) {
  let research: Record<string, any> = seed; const store = new Map<string, any>()
  const calls = { follow: [] as string[], cancel: [] as string[], enrich: [] as string[], signals: [] as (AbortSignal | undefined)[] }
  const client: any = {
    start: async () => ({ ok: true, jobId: `srv-${calls.follow.length + 1}` }),
    follow: async (id: string, o: any) => { calls.follow.push(id); calls.signals.push(o?.signal); return (await svc.follow?.(id, o)) ?? { state: 'complete', body } },
    cancel: async (id: string) => { calls.cancel.push(id); await svc.cancelGate?.(); return { ok: true } },
  }
  if (svc.enrich) client.enrich = async (site: string) => { calls.enrich.push(site); return svc.enrich!(site) }
  let n = 0
  const runner = createRunner({ client, getResearch: () => research, setResearch: (r: any) => { research = r }, getContacts: () => contacts, cache: { get: (k: string) => store.get(k) ?? null, set: (k: string, v: any) => { store.set(k, v) } }, now: () => NOW, newJobId: () => `local${++n}`, onChange: () => {} } as never)
  return { runner, calls, store, get research() { return research } }
}
const resumable = (id: string, site: string, depth = 'quick') => ({ contactId: id, jobId: `job${id}`, serviceJobId: `srv-${id}`, status: 'resumable', depth, identity: new URL(site).hostname, website: site })

describe('research values travel in each recipient’s link', () => {
  afterEach(() => registerTokenSource(null))
  it('a recipient’s copy can fill {{product}} because the link carries it', () => {
    registerTokenSource((c: { id: string }) => (c.id === 'c1' ? { product: 'tankless heaters', city: 'Tampa' } : {}))
    const d = defaultDraft() as Record<string, any>; d.contacts = [{ id: 'c1', firstName: 'Ann', lastName: 'B', email: 'a@x.example', company: 'Acme', website: 'https://acme.example' }, { id: 'c2', firstName: 'Bo', lastName: 'C', email: 'b@x.example', company: 'Beta', website: '' }]
    const links = campaignLinks(d as never, 'https://smartvid.app/v/abc', personalLink as never)
    const v1 = profileFromQuery(new URL(links[0].link).search)!.variables as Record<string, string>
    expect(v1.product).toBe('tankless heaters'); expect(v1.city).toBe('Tampa'); expect(v1.firstName).toBe('Ann')
    expect(new URL(links[1].link).search).not.toMatch(/product|city/) // a prospect with nothing approved carries nothing
  })
  it('the contact’s own fields still win over a researched value of the same name', () => {
    registerTokenSource(() => ({ company: 'Researched Co', product: 'pipes' }))
    const d = defaultDraft() as Record<string, any>; d.contacts = [{ id: 'c1', firstName: 'Ann', lastName: 'B', email: 'a@x.example', company: 'Acme', website: '' }]
    const v = profileFromQuery(new URL(campaignLinks(d as never, 'https://smartvid.app/v/abc', personalLink as never)[0].link).search)!.variables as Record<string, string>
    expect(v.company).toBe('Acme'); expect(v.product).toBe('pipes')
  })
})

describe('Stop only removes the job it owns', () => {
  it('a new scan started while a cancel is still in flight keeps its own entry, so a second Stop can still reach it', async () => {
    let hold: () => void = () => {}; let gated = true
    const aborted: string[] = []
    const t = setup([contact('1', 'https://a.example')], {
      follow: (id: string, o: any) => new Promise((res) => { o?.signal?.addEventListener('abort', () => { aborted.push(id); res({ state: 'cancelled' }) }) }),
      cancelGate: () => (gated ? new Promise<void>((res) => { hold = res }) : undefined),
    })
    const runA = t.runner.run({ depth: 'deep' })
    await until(() => t.research['1']?.serviceJobId === 'srv-1')
    const stopA = t.runner.stop(); await runA // A's polling is aborted; its cancel call is still waiting
    expect(t.calls.cancel).toEqual(['srv-1'])
    const runB = t.runner.run({ depth: 'deep' })
    await until(() => t.research['1']?.serviceJobId === 'srv-2' && t.research['1'].status === 'running')
    gated = false; hold(); await stopA // A's cancel returns now: it must not remove B's entry
    await t.runner.stop(); await runB
    expect(aborted).toEqual(['srv-1', 'srv-2']) // before the fix B was never aborted: its entry had been deleted by A's late cleanup
    expect(t.calls.cancel).toEqual(['srv-1', 'srv-2'])
  })
})

describe('a resumed job is stoppable and complete', () => {
  it('Stop during a resume aborts the polling and cancels the SERVICE job', async () => {
    const seed = { 1: resumable('1', 'https://a.example', 'deep') }
    const t = setup([contact('1', 'https://a.example')], { follow: (_id: string, o: any) => new Promise((res) => { o?.signal?.addEventListener('abort', () => res({ state: 'cancelled' })) }) }, seed)
    const r = t.runner.resume(['1'], 'deep')
    await until(() => t.research['1']?.status === 'running' && t.calls.follow.length === 1)
    expect(t.calls.signals[0]).toBeInstanceOf(AbortSignal) // before the fix no signal was passed at all
    await t.runner.stop(); await r
    expect(t.calls.cancel).toEqual(['srv-1']); expect(t.research['1'].status).toBe('cancelled')
  })
  it('a result that arrives after Stop is not cached', async () => {
    const seed = { 1: resumable('1', 'https://a.example', 'deep') }
    let finish: (v: unknown) => void = () => {}
    const t = setup([contact('1', 'https://a.example')], { follow: () => new Promise((res) => { finish = res }) }, seed)
    const r = t.runner.resume(['1'], 'deep')
    await until(() => t.calls.follow.length === 1)
    await t.runner.stop(); finish({ state: 'complete', body }); await r
    expect(t.store.size).toBe(0); expect(t.research['1'].status).toBe('cancelled')
  })
  it('a resumed quick scan gets the same contact enrichment as a direct one', async () => {
    const seed = { 1: resumable('1', 'https://a.example', 'quick') }
    const t = setup([contact('1', 'https://a.example')], { enrich: () => ({ ok: true, contacts: [] }) }, seed)
    await t.runner.resume(['1'], 'quick')
    expect(t.calls.enrich).toEqual(['https://a.example']); expect(t.research['1'].status).toMatch(/complete|partial/)
  })
  it('a result is not cached when Stop arrives while the quick enrichment is still running', async () => {
    const seed = { 1: resumable('1', 'https://a.example', 'quick') }
    let finish: (v: unknown) => void = () => {}
    const t = setup([contact('1', 'https://a.example')], { enrich: () => new Promise((res) => { finish = res }) }, seed)
    const r = t.runner.resume(['1'], 'quick')
    await until(() => t.calls.enrich.length === 1)
    await t.runner.stop(); finish({ ok: true, contacts: [] }); await r
    expect(t.store.size).toBe(0); expect(t.research['1'].status).toBe('cancelled')
  })
  it('a later group stopped for its own prospects while an earlier group is followed is not followed', async () => {
    const seed = { 1: resumable('1', 'https://a.example', 'deep'), 2: resumable('2', 'https://b.example', 'deep') }
    let finish: (v: unknown) => void = () => {}
    const t = setup([contact('1', 'https://a.example'), contact('2', 'https://b.example')], { follow: () => new Promise((res) => { finish = res }) }, seed)
    const r = t.runner.resume(null, 'deep')
    await until(() => t.calls.follow.length === 1)
    await t.runner.stop(['2']) // only prospect 2 is stopped, while group 1 is still being followed
    finish({ state: 'complete', body }); await r
    expect(t.calls.follow).toEqual(['srv-1']) // before the fix group 2 was followed too
    expect(t.research['2'].status).toBe('cancelled'); expect(t.research['1'].status).toMatch(/complete|partial/)
  })
  it('a resumed deep scan is not enriched', async () => {
    const seed = { 1: resumable('1', 'https://a.example', 'deep') }
    const t = setup([contact('1', 'https://a.example')], { enrich: () => ({ ok: true }) }, seed)
    await t.runner.resume(['1'], 'deep')
    expect(t.calls.enrich).toEqual([])
  })
})
