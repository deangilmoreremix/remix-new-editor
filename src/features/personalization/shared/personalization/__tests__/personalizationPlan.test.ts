import { describe, expect, it } from 'vitest'
import { buildPlan, catalogChoices, faqLines, upcomingEvents, planReadiness, rankLogos, spokespersonCandidates, type PlanContext } from '../personalizationPlan'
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

describe('buildPlan: a service gets its own photo', () => {
  const svcAssets = [
    asset({ id: 'taste1', category: 'service', relatedName: 'Tea tasting', subtype: 'service', width: 900, height: 600, orientation: 'landscape' }),
    asset({ id: 'taste2', category: 'service', relatedName: 'Tea tasting', subtype: 'gallery' }),
    asset({ id: 'other', category: 'service', relatedName: 'Gift wrapping' }),
  ]
  it('proposes the photo the site shows with that service, offers its other photos as alternatives, and never another service’s photo', () => {
    const plan = buildPlan(ctx({ assets: svcAssets, selection: { products: [], services: ['Tea tasting'] } }))
    expect(byId(plan, 'services.scene1')).toMatchObject({ assetId: 'taste1', scene: 1, status: 'ready', action: { type: 'asset', assetId: 'taste1' } })
    expect(byId(plan, 'services.scene1')!.alternatives.map((a) => a.assetId)).toEqual(['taste2'])
    expect(plan.some((i) => i.assetId === 'other')).toBe(false)
  })
  it('says so when a service has no photo of its own', () => {
    const plan = buildPlan(ctx({ assets: svcAssets, selection: { products: [], services: ['Tea tasting', 'Gift wrapping'].slice(0, 1) }, profile: { ...profile, services: [{ name: 'Tea tasting', source_url: S }, { name: 'Loose leaf club', source_url: S }] } }))
    expect(byId(plan, 'services.scene1')).toMatchObject({ assetId: 'taste1' })
    const none = buildPlan(ctx({ assets: svcAssets, selection: { products: [], services: ['Loose leaf club'] }, profile: { ...profile, services: [{ name: 'Loose leaf club', source_url: S }] } }))
    expect(byId(none, 'services.scene1')).toMatchObject({ status: 'nothing-found', selectedByDefault: false })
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
  it('shows the chosen item’s own price on the offer line when the video has no supporting-line layer, keeping the business offer as an alternative', () => {
    const o = byId(buildPlan(ctx({ layerKinds: ['logo', 'productImage', 'headline', 'offer'] })), 'text.offer')!
    expect(o.proposed).toBe('Green tea from USD 12.00')
    expect(o.sourceUrl).toBe(S)
    expect(o.alternatives.map((a) => a.text)).toContain('10% off first order')
    expect(o.action).toEqual({ type: 'client', patch: { offer: 'Green tea from USD 12.00' }, layer: 'offer' })
  })
  it('keeps the business offer on the offer line when the video has a supporting-line layer (the price goes there), or no layer list is known', () => {
    expect(byId(buildPlan(ctx({ layerKinds: ['logo', 'serviceImage', 'headline', 'tagline', 'offer'] })), 'text.offer')!.proposed).toBe('10% off first order')
    expect(byId(buildPlan(ctx()), 'text.offer')!.proposed).toBe('10% off first order')
  })
  it('never invents a price: an item with none published leaves the offer line to the business offer', () => {
    const o = byId(buildPlan(ctx({ layerKinds: ['logo', 'productImage', 'headline', 'offer'], selection: { products: ['Black tea'], services: [] } })), 'text.offer')!
    expect(o.proposed).toBe('10% off first order')
    expect(JSON.stringify(o)).not.toMatch(/USD|\$/)
  })
  it('uses the supporting line from the product’s own description and its own published price, with its source', () => {
    expect(byId(buildPlan(ctx()), 'text.support')).toMatchObject({ proposed: 'Loose leaf green tea From USD 12.00', sourceUrl: S })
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
  it('every row has a list of alternatives (an unset option must not leave it undefined, which crashed the panel when a service was picked)', () => {
    for (const selection of [{ products: [], services: [] }, { products: ['Green tea'], services: [] }, { products: [], services: ['Leak repair'] }, { products: ['Green tea', 'Black tea'], services: ['Leak repair'] }]) {
      for (const item of buildPlan(ctx({ selection }))) expect(Array.isArray(item.alternatives), `${item.id} has alternatives`).toBe(true)
    }
    // the case the browser run hit: no explicit alternatives passed for a field row
    const headline = byId(buildPlan(ctx({ client: {}, selection: { products: [], services: [] } })), 'text.support')
    if (headline) expect(headline.alternatives).toEqual(expect.any(Array))
  })
  it('a logo placed on the video automatically is reported as already there, not as "no logo found"', () => {
    const noLogoLeft = ctx({ assets: assets.filter((x) => x.category !== 'logo'), placed: { logo: true } })
    expect(byId(buildPlan(noLogoLeft), 'brand.logo')).toMatchObject({ status: 'info', selectedByDefault: false, reason: expect.stringMatching(/already on your video/) })
    expect(planReadiness(buildPlan(noLogoLeft)).missing).not.toContain('Logo') // not counted as missing
    // with no logo found and none placed the plain "nothing found" stays
    const none = ctx({ assets: assets.filter((x) => x.category !== 'logo'), placed: {} })
    expect(byId(buildPlan(none), 'brand.logo')).toMatchObject({ status: 'nothing-found', reason: expect.stringMatching(/No logo was found/) })
    expect(planReadiness(buildPlan(none)).missing).toContain('Logo')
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
  it('fonts are an applicable row that names embedded fonts', () => {
    const f = byId(buildPlan(ctx()), 'brand.fonts')!
    expect(f).toMatchObject({ status: 'ready', selectedByDefault: true })
    expect(f.action.type).toBe('brandFont')
    expect(f.reason).toMatch(/website's own font files are not used/)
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
  const withFonts = (brand: Record<string, unknown>) => ({ ...profile, brand: { ...profile.brand, ...brand } })
  it('matches each website font to the nearest embedded font and proposes applying both', () => {
    const row = byId(buildPlan(ctx({ profile: withFonts({ typography: 'Garamond, serif / Gotham' }) })), 'brand.fonts')!
    expect(row.action).toMatchObject({ type: 'brandFont', heading: 'brand:Playfair Display' })
    expect(row.proposed).toMatch(/closest to Garamond/)
    expect(row.selectedByDefault).toBe(true)
  })
  it('uses the heading and body fonts the crawler read from the CSS', () => {
    const row = byId(buildPlan(ctx({ profile: withFonts({ typography: 'Lato, Oswald', heading_font: 'Oswald', body_font: 'Lato' }) })), 'brand.fonts')!
    expect(row.action).toMatchObject({ heading: 'brand:Oswald', body: 'brand:Lato' })
  })
  it('does not propose what the video already has, and asks before replacing other brand fonts', () => {
    const p = withFonts({ heading_font: 'Oswald', body_font: 'Lato' })
    expect(byId(buildPlan(ctx({ profile: p, brandFonts: { heading: 'brand:Oswald', body: 'brand:Lato' } })), 'brand.fonts')).toBeUndefined()
    const row = byId(buildPlan(ctx({ profile: p, brandFonts: { heading: 'brand:Inter' } })), 'brand.fonts')!
    expect(row).toMatchObject({ status: 'conflict', selectedByDefault: false })
  })
  it('a site that gives no weight or style does not make a video with its own weight look different', () => {
    const p = withFonts({ heading_font: 'Oswald', body_font: 'Lato' }) // no heading_weight, body_weight, heading_style or body_style
    const have = { heading: 'brand:Oswald', body: 'brand:Lato', headingWeight: 700, bodyWeight: 400, headingStyle: 'italic' as const }
    expect(byId(buildPlan(ctx({ profile: p, brandFonts: have })), 'brand.fonts')).toBeUndefined()
  })
  it('a weight the site does give still counts: a different weight on the video is offered', () => {
    const p = withFonts({ heading_font: 'Oswald', body_font: 'Lato', heading_weight: 700 })
    const row = byId(buildPlan(ctx({ profile: p, brandFonts: { heading: 'brand:Oswald', body: 'brand:Lato', headingWeight: 400 } })), 'brand.fonts')
    expect(row).toMatchObject({ status: 'conflict' })
    expect(row?.action).toMatchObject({ headingWeight: 700 })
  })
  it('also proposes the body font for captions when captions are on and it is a caption font', () => {
    const p = withFonts({ heading_font: 'Oswald', body_font: 'Poppins' })
    const on = byId(buildPlan(ctx({ profile: p, captions: { enabled: true } })), 'brand.fonts')!
    expect(on.action).toMatchObject({ caption: 'Poppins' })
    const off = byId(buildPlan(ctx({ profile: p, captions: { enabled: false } })), 'brand.fonts')!
    expect((off.action as { caption?: string }).caption).toBeUndefined()
  })
  it("carries the site's weight and style, snapped to what each font ships, and says what changed", () => {
    const row = byId(buildPlan(ctx({ profile: withFonts({ heading_font: 'Oswald', body_font: 'Lato', heading_weight: 700, body_weight: 400, body_style: 'italic' }) })), 'brand.fonts')!
    expect(row.action).toMatchObject({ heading: 'brand:Oswald', headingWeight: 700, body: 'brand:Lato', bodyWeight: 400, bodyStyle: 'italic' })
    expect(row.proposed).toMatch(/Oswald 700/)
    expect(row.proposed).toMatch(/Lato 400 italic/)
    expect(row.reason).toMatch(/follow the website/)
  })
  it('explains a weight or italic the font cannot draw, and never goes above 800', () => {
    const row = byId(buildPlan(ctx({ profile: withFonts({ heading_font: 'Inter', body_font: 'Oswald', heading_weight: 900, body_style: 'italic', body_weight: 400 }) })), 'brand.fonts')!
    expect(row.action).toMatchObject({ headingWeight: 800, bodyWeight: 400 })
    expect((row.action as { bodyStyle?: string }).bodyStyle).toBeUndefined()
    expect(row.reason).toMatch(/Headings 900 shown as 800 to keep text inside its box/)
    expect(row.reason).toMatch(/Text italic is not available in Oswald, drawn upright/)
  })
  it('sets no weight or style when the site gave none', () => {
    const row = byId(buildPlan(ctx({ profile: withFonts({ heading_font: 'Oswald', body_font: 'Lato' }) })), 'brand.fonts')!
    expect(row.action).not.toHaveProperty('headingWeight')
    expect(row.action).not.toHaveProperty('bodyStyle')
  })
  it('proposes again when only the weight differs', () => {
    const p = withFonts({ heading_font: 'Oswald', body_font: 'Lato', heading_weight: 700 })
    expect(byId(buildPlan(ctx({ profile: p, brandFonts: { heading: 'brand:Oswald', body: 'brand:Lato' } })), 'brand.fonts')).toBeDefined()
    expect(byId(buildPlan(ctx({ profile: p, brandFonts: { heading: 'brand:Oswald', body: 'brand:Lato', headingWeight: 700 } })), 'brand.fonts')).toBeUndefined()
  })
  it('says nothing when the site names no font', () => {
    expect(byId(buildPlan(ctx({ profile: withFonts({ typography: null, heading_font: null, body_font: null }) })), 'brand.fonts')).toBeUndefined()
  })
})

describe('buildPlan: brand tone', () => {
  it('stays plain until a tone is chosen, then writes the headline, call to action, promo, script, captions and landing copy in it', () => {
    const plain = buildPlan(ctx({ client: { website: 'https://tea.example', location: 'Tampa, FL' } }))
    const luxury = buildPlan(ctx({ client: { website: 'https://tea.example', location: 'Tampa, FL' }, tone: 'luxury' }))
    const energetic = buildPlan(ctx({ client: { website: 'https://tea.example', location: 'Tampa, FL' }, tone: 'energetic' }))
    expect(byId(plain, 'landing.copy')).toBeUndefined()
    expect(byId(plain, 'opening.title')).toBeUndefined()
    expect(byId(luxury, 'text.headline')!.proposed).toBe('Experience Green tea')
    expect(byId(energetic, 'text.headline')!.proposed).toBe('Get ready for Green tea!')
    expect(byId(luxury, 'text.headline')!.proposed).not.toBe(byId(plain, 'text.headline')!.proposed)
    // The business's own call to action ("Order online") stays the suggestion; the tone changes the wording offered beside it.
    expect(byId(luxury, 'cta.text')!.proposed).toBe('Order online')
    expect(byId(luxury, 'cta.text')!.alternatives[0].text).toBe('Discover more at tea.example')
    expect(byId(energetic, 'cta.text')!.alternatives[0].text).toBe('Get started at tea.example')
    expect(byId(luxury, 'text.offer')!.proposed).toBe('An invitation: 10% off first order')
    expect(byId(luxury, 'text.offer')!.alternatives[0].text).toBe('10% off first order')
    expect(byId(luxury, 'script.lines')!.proposed).not.toBe(byId(energetic, 'script.lines')!.proposed)
    for (const id of ['opening.title', 'closing.message', 'script.captions', 'landing.copy']) {
      expect(byId(luxury, id)).toMatchObject({ status: 'info', selectedByDefault: false, action: { type: 'copy' } })
    }
    expect(byId(luxury, 'text.headline')!.reason).toMatch(/luxury tone you chose/)
  })
  it('never makes a tone line without the facts it needs, and keeps the business’s own words available', () => {
    const plan = buildPlan(ctx({ tone: 'professional', selection: { products: [], services: [] }, client: {} }))
    const h = byId(plan, 'text.headline')!
    expect(`${h.proposed} ${h.alternatives.map((a) => a.text).join(' ')}`).not.toMatch(/[{}]|undefined/)
    expect(h.alternatives.some((a) => a.text === 'Leaves with a story')).toBe(true)
  })
  it('keeps tone suggestions editable: they are ordinary client-field items', () => {
    const h = byId(buildPlan(ctx({ tone: 'friendly' })), 'text.headline')!
    expect(h.action).toMatchObject({ type: 'client', layer: 'headline' })
    expect(h.selectedByDefault).toBe(true)
  })
})

describe('buildPlan: published reviews', () => {
  const withReviews: BeamBusinessProfile = {
    ...profile,
    testimonials: [
      { text: 'Fresh and grassy, I buy it every month.', author: 'Ana', rating: 5, kind: 'review', about: 'Green tea', source_url: S },
      { text: 'Smooth and mellow.', author: 'Cy', source_url: S },
      { text: 'Unsigned praise.', source_url: S },
    ],
    rating_summary: { value: 4.6, count: 12, best: 5, source_url: S },
  }
  const reviewRows = (plan: ReturnType<typeof buildPlan>) => plan.filter((i) => i.id.startsWith('proof.review.'))

  it('offers an attributed review, the one about the chosen product first, but applies nothing until permission is confirmed', () => {
    const rows = reviewRows(buildPlan(ctx({ profile: withReviews })))
    expect(rows.map((r) => r.proposed)).toEqual(['“Fresh and grassy, I buy it every month.” — Ana (rated 5)', '“Smooth and mellow.” — Cy'])
    for (const r of rows) {
      expect(r).toMatchObject({ status: 'info', selectedByDefault: false, action: { type: 'none' }, permission: { granted: false } })
      expect(r.permission!.label).toMatch(/permission to quote/)
    }
  })
  it('becomes applicable to the supporting line only after that review’s permission is given, never ticked by default', () => {
    const first = reviewRows(buildPlan(ctx({ profile: withReviews })))[0]
    const plan = buildPlan(ctx({ profile: withReviews, reviewPermissions: { [first.permission!.key]: true } }))
    const rows = reviewRows(plan)
    expect(rows[0]).toMatchObject({ status: 'ready', selectedByDefault: false, action: { type: 'client', patch: { brandDescription: first.proposed }, layer: 'tagline' } })
    expect(rows[1].action.type).toBe('none')
  })
  it('treats a different supporting line already on the video as a conflict', () => {
    const first = reviewRows(buildPlan(ctx({ profile: withReviews })))[0]
    const rows = reviewRows(buildPlan(ctx({ profile: withReviews, client: { brandDescription: 'My own line' }, reviewPermissions: { [first.permission!.key]: true } })))
    expect(rows[0]).toMatchObject({ status: 'conflict', current: 'My own line', selectedByDefault: false })
  })
  it('never offers a quote that names nobody, and says why', () => {
    const only = { ...withReviews, testimonials: [{ text: 'Unsigned praise.', source_url: S }] }
    const plan = buildPlan(ctx({ profile: only }))
    expect(reviewRows(plan)).toEqual([])
    expect(byId(plan, 'proof.unnamed')).toMatchObject({ status: 'info', action: { type: 'none' } })
  })
  it('offers the site’s own published average as the site states it, unticked', () => {
    expect(byId(buildPlan(ctx({ profile: withReviews })), 'proof.rating')).toMatchObject({
      proposed: 'Rated 4.6 out of 5 from 12 reviews, as published on tea.example', selectedByDefault: false, status: 'ready',
      action: { type: 'client', layer: 'tagline' },
    })
    expect(byId(buildPlan(ctx({ profile: { ...withReviews, rating_summary: null } })), 'proof.rating')).toBeUndefined()
  })
  it('shows nothing about reviews when none were published', () => {
    const plan = buildPlan(ctx({ profile: { ...profile, testimonials: [], rating_summary: null } }))
    expect(plan.some((i) => i.group === 'proof')).toBe(false)
  })
})

describe('buildPlan: published events and questions', () => {
  const E = 'https://tea.example/events'
  const withEvents: BeamBusinessProfile = { ...profile, events: [
    { name: 'Spring tasting', start_date: '2026-12-20', end_date: '2026-12-21', location: 'Main shop', source_url: E },
    { name: 'Last summer fair', start_date: '2026-06-01', source_url: E },
    { name: 'Open house', source_url: E },
  ], faqs: [
    { question: 'Do you ship abroad', answer: 'Yes, to most countries.', source_url: 'https://tea.example/faq' },
    { question: '', answer: 'No question', source_url: S },
    { question: 'Is it organic?', answer: '', source_url: S },
  ] }

  it('lists only events that have not finished, soonest first, and keeps an undated one with a warning', () => {
    const list = upcomingEvents(withEvents, new Date('2026-12-10'))
    expect(list.map((e) => e.name)).toEqual(['Spring tasting', 'Open house'])
    expect(list[0].line).toBe('Spring tasting, Dec 20, 2026 to Dec 21, 2026, Main shop')
    expect(list[0].dated).toBe(true)
    expect(list[1].dated).toBe(false)
  })
  it('keeps an event that ends today', () => {
    const p: BeamBusinessProfile = { ...profile, events: [{ name: 'Today only', start_date: '2026-12-10', source_url: E }] }
    expect(upcomingEvents(p, new Date('2026-12-10T18:00:00Z')).map((e) => e.name)).toEqual(['Today only'])
  })
  it('fills the offer slot only when the video has one and nothing else is proposed for it', () => {
    const plan = buildPlan(ctx({ profile: { ...withEvents, offers: [] } }))
    expect(byId(plan, 'event.1')).toMatchObject({ status: 'ready', selectedByDefault: false, sourceUrl: E, action: { type: 'client', layer: 'offer' } })
    expect((byId(plan, 'event.1')!.action as { patch: { offer: string } }).patch.offer).toContain('Spring tasting')
    // A real offer exists, so the event is text to review instead of replacing it.
    expect(byId(buildPlan(ctx({ profile: withEvents })), 'event.1')).toMatchObject({ status: 'info', action: { type: 'copy' } })
    // The user already wrote an offer.
    expect(byId(buildPlan(ctx({ profile: { ...withEvents, offers: [] }, client: { offer: 'My own deal' } })), 'event.1')).toMatchObject({ status: 'info' })
  })
  it('never ticks an event by default, and says when it has no date', () => {
    const plan = buildPlan(ctx({ profile: { ...withEvents, offers: [] } }))
    expect(plan.filter((i) => i.id.startsWith('event.')).every((i) => !i.selectedByDefault)).toBe(true)
    expect(byId(plan, 'event.2')!.reason).toMatch(/no date/i)
  })
  it('cuts a long answer at a sentence end and never rewords it', () => {
    const long = `${'Our teas are sourced from small farms. '.repeat(8)}This last sentence runs past the limit and must be dropped entirely.`
    const [q] = faqLines({ ...profile, faqs: [{ question: 'Where from', answer: long, source_url: S }] })
    expect(q.line.startsWith('Where from? Our teas are sourced')).toBe(true)
    expect(q.line.endsWith('farms.')).toBe(true)
    expect(q.line).not.toContain('last sentence')
  })
  it('skips incomplete questions, adds the question mark once, and keeps the source', () => {
    const lines = faqLines(withEvents)
    expect(lines).toEqual([{ line: 'Do you ship abroad? Yes, to most countries.', sourceUrl: 'https://tea.example/faq' }])
    expect(faqLines({ ...profile, faqs: [{ question: 'Is it fresh??', answer: 'Yes.', source_url: S }] })[0].line).toBe('Is it fresh? Yes.')
  })
  it('shows questions as copy-only text, never spoken or ticked', () => {
    const item = byId(buildPlan(ctx({ profile: withEvents })), 'script.faq')!
    expect(item).toMatchObject({ group: 'script', status: 'info', selectedByDefault: false, action: { type: 'copy' } })
    expect(item.sourceUrl).toBe('https://tea.example/faq')
  })
  it('adds nothing when the website published none', () => {
    const plan = buildPlan(ctx())
    expect(plan.some((i) => i.id.startsWith('event.') || i.id === 'script.faq')).toBe(false)
  })
})

describe('buildPlan: the order the customer chose', () => {
  it('puts the product picked first in scene 1, even when the site lists it later', () => {
    const plan = buildPlan(ctx({ selection: { products: ['Black tea', 'Green tea'], services: [] } }))
    expect(byId(plan, 'products.scene1')).toMatchObject({ proposed: 'Black tea', assetId: 'b1' })
    expect(byId(plan, 'products.scene2')).toMatchObject({ proposed: 'Green tea', assetId: 'g1' })
    expect(byId(plan, 'products.names')).toMatchObject({ proposed: 'Black tea, Green tea' })
  })
  it('counts a name picked twice once', () => {
    const plan = buildPlan(ctx({ selection: { products: ['Green tea', 'green tea'], services: [] } }))
    expect(byId(plan, 'products.scene2')).toBeUndefined()
  })
})
