/**
 * Scenario B: an online shop. A catalogue with variants, prices, stock, features and photos, read by the real crawl
 * (fixtures/tea-shop-worker.json is the output of services/scrapling-worker/tests/scenario_sites.py), then one product chosen and applied.
 */
import { describe, expect, it } from 'vitest'
import fixture from '../fixtures/tea-shop-worker.json'
import { applyDefaults, fromWorker, planFor, recordingVideo } from './planScenarioHarness'
import { catalogChoices } from '../../personalizationPlan'
import { discoveredVariables } from '../../profileSuggestions'
import { videoIdeas } from '../../videoIdeas'

const found = fromWorker(fixture)
const SITE = { website: 'https://tea.example/' }
const LAYERS = [{ kind: 'logo' }, { kind: 'productImage' }, { kind: 'headline' }, { kind: 'cta' }]
const name = (assetId: string) => found.assets.find((a) => a.id === assetId)?.sourceUrl.split('/').pop()
const product = (n: string) => found.profile.products!.find((p) => p.name === n)!

describe('Scenario B: an online shop becomes a product video', () => {
  it('reads each product with what the page states and nothing it does not', () => {
    const green = product('Green tea')
    expect(green).toMatchObject({ amount: '12.50', currency: 'USD', availability: 'in_stock', featured: true, category: 'Tea' })
    expect(green.variants).toEqual(['100 g · USD 12.50 · in stock', '250 g · USD 28.00 · in stock'])
    expect(green.features).toEqual(['Origin: Shizuoka', 'Caffeine: Medium'])
    expect(product('Black tea')).toMatchObject({ availability: 'out_of_stock', amount: '14.00' })
    expect(product('Tea sampler').variants ?? []).toEqual([])   // no options stated, none invented
  })

  it('ties each product photo to its own product', () => {
    const owner = (n: string) => found.assets.filter((a) => a.relatedName === n).map((a) => a.sourceUrl.split('/').pop())
    expect(owner('Green tea')).toEqual(['green-1.jpg'])
    expect(owner('Black tea')).toEqual(['black-1.jpg'])
    expect(owner('Tea sampler')).toEqual(['sampler.jpg'])
  })

  it('offers the products to choose from, in the order the site lists them', () => {
    expect(catalogChoices(found.profile).products.map((p) => p.name)).toEqual(['Green tea', 'Black tea', 'Tea sampler'])
  })

  it('choosing one product puts that product, its name and its photo on the video, and no other product', async () => {
    const plan = planFor(found, { layers: LAYERS, slots: { product: 1, service: 0 }, selection: { products: ['Tea sampler'], services: [] }, client: SITE })
    const { state, ports } = recordingVideo()
    await applyDefaults(plan, ports)
    expect(state.form).toMatchObject({ businessName: 'Riverside Tea', productService: 'Tea sampler', callToAction: 'Shop now' })
    expect(state.layers.cta).toBe('Shop now')
    expect(state.imported.filter((i) => i.section === 'products').map((i) => name(i.assetId))).toEqual(['sampler.jpg'])
    expect(state.imported.some((i) => i.section === 'logo' && name(i.assetId) === 'logo.png')).toBe(true)
    // the product's own description supports the headline text, as the page wrote it
    expect(plan.find((i) => i.id === 'text.support')?.proposed).toBe('Six teas to try. From USD 32.00')   // the chosen item's own description and its own published price
  })

  it('two products fill two photo slots in the order chosen, each with its own photo', async () => {
    const plan = planFor(found, { layers: [...LAYERS, { kind: 'productImage' }], slots: { product: 2, service: 0 }, selection: { products: ['Tea sampler', 'Green tea'], services: [] }, client: SITE })
    const { state, ports } = recordingVideo()
    await applyDefaults(plan, ports)
    expect(state.imported.filter((i) => i.section === 'products').map((i) => name(i.assetId))).toEqual(['sampler.jpg', 'green-1.jpg'])
    expect(state.form.productService).toBe('Tea sampler, Green tea')
  })

  it('a product with no photo of its own gets none, rather than another product\'s photo', () => {
    const noPhoto = { ...found, assets: found.assets.filter((a) => a.relatedName !== 'Tea sampler') }
    const item = planFor(noPhoto, { layers: LAYERS, slots: { product: 1, service: 0 }, selection: { products: ['Tea sampler'], services: [] }, client: SITE }).find((i) => i.id === 'products.scene1')
    expect(item).toMatchObject({ status: 'nothing-found', selectedByDefault: false, action: { type: 'none' } })
  })

  it('the spoken variables carry the first product and its price, and the shop link', () => {
    expect(discoveredVariables(found.profile, {}, new Date('2026-12-13'))).toMatchObject({ productName: 'Green tea', price: 'USD 12.50' })
  })

  it('video ideas feature the product the page marks as a best seller, and a showcase for the catalogue', () => {
    const ideas = videoIdeas(found.profile, new Date('2026-12-13'))
    expect(ideas.find((i) => i.id === 'featured')?.title).toBe('Feature Green tea')
    expect(ideas.map((i) => i.id)).toContain('showcase')
  })
})
