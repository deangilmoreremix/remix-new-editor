import { describe, expect, it } from 'vitest'
import { discoveredVariables, importedAssetName, introOutroData, recommendAssets, suggestText, voiceoverVariables } from '../profileSuggestions'
import type { DiscoveredAsset } from '../types'

const asset = (over: Partial<DiscoveredAsset>): DiscoveredAsset => ({
  id: 'a', sourceUrl: 'https://x.example/a.jpg', previewUrl: 'https://x.example/a.jpg', sourceType: 'WEBSITE',
  category: 'product', selected: false, recommended: false, rejected: false, assignedSection: null, autoAssigned: false, ...over,
})

describe('recommendAssets', () => {
  it('prefers the product named in the client list, with reasons', () => {
    const recs = recommendAssets([
      asset({ id: 'faucet', relatedName: 'Faucet' }),
      asset({ id: 'sink', relatedName: 'Sink' }),
      asset({ id: 'plain' }),
    ], { productService: 'Sink', sections: ['products'] })
    expect(recs[0]).toMatchObject({ assetId: 'sink', section: 'products' })
    expect(recs[0].reasons.join(' ')).toMatch(/Matches a product or service you listed/)
  })
  it('never recommends people, rejected or irrelevant assets', () => {
    const recs = recommendAssets([
      asset({ id: 'p', category: 'person' }), asset({ id: 'r', rejected: true }), asset({ id: 'i', category: 'irrelevant' }),
    ])
    expect(recs).toEqual([])
  })
  it('is deterministic and stable on ties', () => {
    const list = [asset({ id: 'b' }), asset({ id: 'a' })]
    expect(recommendAssets(list, { sections: ['products'] })).toEqual(recommendAssets([...list].reverse(), { sections: ['products'] }))
  })
  it('uses storefront and interior photos for backgrounds, a logo for the end screen', () => {
    const recs = recommendAssets([
      asset({ id: 's', category: 'storefront' }), asset({ id: 'l', category: 'logo', sourceUrl: 'https://x.example/logo.svg', hasTransparency: true }),
    ])
    expect(recs.find((r) => r.section === 'brand')?.assetId).toBe('s')
    expect(recs.find((r) => r.section === 'logo')?.assetId).toBe('l')
    expect(recs.some((r) => r.section === 'lastFrame' && r.assetId === 'l')).toBe(true)
  })
})

describe('text suggestions', () => {
  const src = 'https://acme.example/'
  const profile = {
    name: 'Acme', brand: { slogan: 'Done right.' },
    offers: [{ text: '20% off drains', source_url: src }, { text: 'Old deal', valid_until: '2020-01-01', source_url: src }],
    ctas: [{ text: 'Call us', url: 'https://acme.example/contact', intent: 'contact' as const, source_url: src },
           { text: 'Book online', url: 'https://acme.example/book', intent: 'booking' as const, source_url: src }],
  }
  it('labels extracted vs composed, drops expired offers, ranks booking before contact', () => {
    const s = suggestText(profile, { businessName: 'Acme Plumbing' }, new Date('2026-06-01'))
    expect(s.find((x) => x.text === 'Done right.')?.origin).toBe('extracted')
    expect(s.find((x) => x.text === 'Acme Plumbing: 20% off drains')?.origin).toBe('composed')
    expect(s.some((x) => x.text === 'Old deal')).toBe(false)
    expect(s.filter((x) => x.field === 'callToAction').map((x) => x.text)).toEqual(['Book online', 'Call us'])
  })
  it('suggests nothing without a profile', () => { expect(suggestText(null)).toEqual([]) })
})

describe('voiceover variables and intro/outro', () => {
  it('returns only variables that have a value', () => {
    const v = voiceoverVariables({ phone: { value: '555-0100' } }, { businessName: 'Acme' })
    expect(Object.keys(v).sort()).toEqual(['business_name', 'phone'])
  })
  it('typed values win over discovered ones', () => {
    expect(voiceoverVariables({ name: 'Found Name' }, { businessName: 'Typed Name' }).business_name?.value).toBe('Typed Name')
  })
  it('intro/outro picks the best logo and lists only real contact lines', () => {
    const d = introOutroData([asset({ id: 'l', category: 'logo' })], { phone: { value: '555' }, address: '' })
    expect(d).toMatchObject({ logoAssetId: 'l', lines: ['555'] })
  })
})

describe('importedAssetName', () => {
  it('uses the website\'s product name, trimmed and capped, else the fallback', () => {
    expect(importedAssetName({ relatedName: '  Brass   Faucet ' }, 'x.jpg')).toBe('Brass Faucet')
    expect(importedAssetName({ relatedName: 'a'.repeat(100) }, 'x.jpg')).toHaveLength(60)
    expect(importedAssetName({}, 'x.jpg')).toBe('x.jpg')
    expect(importedAssetName({ relatedName: '   ' }, 'x.jpg')).toBe('x.jpg')
  })
})

describe('suggestText with product and service benefits', () => {
  const src = { source_url: 'https://a.example/' }
  const prof: any = {
    name: 'Riverside', services: [{ name: 'Leak repair', benefits: ['Fixed the same day'], item_url: 'https://a.example/leak', ...src }],
    products: [{ name: 'Faucet', benefits: ['Lasts 20 years', 'Easy to clean', 'Third one'], ...src }],
  }
  it('offers each item\'s own published benefits as headline lines, with the item page as the source', () => {
    const t = suggestText(prof, {}).filter((s) => s.field === 'headline').map((s) => s.text)
    expect(t).toEqual(expect.arrayContaining(['Fixed the same day', 'Lasts 20 years', 'Easy to clean']))
    expect(t).not.toContain('Third one')
    expect(suggestText(prof, {}).find((s) => s.text === 'Fixed the same day')?.sourceUrl).toBe('https://a.example/leak')
  })
  it('puts the featured item\'s benefits first and never invents any', () => {
    const t = suggestText(prof, { productService: 'Leak repair' }).filter((s) => s.field === 'headline').map((s) => s.text)
    expect(t[0]).toBe('Fixed the same day')
    expect(suggestText({ name: 'X', products: [{ name: 'Faucet', ...src }] } as any, {})).toEqual([])
  })
})

describe('discoveredVariables', () => {
  const src = { source_url: 'https://a.example/' }
  const prof: any = {
    services: [{ name: 'Drain cleaning', ...src }],
    products: [{ name: 'Water heater', ...src }],
    offers: [{ text: 'Old', valid_until: '2020-01-01', ...src }, { text: '10% off', ...src }],
    ctas: [{ text: 'Call us', url: 'https://a.example/c', intent: 'contact', ...src }, { text: 'Book online', url: 'https://a.example/b', intent: 'booking', ...src }, { text: 'x', url: 'http://a.example/insecure', intent: 'booking', ...src }],
  }
  it('fills gaps with real, unexpired, https values', () => {
    expect(discoveredVariables(prof, {})).toEqual({ serviceName: 'Drain cleaning', productName: 'Water heater', offer: '10% off', callToAction: 'Book online', bookingUrl: 'https://a.example/b' })
  })
  it('never overrides what the user typed', () => {
    const v = discoveredVariables(prof, { productService: 'Boilers', offer: 'Free quote', callToAction: 'Ring now' })
    expect(v.productName).toBeUndefined(); expect(v.offer).toBeUndefined(); expect(v.callToAction).toBeUndefined()
  })
  it('returns nothing without a profile', () => { expect(discoveredVariables(null, {})).toEqual({}) })
  describe('the item the customer chose to feature', () => {
    const src2 = { source_url: 'https://a.example/' }
    const multi: any = {
      services: [{ name: 'Drain cleaning', price: '$99', ...src2 }, { name: 'Leak repair', price: '$149', booking_url: 'https://a.example/book-leak', ...src2 }],
      products: [{ name: 'Water heater', price: '$899', ...src2 }, { name: 'Faucet', price: '$59', purchase_url: 'https://a.example/buy-faucet', ...src2 }],
      ctas: [{ text: 'Book online', url: 'https://a.example/b', intent: 'booking', ...src2 }],
    }
    it('speaks the chosen service, its price and its own booking link, not the first one listed', () => {
      const v = discoveredVariables(multi, { productService: 'Leak repair' })
      expect(v).toMatchObject({ serviceName: 'Leak repair', price: '$149', bookingUrl: 'https://a.example/book-leak' })
    })
    it('sends a chosen product to its own purchase link, ahead of the business-wide booking link', () => {
      expect(discoveredVariables(multi, { productService: 'Faucet' })).toMatchObject({ price: '$59', bookingUrl: 'https://a.example/buy-faucet' })
      expect(discoveredVariables({ ...multi, ctas: [] }, { productService: 'Faucet' }).bookingUrl).toBe('https://a.example/buy-faucet')
    })
    it('uses the site purchase link for a product without its own, and the booking link only as a last resort', () => {
      const ctas = [{ text: 'Book online', url: 'https://a.example/b', intent: 'booking', ...src2 }, { text: 'Shop now', url: 'https://a.example/shop', intent: 'purchase', ...src2 }]
      const noOwn = { ...multi, products: [{ name: 'Water heater', price: '$899', ...src2 }], ctas }
      expect(discoveredVariables(noOwn, { productService: 'Water heater' })).toMatchObject({ bookingUrl: 'https://a.example/shop', callToAction: 'Shop now' })
      expect(discoveredVariables({ ...noOwn, ctas: [ctas[0]] }, { productService: 'Water heater' }).bookingUrl).toBe('https://a.example/b')
    })
    it('puts the booking action first for a service or the business as a whole, never a purchase link', () => {
      const ctas = [{ text: 'Shop now', url: 'https://a.example/shop', intent: 'purchase', ...src2 }, { text: 'Book online', url: 'https://a.example/b', intent: 'booking', ...src2 }]
      const prof = { ...multi, ctas }
      expect(discoveredVariables(prof, { productService: 'Drain cleaning' })).toMatchObject({ bookingUrl: 'https://a.example/b', callToAction: 'Book online' })
      expect(discoveredVariables(prof, {})).toMatchObject({ bookingUrl: 'https://a.example/b', callToAction: 'Book online' })
    })
    it('suggests the purchase call to action first when a product is chosen', () => {
      const ctas = [{ text: 'Book online', url: 'https://a.example/b', intent: 'booking', ...src2 }, { text: 'Shop now', url: 'https://a.example/shop', intent: 'purchase', ...src2 }]
      const t = suggestText({ ...multi, ctas } as any, { productService: 'Faucet' }).filter((x) => x.field === 'callToAction').map((x) => x.text)
      expect(t[0]).toBe('Shop now')
      expect(suggestText({ ...multi, ctas } as any, {}).filter((x) => x.field === 'callToAction').map((x) => x.text)[0]).toBe('Book online')
    })
    it('keeps the first listed item when nothing was chosen, and never takes another item\'s price for a chosen one without a price', () => {
      expect(discoveredVariables(multi, {})).toMatchObject({ serviceName: 'Drain cleaning', price: '$899' })
      const unpriced: any = { services: [{ name: 'Drain cleaning', ...src2 }], products: [{ name: 'Water heater', price: '$899', ...src2 }] }
      expect(discoveredVariables(unpriced, { productService: 'Drain cleaning' }).price).toBeUndefined()
    })
    it('ignores a non-https booking or purchase link', () => {
      const bad: any = { services: [{ name: 'Leak repair', booking_url: 'http://a.example/x', ...src2 }] }
      expect(discoveredVariables(bad, { productService: 'Leak repair' }).bookingUrl).toBeUndefined()
    })
  })
})


describe('publishedSignals / location variable', () => {
  it('counts only a current offer and an upcoming event', async () => {
    const { publishedSignals } = await import('../profileSuggestions')
    const now = new Date('2026-12-10')
    expect(publishedSignals(null, now)).toEqual({ offer: false, event: false, products: false })
    const p = { offers: [{ text: 'Old', valid_until: '2020-01-01', source_url: 'u' }], events: [{ name: 'Past', end_date: '2020-01-02', source_url: 'u' }], products: [{ name: 'Tea', source_url: 'u' }] } as never
    expect(publishedSignals(p, now)).toEqual({ offer: false, event: false, products: true })
    const q = { offers: [{ text: 'Now', valid_until: '2999-01-01', source_url: 'u' }], events: [{ name: 'Soon', start_date: '2999-02-01', source_url: 'u' }] } as never
    expect(publishedSignals(q, now)).toMatchObject({ offer: true, event: true })
  })
  it('offers the first location as a spoken variable', async () => {
    const { discoveredVariables } = await import('../profileSuggestions')
    expect(discoveredVariables({ locations: [{ location_id: 'a', city: 'Austin', source_url: 'u' }] } as never)).toMatchObject({ location: 'Austin' })
  })
})
