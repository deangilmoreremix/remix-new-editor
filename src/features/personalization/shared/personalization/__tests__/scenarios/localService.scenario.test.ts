/**
 * Scenario A: a local service business. A plumber's website, read by the real crawl (fixtures/plumber-worker.json is the output of
 * services/scrapling-worker/tests/scenario_sites.py), becomes a personalization plan and is applied to the video's controls.
 * The assertions are on what the video then holds, not on what the plan says.
 */
import { describe, expect, it } from 'vitest'
import fixture from '../fixtures/plumber-worker.json'
import tea from '../fixtures/tea-shop-worker.json'
import { applyDefaults, fromWorker, planFor, recordingVideo } from './planScenarioHarness'
import { videoIdeas } from '../../videoIdeas'
import { discoveredVariables } from '../../profileSuggestions'
import { applicableInfo } from '../../businessOverview'
import { clientPatchForFact } from '../../beamProfileContent'

const found = fromWorker(fixture)
const LAYERS = [{ kind: 'logo' }, { kind: 'serviceImage' }, { kind: 'headline' }, { kind: 'offer' }, { kind: 'cta' }, { kind: 'endCard' }, { kind: 'phone' }]
// The modal always has the website the customer searched for once discovery has run.
const SITE = { website: 'https://riverside.example/' }
const opts = { layers: LAYERS, slots: { product: 1, service: 2 }, selection: { products: [], services: ['Leak repair', 'Drain cleaning'] }, client: SITE }
const file = (assetId: string) => found.assets.find((a) => a.id === assetId)?.sourceUrl.split('/').pop()

describe('Scenario A: a plumber website becomes a personalized video', () => {
  it('the facts a customer can choose to use fill the contact, address and description fields, each with its source page', () => {
    const info = Object.fromEntries(applicableInfo({ profile: found.profile, client: {} }).map((x) => [x.key, x]))
    expect(info.phone).toMatchObject({ value: '+1 813 555 0142', sourceUrl: 'https://riverside.example/', patch: { phone: '+1 813 555 0142' } })
    expect(info.email.patch).toEqual({ email: 'hello@riverside.example' })
    expect(info.location.patch).toEqual({ location: '12 River Rd, Tampa, FL' })
    // the page's own one-line summary is the description, not whichever paragraph came first
    expect(info.about.value).toBe('Family plumbers serving Tampa since 1998.')
    expect(clientPatchForFact({ kind: 'location', fact: found.profile.locations![0] })).toEqual({ location: '12 River Rd, Tampa, FL', phone: '+1 813 555 0142' })
  })

  it('reads the business from the crawl: its services, offer, guarantee, rating, brand and photos, each with where it came from', () => {
    const p = found.profile
    expect(p).toMatchObject({ name: 'Riverside Plumbing', category: 'Plumber' })
    expect(p.services?.map((s) => s.name)).toEqual(['Leak repair', 'Drain cleaning', 'Water heater installation'])
    expect(p.offers?.[0]).toMatchObject({ discount: '20% off', promo_code: 'SPRING20' })
    expect(p.rating_summary).toMatchObject({ value: 4.8, source_url: 'https://riverside.example/' })
    expect(p.brand).toMatchObject({ primary_color: '#0b5394', heading_font: 'Oswald', heading_weight: 700, body_font: 'Poppins' })
    expect(found.assets.map((a) => [file(a.id), a.category])).toEqual(expect.arrayContaining([
      ['logo.png', 'logo'], ['storefront.jpg', 'storefront'], ['service-leak.jpg', 'service'], ['owner-maria-lopez.jpg', 'team'],
    ]))
  })

  it('applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame', async () => {
    const { state, ports } = recordingVideo()
    const r = await applyDefaults(planFor(found, opts), ports)
    expect(r.failed).toEqual([])
    // business and text, as the manual controls hold them
    expect(state.form).toMatchObject({ businessName: 'Riverside Plumbing', productService: 'Leak repair, Drain cleaning', callToAction: 'Book a visit' })
    expect(state.form.offer).toMatch(/^Spring special: 20% off drain cleaning with code SPRING20/)
    // the video's own text layers follow
    expect(state.layers.offer).toBe(state.form.offer)
    expect(state.layers.cta).toBe('Book a visit')
    // brand colours and fonts, the heading at the weight the site states
    expect(state.colors).toEqual({ primary: '#0b5394', accent: '#f6b26b' })
    expect(state.fonts).toMatchObject({ heading: 'brand:Oswald', body: 'brand:Poppins', headingWeight: 700 })
    // photos land in the right slots, and only the photos of the chosen services
    const placed = state.imported.map((i) => `${i.section}:${file(i.assetId)}`)
    expect(placed).toEqual(expect.arrayContaining(['logo:logo.png', 'products:service-leak.jpg', 'products:service-drain.jpg', 'firstFrame:storefront.jpg']))
    // the shopfront is also the background, and the logo closes the video on an end screen
    expect(placed).toEqual(expect.arrayContaining(['brand:storefront.jpg', 'lastFrame:logo.png']))
    expect(state.endCard).toBe(true)
    // the phone number the site published reaches the contact field, and the headline reaches its layer
    expect(state.form.phone).toBe('+1 813 555 0142')
    expect(state.layers.headline).toBe(state.form.ctaHeadline)
    expect(placed.some((x) => x.includes('service-heater') || x.includes('owner'))).toBe(false)
  })

  it('a customer quote or a published rating is never applied without being ticked', async () => {
    const { state, ports } = recordingVideo()
    await applyDefaults(planFor(found, opts), ports)
    expect(JSON.stringify(state.form)).not.toMatch(/Rated 4\.8/)
  })

  it('undo puts every control back as it was, and removes the photos it added', async () => {
    const { state, ports } = recordingVideo({ client: { callToAction: 'Call now' }, colors: { primary: '#111111' } })
    const r = await applyDefaults(planFor(found, { ...opts, client: { ...SITE, callToAction: 'Call now' } }), ports)
    r.undo()
    expect(state.form.callToAction).toBe('Call now')
    expect(state.form.businessName ?? '').toBe('')
    expect(state.colors).toEqual({ primary: '#111111' })
    expect(state.imported).toEqual([])
    expect(state.fonts).toBeUndefined()
  })

  it('what the customer already chose is kept: a typed offer and call to action are not replaced by default', async () => {
    const mine = { offer: 'Free quote this week', callToAction: 'Call us today' }
    const plan = planFor(found, { ...opts, client: { ...SITE, ...mine } })
    expect(plan.find((i) => i.id === 'text.offer')).toMatchObject({ status: 'conflict', selectedByDefault: false })
    expect(plan.find((i) => i.id === 'cta.text')).toMatchObject({ status: 'conflict', selectedByDefault: false })
    const { state, ports } = recordingVideo({ client: mine })
    await applyDefaults(plan, ports)
    expect(state.form).toMatchObject(mine)
  })

  it('the spoken variables carry the discount, the booking link and the business facts into the speech tools', () => {
    const vars = discoveredVariables(found.profile, {}, new Date('2026-12-13'))
    expect(vars).toMatchObject({ serviceName: 'Leak repair', location: 'Tampa', discount: '20% off', callToAction: 'Book a visit' })
    expect(vars.bookingUrl).toMatch(/^https:\/\/riverside\.example\/book/)
  })

  it('suggests video ideas from what was published, and none that the site did not support', () => {
    const ids = videoIdeas(found.profile, new Date('2026-12-13')).map((i) => i.id)
    expect(ids).toEqual(expect.arrayContaining(['offer', 'service-intro', 'booking', 'rating', 'guarantee']))
    expect(ids).not.toContain('event')
  })

  it('another business inherits nothing from this one', async () => {
    const other = fromWorker(tea)
    const plan = planFor(other, { layers: LAYERS, slots: { product: 2, service: 1 }, selection: { products: ['Green tea'], services: [] }, client: { website: 'https://tea.example/' } })
    const { state, ports } = recordingVideo()
    await applyDefaults(plan, ports)
    expect(state.form.businessName).toBe('Riverside Tea')
    expect(JSON.stringify(state)).not.toMatch(/riverside\.example|SPRING20|plumb/i)
    expect(state.imported.every((i) => /tea\.example/.test(other.assets.find((a) => a.id === i.assetId)!.sourceUrl))).toBe(true)
  })
})
