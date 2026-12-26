import { describe, expect, it } from 'vitest'
import { foundAssetCounts } from '../foundAssetCounts'

const found = (id: string, category: string, extra: Record<string, unknown> = {}) => ({ id, category, sourceUrl: `https://x/${id}.png`, previewUrl: `https://x/${id}.png`, rejected: false, ...extra }) as never
const lib = (over: Record<string, unknown> = {}) => ({ logos: [], primaryLogo: null, products: [], brandReferences: [], ...over }) as never
const asset = (id: string) => ({ id, url: `https://x/${id}.png` }) as never

describe('Simple step 1: what was found for the video', () => {
  it('counts discovered logos and photos still in the review list', () => {
    expect(foundAssetCounts({ discovered: [found('l', 'logo'), found('p1', 'service'), found('p2', 'product')], library: lib() })).toEqual({ logos: 1, photos: 2, logoSource: 'discovered' })
  })
  it('a logo the discovery already imported into the library is still a found logo (this said "No logo found yet")', () => {
    const r = foundAssetCounts({ discovered: [], library: lib({ primaryLogo: asset('imported'), logos: [asset('imported')], products: [asset('prod')], brandReferences: [asset('b1'), asset('b2')] }) })
    expect(r).toEqual({ logos: 1, photos: 3, logoSource: 'library' })
  })
  it('the same logo in the review list and the library counts once', () => {
    const r = foundAssetCounts({ discovered: [found('same', 'logo', { previewUrl: 'https://x/same.png' })], library: lib({ primaryLogo: asset('same') }) })
    expect(r.logos).toBe(1)
  })
  it('the logo the website research found counts when nothing else holds one', () => {
    expect(foundAssetCounts({ discovered: [], library: lib(), researchLogoUrl: 'https://x/research.png' })).toEqual({ logos: 1, photos: 0, logoSource: 'research' })
  })
  it('rejected discoveries are not counted; nothing at all is a true zero', () => {
    expect(foundAssetCounts({ discovered: [found('l', 'logo', { rejected: true })], library: lib() })).toEqual({ logos: 0, photos: 0, logoSource: null })
  })
})
