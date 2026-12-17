import { describe, expect, it, vi } from 'vitest'
import { ScanError, cityOf, deepScanSite, factsFromProfile, fitQuote, fromQuick, picturesFromProfile, recommendAssets, type ScannedPicture } from '../siteScan'

const H = 'https://nair.example'
const profile = () => ({
  website: `${H}/`,
  assets: [
    { url: `${H}/chair.jpg`, category: 'product', sourceUrl: `${H}/products`, relevanceScore: 0.9, qualityScore: 0.7, altText: 'Dental chair', method: 'html' },
    { url: `${H}/team.jpg`, category: 'team', sourceUrl: `${H}/about`, relevanceScore: 0.5, qualityScore: 0.5, method: 'html' },
    { url: `${H}/front.jpg`, category: 'storefront', sourceUrl: `${H}/`, relevanceScore: 0.8, qualityScore: 0.8 },
    { url: `${H}/logo.png`, category: 'brand', sourceUrl: `${H}/`, isSiteLogo: true, relevanceScore: 1, qualityScore: 0.9 },
    { url: 'javascript:alert(1)', category: 'product', sourceUrl: `${H}/x` },
    { url: `${H}/junk.jpg`, category: 'irrelevant', sourceUrl: `${H}/x` },
    { url: `${H}/chair.jpg`, category: 'product', sourceUrl: `${H}/products` },
  ],
  brand: {
    logos: [{ value: { url: `${H}/logo.svg` }, sourceUrl: `${H}/`, method: 'meta' }, { value: { url: `${H}/logo.png` }, sourceUrl: `${H}/`, method: 'meta' }],
    colors: [{ value: '#0B5FA5', sourceUrl: `${H}/` }, { value: 'red', sourceUrl: `${H}/` }, { value: '#0b5fa5', sourceUrl: `${H}/` }, { value: '#F4A300', sourceUrl: `${H}/` }],
    messaging: [{ value: { kind: 'slogan', text: 'Gentle care' }, sourceUrl: `${H}/`, method: 'meta' }, { value: { kind: 'headline', text: 'A calmer dentist visit' }, sourceUrl: `${H}/`, method: 'html' }],
  },
  offers: [{ value: { title: 'Free first consult' }, sourceUrl: `${H}/offers`, method: 'html' }],
  locations: [{ value: { address: '12 Main St, Austin, TX 78701' }, sourceUrl: `${H}/contact`, method: 'jsonld' }],
  testimonials: [{ value: { quote: 'Best dentist I have had. Truly gentle and kind to my kids as well, every single visit.', attribution: 'Priya S.' }, sourceUrl: `${H}/reviews`, method: 'html' }],
})

describe('pictures from a deep scan', () => {
  const list = picturesFromProfile(profile())
  it('lists each safe, labelled picture once, best match first, with the page it came from', () => {
    expect(list.map((p) => p.url)).toEqual([`${H}/logo.png`, `${H}/chair.jpg`, `${H}/front.jpg`, `${H}/team.jpg`, `${H}/logo.svg`])
    const chair = list.find((p) => p.url.endsWith('chair.jpg'))!
    expect(chair).toMatchObject({ sourcePage: `${H}/products`, label: 'Product picture', method: 'html', suggestedRole: 'product', altText: 'Dental chair' })
    expect(chair.score).toBeCloseTo(0.8)
  })
  it('drops unsafe addresses and pictures the scan called irrelevant', () => {
    expect(list.some((p) => /javascript|junk/.test(p.url))).toBe(false)
  })
  it('treats the site logo as a logo whatever its category, and suggests roles from the category', () => {
    expect(list.find((p) => p.url.endsWith('logo.png'))).toMatchObject({ kind: 'logo', suggestedRole: 'logo' })
    expect(list.find((p) => p.url.endsWith('team.jpg'))?.suggestedRole).toBe('team')
    expect(list.find((p) => p.url.endsWith('front.jpg'))?.suggestedRole).toBe('storefront')
  })
  it('copes with a profile that has nothing in it', () => { expect(picturesFromProfile(null)).toEqual([]); expect(picturesFromProfile({})).toEqual([]) })
})

describe('facts from a deep scan', () => {
  const f = factsFromProfile(profile())
  it('reads the headline, offer and location with the page each came from', () => {
    expect(f.headline).toEqual({ text: 'A calmer dentist visit', sourceUrl: `${H}/`, method: 'html' })
    expect(f.offer).toMatchObject({ text: 'Free first consult', sourceUrl: `${H}/offers` })
    expect(f.location).toMatchObject({ text: 'Austin, TX', sourceUrl: `${H}/contact` })
  })
  it('keeps a review with its attribution and page, and lists real brand colours once', () => {
    expect(f.testimonial).toMatchObject({ attribution: 'Priya S.', sourceUrl: `${H}/reviews` })
    expect(f.colors).toEqual(['#0b5fa5', '#f4a300'])
  })
  it('invents nothing when the scan read nothing', () => { expect(factsFromProfile({})).toEqual({ colors: [] }) })
  it('shortens an address to a city without making one up', () => {
    expect(cityOf('12 Main St, Austin, TX 78701')).toBe('Austin, TX')
    expect(cityOf('Austin, TX 78701')).toBe('TX')
    expect(cityOf('Downtown')).toBe('Downtown')
    expect(cityOf('')).toBe('')
  })
})

describe('a review in a headline', () => {
  it('is used whole when it fits, else only a complete sentence that fits, never cut', () => {
    expect(fitQuote('Gentle and kind.')).toBe('Gentle and kind.')
    expect(fitQuote('Gentle and kind to my kids as well, every single visit is calm and easy. Best dentist I have had.')).toBe('Gentle and kind to my kids as well, every single visit is calm and easy.')
    expect(fitQuote('Best dentist I have had. Truly gentle and kind to my kids as well, and every single visit is calm.')).toBe('Best dentist I have had.')
    expect(fitQuote('A very long first sentence that keeps going and going well past the ninety character limit for a thumbnail headline. Short.')).toBe('')
    expect(fitQuote('')).toBe('')
  })
})

describe('deep scan', () => {
  const body = { result: { discovered_assets: [], pages_crawled: 12 } }
  it('runs the existing research service at depth "deep" and follows the job', async () => {
    const client = {
      start: vi.fn(async () => ({ ok: true, jobId: 'j1', immediate: null })),
      follow: vi.fn(async (_id: string, o: { onUpdate: (u: unknown) => void }) => { o.onUpdate({ status: 'running', pagesCrawled: 3 }); return { state: 'complete', body } }),
    }
    const status = vi.fn()
    const r = await deepScanSite('nair.example', { client: client as never, onStatus: status })
    expect(client.start).toHaveBeenCalledWith(expect.objectContaining({ website: 'https://nair.example/', depth: 'deep' }))
    expect(r.depth).toBe('deep'); expect(r.pictures).toEqual([]); expect(status).toHaveBeenCalledWith('Reading the website… 3 pages')
  })
  it('says so when the service only ran its quick read', async () => {
    const client = { start: async () => ({ ok: true, jobId: 'j', immediate: body }), follow: vi.fn() }
    const r = await deepScanSite('nair.example', { client: client as never })
    expect(r.degraded).toMatch(/deep scan was not available/i)
    expect(client.follow).not.toHaveBeenCalled()
  })
  it('turns a refusal, a timeout and a failure into messages fit to show', async () => {
    await expect(deepScanSite('nair.example', { client: { start: async () => ({ ok: false, error: 'too many requests, try again shortly' }) } as never })).rejects.toThrow(/could not start: too many requests/)
    await expect(deepScanSite('nair.example', { client: { start: async () => ({ ok: true, jobId: 'j' }), follow: async () => ({ state: 'resumable' }) } as never })).rejects.toThrow(/taking longer/)
    await expect(deepScanSite('nair.example', { client: { start: async () => ({ ok: true, jobId: 'j' }), follow: async () => ({ state: 'failed', error: 'blocked by robots' }) } as never })).rejects.toThrow(/blocked by robots/)
    await expect(deepScanSite('nair.example', { client: { start: async () => ({ ok: true, jobId: 'j' }), follow: async () => ({ state: 'cancelled' }) } as never })).rejects.toThrow('Search cancelled.')
    await expect(deepScanSite('nope', { client: {} as never })).rejects.toBeInstanceOf(ScanError)
  })
})

describe('suggesting pictures', () => {
  const pic = (url: string, role: ScannedPicture['suggestedRole'], score?: number): ScannedPicture => ({ url, kind: 'other', sourcePage: '', label: role ? `${role} label` : '', method: '', suggestedRole: role, ...(score !== undefined ? { score } : {}) })
  const slotRoles = { logoUrl: 'logo', 'photo:product': 'product', 'photo:team': 'team' } as const
  const base = { filled: new Set<string>(), rejected: new Set<string>(), roles: {}, slotRoles }
  it('offers the best match for each empty slot, once each', () => {
    const r = recommendAssets([pic('a', 'logo', 0.4), pic('b', 'logo', 0.9), pic('c', 'product', 0.5)], base)
    expect(r.logoUrl.picture.url).toBe('b'); expect(r['photo:product'].picture.url).toBe('c'); expect(r['photo:team']).toBeUndefined()
    expect(r.logoUrl.reason).toMatch(/90% match/)
  })
  it('skips filled slots and hidden pictures, and puts an approved picture first', () => {
    const r = recommendAssets([pic('a', 'logo', 0.4), pic('b', 'logo', 0.9), pic('c', 'product')], { ...base, filled: new Set(['photo:product']), rejected: new Set(['b']) })
    expect(r.logoUrl.picture.url).toBe('a'); expect(r['photo:product']).toBeUndefined()
    const approved = recommendAssets([pic('a', 'logo', 0.4), pic('z', null)], { ...base, roles: { z: 'logo' } })
    expect(approved.logoUrl.picture.url).toBe('z'); expect(approved.logoUrl.reason).toMatch(/approved/i)
  })
  it('does not let one picture fill two spots', () => {
    const r = recommendAssets([pic('only', 'logo')], { ...base, slotRoles: { logoUrl: 'logo', other: 'logo' } })
    expect(Object.keys(r)).toEqual(['logoUrl'])
  })
  it('puts the quick search in the same shape', () => {
    const q = fromQuick([{ url: 'https://x/a.png', kind: 'logo' }, { url: 'https://x/b.png', kind: 'other' }], 'x.com')
    expect(q[0]).toMatchObject({ suggestedRole: 'logo', sourcePage: 'https://x.com/' }); expect(q[1].suggestedRole).toBeNull()
  })
})
