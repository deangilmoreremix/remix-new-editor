import { describe, expect, it } from 'vitest'
import { buildPlan, catalogChoices, planReadiness, rankLogos, spokespersonCandidates, type PlanContext } from '../personalizationPlan'
import { deriveVideoRoles } from '../roleSuggestions'
import type { BeamBusinessProfile } from '../beamProfileContent'
import type { DiscoveredAsset } from '../types'

const S = 'https://tea.example/shop'
const asset = (o: Partial<DiscoveredAsset> & { id: string }): DiscoveredAsset => ({
  sourceUrl: `https://tea.example/${o.id}.jpg`, previewUrl: `https://tea.example/${o.id}.jpg`, sourceType: 'WEBSITE', category: 'product',
  selected: false, recommended: false, rejected: false, assignedSection: null, autoAssigned: false, sourcePage: S, ...o,
} as DiscoveredAsset)

const profile: BeamBusinessProfile = {
  name: 'Riverside Tea', about_source_url: 'https://tea.example/about',
  products: [
    { name: 'Green tea', price: 'USD 12.00', amount: '12.00', currency: 'USD', description: 'Loose leaf green tea', image_url: 'https://tea.example/g1.jpg', source_url: S },
    { name: 'Black tea', image_url: 'https://tea.example/b1.jpg', source_url: S },
    { name: 'White tea', source_url: S },
  ],
  services: [{ name: 'Tea tasting', source_url: 'https://tea.example/tasting' }],
  offers: [{ text: '10% off first order', valid_until: '2999-01-01', source_url: S }, { text: 'Old deal', valid_until: '2020-01-01', source_url: S }],
  ctas: [{ text: 'Order online', url: 'https://tea.example/order', intent: 'purchase', source_url: S }],
  phone: { value: '555 0100' },
  brand: { slogan: 'Leaves with a story', typography: 'Playfair Display' },
}

const assets: DiscoveredAsset[] = [
  asset({ id: 'logo-main', category: 'logo', subtype: 'primary', transparencyHint: 'likely', sourceUrl: 'https://tea.example/logo.svg', previewUrl: 'https://tea.example/logo.svg' }),
  asset({ id: 'logo-icon', category: 'logo', subtype: 'icon' }),
  asset({ id: 'logo-fav', category: 'logo', subtype: 'favicon' }),
  asset({ id: 'g1', relatedName: 'Green tea', subtype: 'main', width: 800, height: 600, orientation: 'landscape' }),
  asset({ id: 'g2', relatedName: 'Green tea', subtype: 'detail' }),
  asset({ id: 'b1', relatedName: 'Black tea', subtype: 'main' }),
  asset({ id: 'stray', relatedName: 'Mugs' }),
  asset({ id: 'shop', category: 'storefront' }),
  asset({ id: 'room', category: 'office' }),
]

const roles = deriveVideoRoles({ layers: [{ kind: 'logo' }, { kind: 'productImage' }, { kind: 'headline' }, { kind: 'offer' }, { kind: 'cta' }, { kind: 'serviceImage' }], showEndCard: true, hasVoiceover: true })

const ctx = (o: Partial<PlanContext> = {}): PlanContext => ({
  assets, profile, client: {}, roles, slots: { product: 2, service: 1 }, placed: {}, showEndCard: false,
  discoveredColors: { primary: '#8b272d', accent: '#dfbf87' }, selection: { products: ['Green tea', 'Black tea'], services: [] }, now: new Date('2026-12-10'), ...o,
})
const byId = (items: ReturnType<typeof buildPlan>, id: string) => items.find((i) => i.id === id)

describe('buildPlan: products into scenes', () => {
  it('gives each selected product its own photo, in order, and never an unrelated one', () => {
    const plan = buildPlan(ctx())
    expect(byId(plan, 'products.scene1')).toMatchObject({ assetId: 'g1', scene: 1, status: 'ready', selectedByDefault: true, action: { type: 'asset', assetId: 'g1', section: 'products' } })
    expect(byId(plan, 'products.scene2')).toMatchObject({ assetId: 'b1', scene: 2 })
    expect(plan.some((i) => i.assetId === 'stray')).toBe(false)
  })
  it('offers the product’s other photos as alternatives', () => {
    expect(byId(buildPlan(ctx()), 'products.scene1')!.alternatives.map((a) => a.assetId)).toEqual(['g2'])
  })
  it('says so when a product has no photo of its own, rather than using another', () => {
    const plan = buildPlan(ctx({ selection: { products: ['White tea'], services: [] } }))
    expect(byId(plan, 'products.scene1')).toMatchObject({ status: 'nothing-found', action: { type: 'none' }, selectedByDefault: false })
  })
  it('reports products beyond the video’s slots instead of silently dropping them', () => {
    const plan = buildPlan(ctx({ slots: { product: 1, service: 1 } }))
    expect(byId(plan, 'products.scene2')).toBeUndefined()
    expect(byId(plan, 'products.limit')!.reason).toMatch(/1 product photo slot/)
  })
  it('places no product photos when the video has no product slot, and says why', () => {
    const plan = buildPlan(ctx({ slots: { product: 0, service: 0 } }))
    expect(plan.some((i) => i.id.startsWith('products.scene'))).toBe(false)
    expect(byId(plan, 'products.noslot')!.status).toBe('info')
  })
  it('fills the product names field from the selection', () => {
    expect(byId(buildPlan(ctx()), 'products.names')).toMatchObject({ proposed: 'Green tea, Black tea', action: { type: 'client', patch: { productService: 'Green tea, Black tea' } } })
  })
})

describe('buildPlan: services', () => {
  it('uses a service-specific line and no product photos for a service', () => {
    const plan = buildPlan(ctx({ selection: { products: [], services: ['Tea tasting'] } }))
    expect(byId(plan, 'text.headline')!.proposed).toBe('Learn more about Tea tasting')
    expect(plan.some((i) => i.id.startsWith('products.'))).toBe(false)
  })
})

describe('buildPlan: text, offers and calls to action', () => {
  it('builds a headline from the chosen product and offers the business’s own words as an alternative', () => {
    const h = byId(buildPlan(ctx()), 'text.headline')!
    expect(h.proposed).toBe('Explore Green tea')
    expect(h.alternatives.map((a) => a.text)).toContain('Leaves with a story')
    expect(h.action).toEqual({ type: 'client', patch: { ctaHeadline: 'Explore Green tea' }, layer: 'headline' })
  })
  it('never proposes an expired offer', () => {
    const o = byId(buildPlan(ctx()), 'text.offer')!
    expect(o.proposed).toBe('10% off first order')
    expect(JSON.stringify(buildPlan(ctx()))).not.toMatch(/Old deal/)
  })
  it('uses the supporting line from the product’s own description, with its source', () => {
    expect(byId(buildPlan(ctx()), 'text.support')).toMatchObject({ proposed: 'Loose leaf green tea', sourceUrl: S })
  })
  it('only mentions a price that was published', () => {
    const plan = buildPlan(ctx({ selection: { products: ['Black tea'], services: [] } }))
    expect(JSON.stringify(plan)).not.toMatch(/\$|USD/)
  })
  it('takes the business’s own call to action and offers plain alternatives', () => {
    const c = byId(buildPlan(ctx({ client: { website: 'https://tea.example/' } })), 'cta.text')!
    expect(c.proposed).toBe('Order online')
    expect(c.alternatives.map((a) => a.text)).toEqual(['Visit tea.example', 'Contact Riverside Tea'])
  })
  it('produces no template line when its variable is missing', () => {
    const plan = buildPlan(ctx({ profile: { ...profile, name: undefined, ctas: [] }, client: {}, selection: { products: [], services: [] } }))
    expect(JSON.stringify(plan)).not.toMatch(/Contact undefined|Discover undefined|Contact $/)
  })
})

describe('buildPlan: the user’s own values are protected', () => {
  it('marks a different existing value as a conflict, unticked, showing both', () => {
    const h = byId(buildPlan(ctx({ client: { ctaHeadline: 'My own headline' } })), 'text.headline')!
    expect(h).toMatchObject({ status: 'conflict', selectedByDefault: false, current: 'My own headline' })
  })
  it('lists nothing when the video already has that exact value', () => {
    expect(byId(buildPlan(ctx({ client: { ctaHeadline: 'Explore Green tea' } })), 'text.headline')).toBeUndefined()
  })
  it('a logo that is already placed becomes an unticked conflict', () => {
    expect(byId(buildPlan(ctx({ placed: { logo: true } })), 'brand.logo')).toMatchObject({ status: 'conflict', selectedByDefault: false })
  })
  it('colours already on the video are a conflict; empty colours are ready', () => {
    expect(byId(buildPlan(ctx({ brandColors: { primary: '#000000' } })), 'brand.colors')!.status).toBe('conflict')
    expect(byId(buildPlan(ctx()), 'brand.colors')).toMatchObject({ status: 'ready', selectedByDefault: true, proposed: '#8b272d · #dfbf87' })
  })
  it('rejects colours that are not hex', () => {
    expect(byId(buildPlan(ctx({ discoveredColors: { primary: 'red; background:url(x)', accent: 'blue' } })), 'brand.colors')).toBeUndefined()
  })
})

describe('buildPlan: brand, frames and script', () => {
  it('proposes the best logo (main, vector) and keeps the favicon out of the way', () => {
    const logos = rankLogos(assets).map((a) => a.id)
    expect(logos[0]).toBe('logo-main')
    expect(logos[logos.length - 1]).toBe('logo-fav')
    expect(byId(buildPlan(ctx()), 'brand.logo')!.alternatives.length).toBeGreaterThan(0)
  })
  it('fonts and tone are information only, labelled as such', () => {
    const f = byId(buildPlan(ctx()), 'brand.fonts')!
    expect(f).toMatchObject({ status: 'info', selectedByDefault: false })
    expect(f.reason).toMatch(/not applied/)
  })
  it('proposes backgrounds, opening and closing scenes from the business’s own photos, and the end screen', () => {
    const plan = buildPlan(ctx())
    expect(byId(plan, 'backgrounds.brand')!.assetId).toMatch(/shop|room/)
    expect(byId(plan, 'closing.endcard')).toMatchObject({ status: 'ready', action: { type: 'endCard' } })
    expect(byId(plan, 'closing.lastFrame')).toBeDefined()
    expect(byId(buildPlan(ctx({ showEndCard: true })), 'closing.endcard')).toBeUndefined()
  })
  it('script lines are copy-only and say nothing is generated; the spokesperson stays manual', () => {
    const plan = buildPlan(ctx({ client: { website: 'https://tea.example/', location: 'Portland' } }))
    const s = byId(plan, 'script.lines')!
    expect(s.action.type).toBe('copy')
    expect(s.selectedByDefault).toBe(false)
    expect(s.proposed).toContain('Riverside Tea presents Green tea.')
    expect(s.proposed).toContain('Find Riverside Tea in Portland.')
    expect(s.reason).toMatch(/credits/)
    const roles2 = deriveVideoRoles({ layers: [], showEndCard: false, hasSpokesperson: true })
    expect(byId(buildPlan(ctx({ roles: roles2 })), 'script.spokesperson')).toMatchObject({ status: 'info', action: { type: 'none' } })
  })
})

describe('only ready, sourced items are ticked by default', () => {
  it('never ticks a conflict, an info row or a row with nothing found', () => {
    for (const i of buildPlan(ctx({ client: { ctaHeadline: 'x' }, placed: { logo: true } }))) {
      if (i.status !== 'ready') expect(i.selectedByDefault).toBe(false)
    }
  })
  it('a field proposal with no source page is not ticked', () => {
    const plan = buildPlan(ctx({ profile: { ...profile, about_source_url: undefined, offers: [], ctas: [], products: [], services: [], brand: { messaging: 'We sell tea.' } }, selection: { products: [], services: [] } }))
    expect(byId(plan, 'text.support')!.selectedByDefault).toBe(false)
  })
})

describe('planReadiness and catalogChoices', () => {
  it('scores available information and lists what is missing', () => {
    const r = planReadiness(buildPlan(ctx({ selection: { products: ['White tea'], services: [] } })))
    expect(r.missing).toContain('Scene 1: White tea')
    expect(r.score).toBeGreaterThan(0)
    expect(r.score).toBeLessThan(100)
  })
  it('lists each product and service once for the picker', () => {
    const c = catalogChoices({ ...profile, products: [...(profile.products ?? []), { name: 'GREEN  tea', source_url: S }] })
    expect(c.products.map((p) => p.name)).toEqual(['Green tea', 'Black tea', 'White tea'])
    expect(c.services.map((p) => p.name)).toEqual(['Tea tasting'])
  })
})

describe('spokesperson candidates', () => {
  const people = [
    asset({ id: 'p-small', category: 'person', subtype: 'staff', width: 200, height: 200 }),
    asset({ id: 'p-owner', category: 'person', subtype: 'owner', width: 900, height: 1200 }),
    asset({ id: 'p-rejected', category: 'person', subtype: 'staff', width: 1000, height: 1000, rejected: true }),
    asset({ id: 'dish', category: 'product' }),
  ]
  it('lists public photos of people best first, never rejected or non-people, and flags quality', () => {
    const c = spokespersonCandidates(people)
    expect(c.map((x) => x.assetId)).toEqual(['p-owner', 'p-small'])
    expect(c.map((x) => x.quality)).toEqual(['good', 'small'])
  })
  it('stays an information row: not ticked, no action, no person applied', () => {
    const spokenRoles = deriveVideoRoles({ layers: [], showEndCard: false, hasSpokesperson: true })
    const items = buildPlan({ assets: people, profile, client: {}, roles: spokenRoles, slots: { product: 1, service: 1 }, placed: {}, showEndCard: false, selection: { products: [], services: [] } })
    const row = items.find((i) => i.id === 'script.spokesperson')!
    expect(row.selectedByDefault).toBe(false)
    expect(row.action.type).toBe('none')
    expect(row.alternatives.length).toBe(2)
  })
})

describe('brand slogan as a headline option', () => {
  it('offers the business slogan as an alternative headline, sourced and never applied by default', () => {
    const items = buildPlan({ assets, profile, client: {}, roles, slots: { product: 2, service: 1 }, placed: {}, showEndCard: false, selection: { products: ['Green tea'], services: [] } })
    const h = items.find((i) => i.id === 'text.headline')!
    expect(h.alternatives.some((a) => a.text === 'Leaves with a story')).toBe(true)
    expect(h.proposed).not.toBe('Leaves with a story')
  })
})


describe('brand fonts row', () => {
  it('names the closest bundled font without applying anything', () => {
    const p = { ...profile, brand: { ...profile.brand, typography: 'Garamond, serif / Gotham' } }
    const row = byId(buildPlan(ctx({ profile: p })), 'brand.fonts')
    expect(row?.status).toBe('info')
    expect(row?.reason).toMatch(/Lora and Inter/)
    expect(row?.selectedByDefault).toBe(false)
  })
})
