import { describe, it, expect } from 'vitest'
import { rankAssets, logoChoices, contrast, readableText, brandColors, backgroundOptions, brandCard, fitHeadline, thumbnailInputs, PITCHES } from '../../research/recommend.js'
import { normalizeBeam, normalizeEnrichment, mergeProfiles } from '../../research/profile.js'
import { BEAM_CONTRACT, ENRICHMENT, NOW } from './fixtures'

const site = 'https://acme-plumbing.example'
const asset = (id: string, category: string, extra = {}) => ({ id, url: `${site}/i/${id}.jpg`, sourceUrl: `${site}/`, category, method: 'm', discoveredAt: 't', altText: '', ...extra })
const profile = () => {
  const p = mergeProfiles(normalizeEnrichment({ ...ENRICHMENT, website: `${site}/`, pagesVisited: [`${site}/`, `${site}/offers`, `${site}/services`] } as never), normalizeBeam(BEAM_CONTRACT, { website: `${site}/` }))
  p.assets = [asset('logo1', 'logo', { qualityScore: 0.9, isSiteLogo: true }), asset('logo2', 'logo', { qualityScore: 0.6 }), asset('prod1', 'product', { qualityScore: 0.8 }), asset('prod2', 'product', { qualityScore: 0.4 }), asset('shop', 'storefront', { qualityScore: 0.7 }), asset('van', 'branded_vehicle', { qualityScore: 0.5 })]
  return p
}

describe('asset recommendations', () => {
  it('ranks by fit to the pitch, then quality, and says why', () => {
    const r = rankAssets(profile().assets, { pitch: 'product' })
    expect(r.map((a: { id: string }) => a.id).slice(0, 2)).toEqual(['prod1', 'prod2'])
    expect(r[0]).toMatchObject({ recommended: true, chosenByUser: false, sizeChecked: false })
    expect(r[0].reasons).toEqual(expect.arrayContaining(['Shows the product for a product pitch', 'Good image quality']))
    expect(r.find((a: { id: string }) => a.id === 'logo1')!.reasons[0]).toMatch(/Not a product image/)
  })
  it('lets the user’s own pick win, and never offers a rejected asset again', () => {
    const p = profile()
    const r = rankAssets(p.assets, { pitch: 'product', manual: 'logo2', rejected: [p.assets[2].url] })
    expect(r[0]).toMatchObject({ id: 'logo2', chosenByUser: true, recommended: false })
    expect(r[0].reasons[0]).toBe('Your choice')
    expect(r.some((a: { id: string }) => a.id === 'prod1')).toBe(false)
    expect(r.filter((a: { recommended: boolean }) => a.recommended)).toHaveLength(0)
  })
  it('does not recommend something that does not fit at all, and handles no assets', () => {
    expect(rankAssets([asset('x', 'logo', { qualityScore: 0 })], { pitch: 'location' })[0].recommended).toBe(false)
    expect(rankAssets([], {})).toEqual([]); expect(rankAssets(undefined as never, {})).toEqual([])
    expect(PITCHES).toEqual(['product', 'service', 'location', 'brand', 'team'])
  })
})

describe('logos and colours', () => {
  it('puts the site’s own logo first, keeps alternatives, and keeps the user’s selection', () => {
    const l = logoChoices(profile())
    expect(l.map((x: { url: string }) => x.url)).toEqual([`${site}/i/logo1.jpg`, `${site}/i/logo2.jpg`, `${site}/img/logo-dark.png`])
    expect(l[0].recommended).toBe(true)
    const kept = logoChoices(profile(), { selected: `${site}/img/logo-dark.png` })
    expect(kept.find((x: { selected: boolean }) => x.selected)!.url).toBe(`${site}/img/logo-dark.png`); expect(kept.some((x: { recommended: boolean }) => x.recommended)).toBe(false)
    expect(logoChoices(profile(), { rejected: [`${site}/i/logo1.jpg`] })[0].url).toBe(`${site}/i/logo2.jpg`)
  })
  it('computes contrast, picks readable text, and lets a typed colour win', () => {
    expect(contrast('#000000', '#ffffff')).toBe(21)
    expect(readableText('#0a5cff')).toBe('#ffffff'); expect(readableText('#ffee00')).toBe('#000000')
    const c = brandColors(profile())
    expect(c).toMatchObject({ primary: '#0a5cff', source: 'website', text: '#ffffff' }); expect(c.contrast).toBeGreaterThanOrEqual(4.5)
    expect(brandColors(profile(), { manual: '#FFEE00' })).toMatchObject({ primary: '#ffee00', source: 'you', text: '#000000' })
    expect(brandColors(null as never)).toMatchObject({ primary: '', text: '' })
  })
})

describe('background options', () => {
  it('always offers the homepage and sourced pages, and recommends one for the pitch with a reason', () => {
    const o = backgroundOptions(profile(), { pitch: 'product', now: NOW })
    expect(o[0]).toMatchObject({ id: 'home', kind: 'homepage', url: `${site}/` })
    expect(o.find((x: { kind: string }) => x.kind === 'product-page')).toMatchObject({ url: `${site}/products/heater`, reason: 'A page for something they sell' })
    expect(o.find((x: { recommended: boolean }) => x.recommended)).toMatchObject({ kind: 'product-page' })
    expect(o.some((x: { kind: string }) => x.kind === 'location-image')).toBe(true)
  })
  it('warns on an offer page, drops an expired offer, and keeps the user’s choice over the recommendation', () => {
    const p = profile()
    expect(backgroundOptions(p, { now: NOW }).find((x: { kind: string }) => x.kind === 'offer-page')!.warning).toMatch(/still running/)
    p.offers = p.offers.map((x: { value: object }) => ({ ...x, value: { ...x.value, expiresAt: '2026-11-01T00:00:00.000Z' } }))
    expect(backgroundOptions(p, { now: NOW }).filter((x: { kind: string }) => x.kind === 'offer-page').map((x: { url: string }) => x.url)).toEqual([`${site}/offers`]) // only the page found on the site, not the expired offer’s source
    const mine = backgroundOptions(profile(), { pitch: 'product', manual: 'home', now: NOW })
    expect(mine.find((x: { chosenByUser: boolean }) => x.chosenByUser)).toMatchObject({ id: 'home' }); expect(mine.some((x: { recommended: boolean }) => x.recommended)).toBe(false)
  })
  it('makes the brand card in the browser with no AI, readable text, and a logo kept in proportion', () => {
    const card = brandCard({ name: 'Acme <b>Plumbing</b>', logoUrl: `${site}/i/logo1.jpg`, colors: brandColors(profile()), message: 'Fixed right' })
    expect(card).toMatchObject({ kind: 'brand-card', ai: false, text: '#ffffff', name: 'Acme Plumbing', logo: { fit: 'contain' } })
    expect(brandCard({ name: 'X', logoUrl: 'javascript:alert(1)', colors: null as never }).logo).toBeNull()
    expect(backgroundOptions({ ...profile(), assets: [], brand: { ...profile().brand, logos: [] } }, {}).find((x: { id: string }) => x.id === 'brand-card')!.warning).toMatch(/name only/)
  })
})

describe('thumbnail inputs', () => {
  it('fits long names without overflow and shortens at a word', () => {
    expect(fitHeadline('Acme')).toEqual({ text: 'Acme', size: 64, shortened: false })
    const long = fitHeadline('The International Association of Very Long Plumbing and Heating Contractors Ltd', { maxChars: 40 })
    expect(long.shortened).toBe(true); expect(long.text.length).toBeLessThanOrEqual(40); expect(long.text.endsWith('…')).toBe(true); expect(long.text).not.toMatch(/\s…$/)
  })
  it('uses the approved logo, colour and image for the right contact, with fallbacks that say so', () => {
    const t = thumbnailInputs({ id: '7', company: 'Acme Plumbing' }, { overrides: {}, approved: {}, rejectedAssets: [] }, profile(), { pitch: 'product' })
    expect(t).toMatchObject({ contactId: '7', name: 'Acme Plumbing', logo: { url: `${site}/i/logo1.jpg` }, image: { assetId: 'prod1' }, colors: { primary: '#0a5cff' } })
    expect(t.notes).toEqual([])
    const bare = thumbnailInputs({ id: '8', company: 'Z' }, { overrides: {}, approved: {}, rejectedAssets: [] }, { ...profile(), assets: [], brand: { ...profile().brand, logos: [] } })
    expect(bare.logo).toBeNull(); expect(bare.image).toBeNull(); expect(bare.notes).toEqual(expect.arrayContaining([expect.stringMatching(/No logo/), expect.stringMatching(/No suitable image/)]))
    const rej = thumbnailInputs({ id: '9', company: 'A' }, { overrides: {}, approved: {}, rejectedAssets: [`${site}/i/prod1.jpg`] }, profile(), { pitch: 'product' })
    expect(rej.image!.assetId).toBe('prod2')
  })
})
