import { describe, expect, it } from 'vitest'
import { approvePrep, chooseForSlot, matchesFilter, prepareBusiness, STATUS_LABEL, type BusinessReview } from '../bulkPrep'
import type { SavedAssetRef } from '../savedProfile'
import type { BeamBusinessProfile } from '../beamProfileContent'
import type { VideoRole } from '../roleSuggestions'

const role = (id: VideoRole['id']): VideoRole => ({ id, label: id, why: '' })
const ROLES = [role('logo'), role('product'), role('background'), role('closingScene')]
const ref = (host: string, id: string, category: SavedAssetRef['category'], over: Partial<SavedAssetRef> = {}): SavedAssetRef => ({
  id, category, url: `https://${host}/${id}.jpg`, sourcePage: `https://${host}/`, quality: 0.8, relevance: 0.8, confidence: 0.8, width: 1200, height: 800, ...over,
})
const src = { source_url: 'https://pizza.example/' }
const pizza = { name: 'Bella', products: [{ name: 'Margherita', ...src }, { name: 'Calzone', ...src }], services: [{ name: 'Catering', ...src }], offers: [{ text: '2 for 1', ...src }] } as unknown as BeamBusinessProfile
const pizzaRefs = [
  ref('pizza.example', 'logo1', 'logo', { subtype: 'primary', transparency: 'likely', width: 600, height: 200 }),
  ref('pizza.example', 'fav', 'logo', { subtype: 'favicon', width: 32, height: 32, quality: 0.9, relevance: 0.9 }),
  ref('pizza.example', 'marg', 'product', { relatedName: 'Margherita', relatedKind: 'product' }),
  ref('pizza.example', 'calz', 'product', { relatedName: 'Calzone', relatedKind: 'product' }),
  ref('pizza.example', 'shop', 'storefront', { width: 1600, height: 900 }),
  ref('pizza.example', 'tall', 'storefront', { width: 600, height: 1200 }),
  ref('pizza.example', 'chef', 'person', { subtype: 'owner' }),
]
const prep = (over: Partial<Parameters<typeof prepareBusiness>[0]> = {}) =>
  prepareBusiness({ website: 'https://pizza.example', profile: pizza, refs: pizzaRefs, roles: ROLES, strategy: 'best_product', runStatus: 'done', ...over })
const slot = (p: ReturnType<typeof prep>, key: string) => p.slots.find((s) => s.key === key)!

describe('prepareBusiness: photos for each slot', () => {
  it('picks the real logo over the favicon, even when the favicon scores higher', () => {
    expect(slot(prep(), 'logo').pick?.refId).toBe('logo1')
  })
  it('gives each product scene the photo shown with THAT product', () => {
    const p = prep()
    expect(slot(p, 'product-1').pick?.refId).toBe('marg')
    expect(slot(p, 'product-2').pick?.refId).toBe('calz')
    expect(slot(p, 'product-1').note).toMatch(/Margherita/)
  })
  it('prefers a landscape background and never uses one photo twice', () => {
    const p = prep()
    expect(slot(p, 'background').pick?.refId).toBe('shop')
    const picks = p.slots.map((s) => s.pick?.refId).filter(Boolean)
    expect(new Set(picks).size).toBe(picks.length)
  })
  it('keeps alternatives so a person can swap one', () => {
    expect(slot(prep(), 'background').alternatives.map((a) => a.refId)).toContain('tall')
  })
  it('keeps the source page of every pick', () => {
    for (const s of prep().slots) if (s.pick) expect(s.pick.sourcePage).toMatch(/^https:\/\/pizza\.example/)
  })
})

describe('prepareBusiness: strategy', () => {
  it('general features no product or service', () => {
    const p = prep({ strategy: 'general' })
    expect(p.slots.some((s) => s.key.startsWith('product') || s.key === 'service')).toBe(false)
  })
  it('selected service features the first service and needs its photo', () => {
    const p = prepareBusiness({ website: 'https://pizza.example', profile: pizza, refs: pizzaRefs, roles: [...ROLES, role('service')], strategy: 'selected_service', runStatus: 'done' })
    expect(slot(p, 'service').required).toBe(true)
    expect(slot(p, 'service').pick).toBeNull()
    expect(p.status).toBe('missing_assets')
    expect(p.missing).toContain('Service photo')
  })
})

describe('prepareBusiness: no leakage between businesses', () => {
  it('two businesses with the same photo id each get their own photo, and their ids are never shared', () => {
    const a = prepareBusiness({ website: 'https://a.example', profile: pizza, refs: [ref('a.example', 'logo1', 'logo'), ref('a.example', 'p1', 'product', { relatedName: 'Margherita' })], roles: ROLES, strategy: 'best_product', runStatus: 'done' })
    const b = prepareBusiness({ website: 'https://b.example', profile: pizza, refs: [ref('b.example', 'logo1', 'logo'), ref('b.example', 'p1', 'product', { relatedName: 'Margherita' })], roles: ROLES, strategy: 'best_product', runStatus: 'done' })
    expect(slot(a, 'logo').pick!.url).toBe('https://a.example/logo1.jpg')
    expect(slot(b, 'logo').pick!.url).toBe('https://b.example/logo1.jpg')
    expect(slot(a, 'product-1').pick!.url).not.toBe(slot(b, 'product-1').pick!.url)
    for (const s of a.slots) if (s.pick) expect(s.pick.url).not.toMatch(/b\.example/)
  })
  it('a business with no photos gets none, not another business’s', () => {
    const p = prepareBusiness({ website: 'https://c.example', profile: pizza, refs: [], roles: ROLES, strategy: 'best_product', runStatus: 'done' })
    expect(p.slots.every((s) => s.pick === null)).toBe(true)
    expect(p.status).toBe('missing_assets')
  })
})

describe('prepareBusiness: status', () => {
  it('missing logo is missing assets, with the reason', () => {
    const p = prep({ refs: pizzaRefs.filter((r) => r.category !== 'logo') })
    expect(p.status).toBe('missing_assets')
    expect(p.statusWhy).toMatch(/Logo/)
    expect(STATUS_LABEL[p.status]).toBe('Missing required assets')
  })
  it('a complete plan is ready for review, not approved', () => {
    const p = prep()
    expect(p.status).toBe('ready_for_review')
  })
  it('a low-confidence pick asks for approval', () => {
    const weak = pizzaRefs.map((r) => (r.id === 'marg' ? { ...r, quality: 0.1, relevance: 0.1, relatedName: undefined } : r))
    const p = prep({ refs: weak })
    expect(p.lowConfidence.length).toBeGreaterThan(0)
    expect(p.status).toBe('needs_approval')
    expect(matchesFilter(p, 'low_confidence')).toBe(true)
  })
  it('a video with a presenter always asks, lists candidates and never picks a person', () => {
    const p = prep({ roles: [...ROLES, role('spokesperson')] })
    expect(p.status).toBe('needs_approval')
    expect(p.statusWhy).toMatch(/presenter/i)
    expect(p.presenterCandidates.map((c) => c.refId)).toEqual(['chef'])
    expect(p.slots.some((s) => s.pick?.refId === 'chef')).toBe(false)
  })
  it('follows the run: queued, running, failed, cancelled', () => {
    expect(prep({ runStatus: 'queued' }).status).toBe('awaiting_discovery')
    expect(prep({ runStatus: 'running' }).status).toBe('discovering')
    expect(prep({ runStatus: 'failed' }).status).toBe('failed')
    expect(prep({ runStatus: 'cancelled' }).status).toBe('cancelled')
  })
  it('a read with nothing published is discovery complete, not ready', () => {
    expect(prep({ profile: null }).status).toBe('discovery_complete')
  })
})

describe('review: a person’s choices survive a rerun', () => {
  it('a replaced photo stays chosen even when a rerun no longer finds it', () => {
    const base = prep()
    const alt = slot(base, 'background').alternatives[0]
    const review: BusinessReview = chooseForSlot(null, 'background', alt)
    const again = prep({ review, refs: pizzaRefs.filter((r) => r.id !== alt.refId) })
    expect(slot(again, 'background').pick?.refId).toBe(alt.refId)
    expect(slot(again, 'background').fromReview).toBe(true)
  })
  it('"use none" is respected', () => {
    const review = chooseForSlot(null, 'background', null)
    expect(slot(prep({ review }), 'background').pick).toBeNull()
  })
  it('approval holds for the same plan, is refused with missing assets, and lapses when the plan changes', () => {
    const base = prep()
    const approved = approvePrep(null, base)
    expect(prep({ review: approved }).status).toBe('approved')
    const noLogo = prep({ refs: pizzaRefs.filter((r) => r.category !== 'logo') })
    expect(approvePrep(null, noLogo).approvedSig).toBeUndefined()
    const changed = prep({ review: approved, strategy: 'general' })
    expect(changed.status).toBe('needs_approval')
    expect(changed.statusWhy).toMatch(/changed since you approved/i)
  })
  it('an approval lapses when the source video changes, and when the video gains a presenter role', () => {
    const approved = approvePrep(null, prep({ sourceVideoId: 'v1' }))
    expect(prep({ review: approved, sourceVideoId: 'v1' }).status).toBe('approved')
    const otherVideo = prep({ review: approved, sourceVideoId: 'v2' })
    expect(otherVideo.status).toBe('needs_approval')
    expect(otherVideo.statusWhy).toMatch(/changed since you approved/i)
    const withPresenter = prep({ review: approved, sourceVideoId: 'v1', roles: [...ROLES, role('spokesperson')] })
    expect(withPresenter.status).toBe('needs_approval')
    expect(withPresenter.signature).not.toBe(prep({ sourceVideoId: 'v1' }).signature)
  })
  it('an approval lapses when the profile text or brand values change, even with the same photos', () => {
    const approved = approvePrep(null, prep())
    const edited = (patch: Record<string, unknown>) => ({ ...(pizza as object), ...patch }) as unknown as BeamBusinessProfile
    for (const patch of [
      { offers: [{ text: '3 for 1', ...src }] },
      { phone: { value: '555 0199', ...src } },
      { ctas: [{ text: 'Order now', url: 'https://pizza.example/order', intent: 'purchase', ...src }] },
      { brand: { primary_color: '#ff0000' } },
      { brand: { heading_font: 'Oswald', heading_weight: 700 } },
      { brand: { tone_of_voice: 'playful' } },
    ]) {
      const changed = prep({ review: approved, profile: edited(patch) })
      expect(changed.status, JSON.stringify(patch)).toBe('needs_approval')
      expect(changed.statusWhy).toMatch(/changed since you approved/i)
    }
  })
  it('an approval holds when the profile is unchanged or only reordered noise that the plan does not show changes', () => {
    const approved = approvePrep(null, prep())
    expect(prep({ review: approved, profile: { ...(pizza as object), content_hash: 'other', about_source_url: 'https://pizza.example/about' } as unknown as BeamBusinessProfile }).status).toBe('approved')
  })
  it('the order the roles are listed in does not change the approval', () => {
    const approved = approvePrep(null, prep({ sourceVideoId: 'v1' }))
    expect(prep({ review: approved, sourceVideoId: 'v1', roles: [...ROLES].reverse() }).status).toBe('approved')
  })
  it('changing a photo withdraws an earlier approval', () => {
    const approved = approvePrep(null, prep())
    const next = chooseForSlot(approved, 'background', null)
    expect(next.approvedSig).toBeUndefined()
  })
})

describe('matchesFilter', () => {
  it('lists the businesses that need a look first', () => {
    const ok = prep()
    const bad = prep({ refs: [] })
    expect(matchesFilter(ok, 'attention')).toBe(false)
    expect(matchesFilter(bad, 'attention')).toBe(true)
    expect(matchesFilter(bad, 'missing')).toBe(true)
    expect(matchesFilter(ok, 'ready')).toBe(true)
    expect(matchesFilter(ok, 'all')).toBe(true)
  })
})
