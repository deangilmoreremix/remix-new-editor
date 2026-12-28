import { describe, it, expect } from 'vitest'
import { CONTENT, resolveContent, scopeProfile } from '../../research/categories.js'
import { CONTENT_CATEGORIES, resolveContentSelection } from '../../../../features/personalization/shared/personalization/discoveryContent'
import { createRunner } from '../../research/runner.js'
import { createResearchClient } from '../../research/client.js'
import { normalizeBeam } from '../../research/profile.js'
import { approve, setOverride, rejectAsset } from '../../research/state.js'
import { itemChoices, selectItem } from '../../research/selectedItem.js'
import { BEAM_VO05, T5, NOW5 } from './vo05.fixtures'

const H = 'https://acme-plumbing.example'
describe('the content kinds mirror the personalization modal\'s list', () => {
  it('same ids, image categories and profile sections as src/shared/personalization/discoveryContent.ts', () => {
    expect(CONTENT.map((c: any) => [c.id, [...c.assets], [...c.profileSections]])).toEqual(CONTENT_CATEGORIES.map((c) => [c.id, [...c.assets], [...c.profileSections]]))
  })
  it('resolves a choice to the same request fields as the modal, and "none ticked" narrows nothing', () => {
    for (const ids of [['products'], ['offers', 'testimonials'], ['logos', 'people'], []]) {
      const a = resolveContent(ids); const b = resolveContentSelection(ids)
      expect({ categories: a.categories, profileSections: a.profileSections, includeAssets: a.includeAssets }).toEqual({ categories: b.categories, profileSections: b.profileSections, includeAssets: b.includeAssets })
    }
  })
})

describe('scopeProfile: look again at chosen kinds only', () => {
  const before = normalizeBeam({ ...BEAM_VO05, discovered_assets: [
    { id: 'a1', source_url: `${H}/p.jpg`, preview_url: `${H}/p.jpg`, category: 'product', source_page: `${H}/products`, extraction_method: 'static' },
    { id: 'a2', source_url: `${H}/s.jpg`, preview_url: `${H}/s.jpg`, category: 'service', source_page: `${H}/services`, extraction_method: 'static' }] }, { website: H })
  const after = normalizeBeam({ ...BEAM_VO05, business_profile: { ...BEAM_VO05.business_profile, products: [{ ...BEAM_VO05.business_profile.products[0], price: '$999.00' }], services: [], offers: [] },
    discovered_assets: [{ id: 'a3', source_url: `${H}/p2.jpg`, preview_url: `${H}/p2.jpg`, category: 'product', source_page: `${H}/products`, extraction_method: 'static' }] }, { website: H })
  it('replaces only the ticked kinds; a kind the new reading did not return is kept, not erased', () => {
    const out = scopeProfile(before, after, ['products', 'offers'])
    expect(out.products).toHaveLength(1); expect(out.products[0].value.price).toBe('$999.00')
    expect(out.offers).toHaveLength(before.offers.length) // the new reading returned none: nothing is erased
    expect(out.services).toEqual(before.services) // not ticked
    expect(out.people).toEqual(before.people)
    expect(out.assets.map((a: any) => a.id)).toEqual(['a2', 'a3']) // product pictures replaced, service picture kept
  })
  it('with nothing ticked, or nothing earlier, the new reading is used as it is', () => {
    expect(scopeProfile(before, after, [])).toBe(after); expect(scopeProfile(null, after, ['products'])).toBe(after)
  })
})

describe('the runner looks again at chosen kinds without losing anything the user decided (stand-in client)', () => {
  const mem = () => { const m = new Map<string, any>(); return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: any) => { m.set(k, v) }, all: m } }
  function setup() {
    const sent: any[] = []; let body: any = BEAM_VO05
    const client = { start: async (req: any) => { sent.push(req); return { ok: true, jobId: req.jobId } }, follow: async () => ({ state: 'complete', body: { providerAttempts: ['scrapling_beam'], result: body } }), cancel: async () => ({ ok: true }) }
    let research: Record<string, any> = {}; const contacts = [{ id: '7', firstName: 'Dana', company: 'Acme', website: H, email: 'd@acme-plumbing.example' }]
    const cache = mem()
    const runner = createRunner({ client: client as any, cache: cache as any, getResearch: () => research, setResearch: (r: any) => { research = r }, getContacts: () => contacts, now: () => NOW5, newJobId: () => `j${sent.length + 1}` })
    return { sent, runner, cache, get research() { return research }, set research(r: any) { research = r }, setBody: (b: any) => { body = b } }
  }
  it('sends the chosen kinds with the request, keeps approvals, the chosen product and rejected pictures, and stores a merged profile', async () => {
    const s = setup()
    await s.runner.run({ selectedIds: ['7'], depth: 'complete_profile' })
    expect(s.sent[0].categories).toBeUndefined(); expect(s.sent[0].profileSections).toBeUndefined()
    const prof = s.runner.profileOf(s.research['7'])
    let r = selectItem(s.research, '7', 'product', itemChoices(prof, 'product')[0], { now: T5 })
    r = approve(r, '7', { city: 'Tampa' }); r = setOverride(r, '7', 'industry', 'Plumbing'); r = rejectAsset(r, '7', `${H}/x.jpg`); s.research = r
    s.setBody({ ...BEAM_VO05, business_profile: { ...BEAM_VO05.business_profile, products: [{ ...BEAM_VO05.business_profile.products[0], price: '$999.00' }] } })
    const out = await s.runner.run({ selectedIds: ['7'], depth: 'complete_profile', content: ['products', 'offers'] })
    expect(out.ran).toBe(true)
    expect(s.sent[1]).toMatchObject({ categories: ['product'], profileSections: ['products', 'offers'], includeAssets: true })
    const rec = s.research['7']
    expect(rec.approved.city).toBe('Tampa'); expect(rec.overrides.industry).toBe('Plumbing'); expect(rec.rejectedAssets).toEqual([`${H}/x.jpg`])
    expect(rec.approved.selected.product.price).toBe('$1,200.00') // the user's choice is not rewritten by a rescan
    const now = s.runner.profileOf(rec)
    expect(now.products[0].value.price).toBe('$999.00'); expect(now.services).toHaveLength(2) // other kinds untouched
    expect(rec.changes.added.some((x: any) => x.kind === 'Product price' && /999/.test(x.text))).toBe(true)
    const entry = s.cache.all.get(rec.snapshot.ref); expect(entry.partial).toBeUndefined(); expect(entry.depth).toBe('complete_profile')
  })
  it('a first look at chosen kinds with nothing earlier is stored as partial and never answers a full request', async () => {
    const s = setup()
    await s.runner.run({ selectedIds: ['7'], depth: 'deep', content: ['offers'] })
    const entry = [...s.cache.all.values()][0]; expect(entry.partial).toBe(true)
    await s.runner.run({ selectedIds: ['7'], depth: 'quick' })
    expect(s.sent).toHaveLength(2) // the full request read the site again
  })
})

describe('the client asks the saved job state, not the worker, and reads a stop as a stop', () => {
  const resp = (status: number, body: object) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => body })
  it('polls the /status route and sends the chosen sections', async () => {
    const urls: string[] = []; let posted: any
    const client = createResearchClient({ fetchImpl: (async (u: string, init: any) => { urls.push(u); if (init?.method === 'POST') { posted = JSON.parse(init.body); return resp(202, { jobId: 'j' }) } return resp(200, { status: 'running', pagesCrawled: 2 }) }) as any })
    await client.start({ website: H, depth: 'deep', categories: ['product'], profileSections: ['products'], includeAssets: true, jobId: 'j' })
    expect(posted).toMatchObject({ categories: ['product'], profileSections: ['products'] }); expect(posted.includeAssets).toBeUndefined()
    await client.status('j'); expect(urls[1]).toBe('/api/personalization/discover-assets/status?jobId=j')
  })
  it('a job closed by Stop (saved as an error with the code CANCELLED) is "cancelled", not "failed"', async () => {
    const client = createResearchClient({ fetchImpl: (async () => resp(200, { status: 'error', errorCode: 'CANCELLED' })) as any })
    expect((await client.status('j')).status).toBe('cancelled'); expect((await client.follow('j')).state).toBe('cancelled')
  })
})
