import { describe, expect, it } from 'vitest'
import { deriveVideoRoles, rolesOfPreview, suggestForRoles, type RoleInput, type SuggestContext } from '../roleSuggestions'
import type { DiscoveredAsset } from '../types'

const asset = (over: Partial<DiscoveredAsset> & { id: string }): DiscoveredAsset => ({
  sourceUrl: `https://acme.example/${over.id}.jpg`, previewUrl: `https://acme.example/${over.id}.jpg`, category: 'product',
  confidence: 0.8, qualityScore: 0.8, relevanceScore: 0.8, recommended: false, rejected: false, assignedSection: null, autoAssigned: false,
  sourcePage: 'https://acme.example/p', ...over,
} as DiscoveredAsset)

const src = { source_url: 'https://acme.example/about' }
const profile: any = {
  name: 'Acme Plumbing', phone: { value: '(813) 555-0100' }, about_source_url: 'https://acme.example/about',
  brand: { slogan: 'Fast, clean, done right' },
  offers: [{ text: '20% off drain cleaning', ...src }, { text: 'Old promo', valid_until: '2020-01-01', ...src }],
  ctas: [{ text: 'Book online', url: 'https://acme.example/book', intent: 'booking', ...src }],
  services: [{ name: 'Drain cleaning', ...src }],
}
const fullVideo: RoleInput = { layers: [{ kind: 'logo' }, { kind: 'headline' }, { kind: 'offer' }, { kind: 'cta' }, { kind: 'productImage' }, { kind: 'serviceImage' }], showEndCard: true, hasSpokesperson: true, hasVoiceover: true }
const assets = [
  asset({ id: 'logo1', category: 'logo', hasTransparency: true }),
  asset({ id: 'prod1', category: 'product', relatedName: 'Faucet' }),
  asset({ id: 'svc1', category: 'service', relatedName: 'Drain cleaning' }),
  asset({ id: 'store1', category: 'storefront' }),
  asset({ id: 'face1', category: 'person' }),
]
const ctx = (over: Partial<SuggestContext> = {}): SuggestContext => ({ assets, profile, client: { businessName: 'Acme Plumbing' }, now: new Date('2026-12-10T00:00:00Z'), ...over })
const row = (rows: ReturnType<typeof suggestForRoles>, id: string) => rows.find((r) => r.role === id)!

describe('deriveVideoRoles', () => {
  it('lists only the roles the video actually has, in a fixed order', () => {
    const ids = deriveVideoRoles({ layers: [{ kind: 'headline' }, { kind: 'cta' }], showEndCard: false }).map((r) => r.id)
    expect(ids).toEqual(['background', 'headline', 'cta', 'brandColors'])
  })
  it('adds the end card roles only when the video ends on one', () => {
    const ids = deriveVideoRoles({ layers: [], showEndCard: true }).map((r) => r.id)
    expect(ids).toEqual(expect.arrayContaining(['logo', 'closingScene', 'phone', 'website']))
    expect(deriveVideoRoles({ layers: [], showEndCard: false }).map((r) => r.id)).not.toContain('closingScene')
  })
  it('ignores hidden layers', () => {
    const ids = deriveVideoRoles({ layers: [{ kind: 'offer', visible: false }, { kind: 'headline', visible: true }], showEndCard: false }).map((r) => r.id)
    expect(ids).toContain('headline')
    expect(ids).not.toContain('offer')
  })
  it('splits product photos from service photos and adds a spokesperson and voiceover only when chosen', () => {
    const ids = deriveVideoRoles(fullVideo).map((r) => r.id)
    expect(ids).toEqual(expect.arrayContaining(['product', 'service', 'spokesperson', 'voiceover']))
    const none = deriveVideoRoles({ layers: [], showEndCard: false }).map((r) => r.id)
    expect(none).not.toContain('spokesperson')
    expect(none).not.toContain('voiceover')
  })
  it('gives every listed role a label and a reason', () => {
    for (const r of deriveVideoRoles(fullVideo)) { expect(r.label).toBeTruthy(); expect(r.why).toBeTruthy() }
  })
})

describe('suggestForRoles: images', () => {
  const rows = suggestForRoles(deriveVideoRoles(fullVideo), ctx())
  it('uses a product photo for the product role and a service photo for the service role, never mixed', () => {
    expect(row(rows, 'product').assetId).toBe('prod1')
    expect(row(rows, 'service').assetId).toBe('svc1')
  })
  it('suggests the logo, a background and a closing image, each with its source page', () => {
    expect(row(rows, 'logo').assetId).toBe('logo1')
    expect(row(rows, 'background').assetId).toBe('store1')
    expect(row(rows, 'logo').sourceUrl).toBe('https://acme.example/p')
    expect(row(rows, 'logo').action).toEqual({ type: 'asset', assetId: 'logo1', section: 'logo' })
  })
  it('says so when no photo suits a role instead of using another kind', () => {
    const r = suggestForRoles(deriveVideoRoles(fullVideo), ctx({ assets: [asset({ id: 'prod1', category: 'product' })] }))
    expect(row(r, 'service').status).toBe('nothing-found')
    expect(row(r, 'service').action).toEqual({ type: 'none' })
    expect(row(r, 'logo').status).toBe('nothing-found')
  })
  it('never offers a photo of a person for any role', () => {
    const r = suggestForRoles(deriveVideoRoles(fullVideo), ctx({ assets: [asset({ id: 'face1', category: 'person' })] }))
    expect(r.every((x) => x.assetId !== 'face1')).toBe(true)
  })
  it('reads "set" when the slot already holds an image', () => {
    const r = suggestForRoles(deriveVideoRoles(fullVideo), ctx({ placed: { logo: true } }))
    expect(row(r, 'logo').status).toBe('set')
    expect(row(r, 'logo').action.type).toBe('asset')
  })
})

describe('suggestForRoles: words', () => {
  const rows = suggestForRoles(deriveVideoRoles(fullVideo), ctx())
  it('uses their own words with the page they came from', () => {
    expect(row(rows, 'headline')).toMatchObject({ status: 'suggested', suggestion: 'Fast, clean, done right', origin: 'extracted', sourceUrl: 'https://acme.example/about' })
    expect(row(rows, 'cta')).toMatchObject({ suggestion: 'Book online', action: { type: 'text', field: 'callToAction', text: 'Book online' } })
  })
  it('skips an expired offer', () => {
    expect(row(rows, 'offer').suggestion).toBe('20% off drain cleaning')
    const onlyOld = suggestForRoles(deriveVideoRoles(fullVideo), ctx({ profile: { ...profile, offers: [{ text: 'Old promo', valid_until: '2020-01-01', ...src }] } }))
    expect(row(onlyOld, 'offer').status).toBe('nothing-found')
  })
  it('does not overwrite what the user typed, and offers it as a replacement', () => {
    const r = suggestForRoles(deriveVideoRoles(fullVideo), ctx({ client: { ctaHeadline: 'My own headline' } }))
    expect(row(r, 'headline')).toMatchObject({ status: 'set', current: 'My own headline', suggestion: 'Fast, clean, done right' })
    expect(row(r, 'headline').action.type).toBe('text')
  })
  it('has nothing to do when the value already matches', () => {
    const r = suggestForRoles(deriveVideoRoles(fullVideo), ctx({ client: { callToAction: 'book online' } }))
    expect(row(r, 'cta')).toMatchObject({ status: 'set', action: { type: 'none' } })
  })
  it('says nothing was found rather than inventing text', () => {
    const r = suggestForRoles(deriveVideoRoles(fullVideo), ctx({ profile: { name: 'Acme' } as any }))
    expect(row(r, 'headline').status).toBe('nothing-found')
    expect(row(r, 'offer').status).toBe('nothing-found')
  })
})

describe('suggestForRoles: details', () => {
  const rows = suggestForRoles(deriveVideoRoles(fullVideo), ctx({ client: { businessName: 'Acme Plumbing', website: 'https://acme.example', location: 'Tampa' }, brandColors: { primary: '#8B272D', accent: '#DFBF87' } }))
  it('suggests the phone number from the website with its page, only when none is set', () => {
    expect(row(rows, 'phone')).toMatchObject({ status: 'suggested', suggestion: '(813) 555-0100', sourceUrl: 'https://acme.example/about', action: { type: 'client', patch: { phone: '(813) 555-0100' } } })
  })
  it('keeps a number the user set, and flags a mismatch instead of replacing it', () => {
    const r = suggestForRoles(deriveVideoRoles(fullVideo), ctx({ client: { phone: '555-9999' } }))
    expect(row(r, 'phone').status).toBe('set')
    expect(row(r, 'phone').note).toMatch(/differs/)
  })
  it('treats the same number written differently as already set', () => {
    const r = suggestForRoles(deriveVideoRoles(fullVideo), ctx({ client: { phone: '813-555-0100' } }))
    expect(row(r, 'phone')).toMatchObject({ status: 'set', action: { type: 'none' } })
    expect(row(r, 'phone').note).toBeUndefined()
  })
  it('shows the website and brand colors as already set, with no action', () => {
    expect(row(rows, 'website')).toMatchObject({ status: 'set', current: 'https://acme.example', action: { type: 'none' } })
    expect(row(rows, 'brandColors')).toMatchObject({ status: 'set', current: '#8B272D · #DFBF87', action: { type: 'none' } })
  })
  it('lists the voiceover variables that have a real value', () => {
    const v = row(rows, 'voiceover')
    expect(v.status).toBe('suggested')
    expect(v.suggestion).toContain('business name: Acme Plumbing')
    expect(v.suggestion).toContain('location: Tampa')
    expect(v.suggestion).not.toMatch(/undefined|: $/)
  })
  it('never fills a spokesperson', () => {
    expect(row(rows, 'spokesperson')).toMatchObject({ status: 'manual', action: { type: 'none' } })
    expect(row(rows, 'spokesperson').suggestion).toBeUndefined()
  })
  it('mentions what the end screen can show', () => {
    expect(row(rows, 'closingScene').note).toMatch(/End screen can show/)
  })
  it('works with no profile at all', () => {
    const r = suggestForRoles(deriveVideoRoles(fullVideo), ctx({ profile: null }))
    expect(row(r, 'phone').status).toBe('nothing-found')
    expect(row(r, 'headline').status).toBe('nothing-found')
    expect(row(r, 'product').assetId).toBe('prod1')
  })
})

import { endScreenPlan } from '../roleSuggestions'

describe('endScreenPlan', () => {
  const base = { assets, profile, client: { businessName: 'Acme Plumbing', website: 'https://acme.example' }, showEndCard: false, logoPlaced: false, now: new Date('2026-12-10T00:00:00Z') }
  it('lists every change, with sources, before anything is applied', () => {
    const plan = endScreenPlan(base)!
    expect(plan.changes.map((c) => c.key)).toEqual(['showEndCard', 'logo', 'phone', 'callToAction'])
    expect(plan.changes.find((c) => c.key === 'phone')).toMatchObject({ to: '(813) 555-0100', sourceUrl: 'https://acme.example/about' })
    expect(plan.changes.find((c) => c.key === 'callToAction')).toMatchObject({ to: 'Book online', sourceUrl: 'https://acme.example/book' })
    expect(plan.turnOn).toBe(true)
    expect(plan.logoAssetId).toBe('logo1')
    expect(plan.patch).toEqual({ phone: '(813) 555-0100', callToAction: 'Book online' })
  })
  it('keeps what the user already set and what is already placed', () => {
    const plan = endScreenPlan({ ...base, showEndCard: true, logoPlaced: true, client: { ...base.client, phone: '555-9999', callToAction: 'Call now' } })!
    expect(plan.changes).toEqual([])
    expect(plan.turnOn).toBe(false)
    expect(plan.logoAssetId).toBeUndefined()
    expect(plan.patch).toEqual({})
    expect(plan.shows).toEqual(['logo', 'Acme Plumbing', 'Call now', '555-9999 · https://acme.example'])
  })
  it('does not invent a phone number or a call to action the website does not have', () => {
    const plan = endScreenPlan({ ...base, profile: { name: 'Acme Plumbing' } as any })!
    expect(plan.changes.map((c) => c.key)).toEqual(['showEndCard', 'logo'])
    expect(plan.patch).toEqual({})
  })
  it('offers nothing when there is no name and no logo to show', () => {
    expect(endScreenPlan({ ...base, assets: [], profile: null, client: {} })).toBeNull()
  })
  it('never claims opening hours, which the end card does not draw', () => {
    const plan = endScreenPlan({ ...base, profile: { ...profile, opening_hours: [{ day: 'monday', open: '09:00', close: '17:00', source_url: 'https://acme.example/h' }] } })!
    expect(JSON.stringify(plan)).not.toMatch(/monday|hours|09:00/i)
  })
})

describe('rolesOfPreview', () => {
  const ids = (r: ReturnType<typeof rolesOfPreview>) => (r ?? []).map((x) => x.id)
  it('is nothing while no video is chosen, so the panel falls back to its standard layout', () => {
    expect(rolesOfPreview(null, null)).toBeUndefined()
    expect(rolesOfPreview(undefined, undefined)).toBeUndefined()
  })
  it('follows the layers of the chosen video: a service photo layer asks for a service photo, and no product layer means no product role', () => {
    const roles = ids(rolesOfPreview({ layers: [{ kind: 'logo' }, { kind: 'serviceImage' }, { kind: 'headline' }], showEndCard: false }, null))
    expect(roles).toContain('service')
    expect(roles).not.toContain('product')
  })
  it('adds the spokesperson role for a recast video and the voiceover role for a voiceover track', () => {
    const plain = ids(rolesOfPreview({ layers: [], showEndCard: false }, { kind: 'template' }))
    expect(plain).not.toContain('spokesperson')
    expect(plain).not.toContain('voiceover')
    const withBoth = ids(rolesOfPreview({ layers: [], showEndCard: false, audioTracks: [{ kind: 'voiceover' }] }, { kind: 'recast' }))
    expect(withBoth).toContain('spokesperson')
    expect(withBoth).toContain('voiceover')
  })
  it('changes when the video changes, so the approval signature changes with it', () => {
    const a = rolesOfPreview({ layers: [{ kind: 'productImage' }], showEndCard: false }, null)
    const b = rolesOfPreview({ layers: [{ kind: 'serviceImage' }], showEndCard: false }, null)
    expect(ids(a)).not.toEqual(ids(b))
  })
})
