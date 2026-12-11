import { describe, expect, it } from 'vitest'
import { businessPreviewInput, clientFormForBusiness, layerForBusiness, libraryForBusiness } from '../businessPreview'
import type { PreviewLayer } from '../preview/types'
import type { BusinessPrep, SlotChoice, SlotKey } from '../bulkPrep'

const slot = (key: SlotKey, url: string | null): SlotChoice => ({
  key, label: key, required: false, alternatives: [], confidence: null, fromReview: false,
  pick: url ? { refId: `r-${key}`, url, sourcePage: 'https://a.test/p', label: `${key} photo`, reasons: [], category: 'product' } : null,
})
const prep = (slots: SlotChoice[]): BusinessPrep => ({ host: 'a.test', strategy: 'best_product', slots, presenterCandidates: [], status: 'ready_for_review', statusWhy: '', signature: 's', missing: [], lowConfidence: [], photosFound: slots.length })

describe('libraryForBusiness', () => {
  it('uses only this business\'s own photos, in slot order', () => {
    const lib = libraryForBusiness(prep([slot('logo', 'https://a.test/logo.png'), slot('product-1', 'https://a.test/p1.jpg'), slot('product-2', null), slot('service', 'https://a.test/s.jpg')]))
    expect(lib.primaryLogo?.url).toBe('https://a.test/logo.png')
    expect(lib.products.map((p) => p.url)).toEqual(['https://a.test/p1.jpg', 'https://a.test/s.jpg'])
    expect(lib.identities).toEqual([])
    expect(lib.primaryIdentity).toBeNull()
  })
  it('leaves a slot empty rather than borrowing', () => {
    const lib = libraryForBusiness(prep([slot('logo', null)]))
    expect(lib.primaryLogo).toBeNull()
    expect(lib.logos).toEqual([])
    expect(lib.products).toEqual([])
  })
  it('handles a business with no plan at all', () => {
    const lib = libraryForBusiness(null)
    expect(lib.products).toEqual([])
    expect(lib.firstFrame).toBeNull()
  })
  it('keeps opening and closing frames', () => {
    const lib = libraryForBusiness(prep([slot('opening', 'https://a.test/o.jpg'), slot('closing', 'https://a.test/c.jpg')]))
    expect(lib.firstFrame?.url).toBe('https://a.test/o.jpg')
    expect(lib.lastFrame?.url).toBe('https://a.test/c.jpg')
  })
})

describe('clientFormForBusiness', () => {
  it('takes text only from the plan, falling back to the name', () => {
    const form = clientFormForBusiness({ name: 'Bella', website: 'bella.test', headline: 'Authentic dining', cta: 'Reserve', offer: '', phone: '555', product: 'Pizza' } as never, 'x')
    expect(form).toMatchObject({ businessName: 'Bella', website: 'bella.test', ctaHeadline: 'Authentic dining', callToAction: 'Reserve', phone: '555', productService: 'Pizza', offer: '' })
    expect(clientFormForBusiness(null, 'Fallback Co').businessName).toBe('Fallback Co')
    expect(clientFormForBusiness(null, 'Fallback Co').phone).toBe('')
  })
})

describe('layerForBusiness', () => {
  const layer = (over: Partial<PreviewLayer>): PreviewLayer => ({ id: 'x', kind: 'logo', visible: true, x: 0.1, y: 0.2, scale: 1.5, animation: 'none', animationDelay: 0, startFrame: 0, opacity: 1, ...over } as PreviewLayer)

  it('removes a picture the project set by hand, so the previous customer\'s image never shows', () => {
    const l = layerForBusiness(layer({ kind: 'productImage', imageUrl: 'https://other.test/theirs.jpg', imageUrls: ['https://other.test/a.jpg'] }))
    expect(l.imageUrl).toBeUndefined()
    expect(l.imageUrls).toBeUndefined()
  })
  it('removes the text of text layers and of designs, including design slot text', () => {
    for (const kind of ['headline', 'offer', 'cta', 'tagline', 'businessName', 'design'] as const) {
      const l = layerForBusiness(layer({ kind, text: 'Their words', textSlotOverrides: { a: 'Their slot' } }))
      expect(l.text).toBeUndefined()
      expect(l.textSlotOverrides).toBeUndefined()
    }
  })
  it('keeps position, size, animation and visibility so the video looks as chosen', () => {
    const l = layerForBusiness(layer({ kind: 'logo', imageUrl: 'https://other.test/x.png' }))
    expect([l.x, l.y, l.scale, l.visible, l.animation]).toEqual([0.1, 0.2, 1.5, true, 'none'])
  })
  it('does not change the layer it was given', () => {
    const original = layer({ kind: 'logo', imageUrl: 'https://other.test/x.png' })
    layerForBusiness(original)
    expect(original.imageUrl).toBe('https://other.test/x.png')
  })
})


describe('businessPreviewInput', () => {
  const settings = {
    layout: 'centered', layers: [], brandColors: { primary: '#111', secondary: '#222', accent: '#333', text: '#fff' }, aspectRatio: '9:16', fps: 30, durationInFrames: 150,
    showEndCard: false, width: 1080, height: 1920, audio: null,
    captions: { enabled: true, style: {}, cues: [{ id: 'c1', startMs: 0, endMs: 1500, text: 'Hello from Bella Pizza' }] },
    libraryAnimations: [{ id: 'a1', blockId: 'lt-clean-bar', placement: 'overlay', title: 'Lower third', startFrame: 0, durationInFrames: 60, props: { t1: 'Bella Pizza', t2: 'Call 555-0101' } }],
  }

  it('leaves the project\'s own customer\'s caption words and lower-third text off another business\'s preview', () => {
    const input = businessPreviewInput({ source: null, previewSettings: settings as never, previewVideo: null }, null, null, 'Other Co')
    expect(input.settings.captions).toBeUndefined()
    expect(input.settings.libraryAnimations).toBeUndefined()
    expect(JSON.stringify(input)).not.toMatch(/Bella Pizza|555-0101/)
  })
  it('does not change the project settings it was given', () => {
    businessPreviewInput({ source: null, previewSettings: settings as never, previewVideo: null }, null, null, 'Other Co')
    expect(settings.captions.cues).toHaveLength(1)
    expect(settings.libraryAnimations).toHaveLength(1)
  })
})
