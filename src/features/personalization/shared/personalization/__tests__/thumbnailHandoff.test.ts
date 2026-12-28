import { describe, expect, it } from 'vitest'
import { thumbnailHandoff, savedAssetUrls } from '../thumbnailHandoff'

const asset = (url: string, uploadedUrl?: string) => ({ url, uploadedUrl }) as never

describe('Personalization Modal to thumbnail designer handoff', () => {
  it('carries the business profile and its own approved logo and photos', () => {
    const h = thumbnailHandoff(
      { id: 'client-1', businessName: 'Nair Dental', website: 'https://nairdental.com', offer: 'Free exam', callToAction: 'Book now', ctaHeadline: 'Smile more', industry: 'dental', location: 'Austin', brandColors: { primary: '#0e7490', accent: '#f59e0b' } } as never,
      { primaryLogo: asset('blob:local', 'https://cdn.example/logo.png'), products: [asset('https://cdn.example/p1.jpg'), asset('data:image/png;base64,AAAA')] } as never,
    )
    expect(h.personalization).toEqual({ businessName: 'Nair Dental', website: 'https://nairdental.com', industry: 'dental', location: 'Austin', offer: 'Free exam', cta: 'Book now', headline: 'Smile more', brandColor: '#0e7490', accentColor: '#f59e0b', logoUrl: 'https://cdn.example/logo.png', productUrls: ['https://cdn.example/p1.jpg'] })
    expect(h.headline).toBe('Smile more')
    expect(h.contactId).toBe('client-1')
  })
  it('leaves out what the profile does not have and pictures the designer cannot load', () => {
    const h = thumbnailHandoff({ businessName: '', name: '' } as never, { primaryLogo: asset('blob:only-in-this-browser'), products: [] } as never)
    expect(h.personalization).toEqual({})
    expect(h.headline).toBe('')
  })
  it('does not repeat the call to action as the headline and ignores a bad colour', () => {
    const h = thumbnailHandoff({ businessName: 'A', callToAction: 'Book now', ctaHeadline: 'Book now', brandColors: { primary: 'red' } } as never)
    expect(h.personalization).toEqual({ businessName: 'A', cta: 'Book now' })
    expect(h.headline).toBe('')
  })
  it('passes only the selected client\'s own assets, not a logo the job kept from another client', () => {
    const assets = { primaryLogo: asset('https://cdn.example/clientA-logo.png'), products: [asset('https://cdn.example/clientB-p1.jpg'), asset('https://cdn.example/clientA-p2.jpg')] } as never
    const ownedByB = savedAssetUrls({ logos: [], primaryLogo: null, products: [asset('https://cdn.example/clientB-p1.jpg')] })
    const h = thumbnailHandoff({ businessName: 'B' } as never, assets, ownedByB)
    expect(h.personalization).toEqual({ businessName: 'B', productUrls: ['https://cdn.example/clientB-p1.jpg'] })
    // no saved client selected: the job's own assets are passed as they are
    expect(thumbnailHandoff({ businessName: 'B' } as never, assets, null).personalization.logoUrl).toBe('https://cdn.example/clientA-logo.png')
  })
  it('handles no profile at all', () => { expect(thumbnailHandoff(null).personalization).toEqual({}) })
})
