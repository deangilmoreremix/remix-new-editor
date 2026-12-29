import { describe, expect, it } from 'vitest'
import { buildPreviewInput } from '../buildPreviewInput'
import { createDefaultPreviewSettings } from '../../preview/presets'

const build = (clientForm: Record<string, unknown>) =>
  buildPreviewInput({ source: null, previewSettings: createDefaultPreviewSettings(), previewVideo: null, clientForm: clientForm as never, assets: {} as never })

describe('buildPreviewInput business fields', () => {
  it('the default call to action reads the website the way a person does', () => {
    expect(build({ businessName: 'Acme', website: 'https://www.acme.com/book?utm_source=x&gclid=1' }).brand.cta).toBe('Visit acme.com/book')
  })
  it('falls back to a real phone number, never a value with no digits, and never junk', () => {
    expect(build({ businessName: 'Acme', phone: '+44 20 7946 0958' }).brand.cta).toBe('Call +44 20 7946 0958')
    expect(build({ businessName: 'Acme', phone: 'Call us', website: 'undefined' }).brand.cta).toBe('')
  })
  it('the customer\'s own CTA wins; raw placeholders and junk in the name are not carried into the brand', () => {
    expect(build({ businessName: 'Acme', callToAction: 'Book now', website: 'acme.com' }).brand.cta).toBe('Book now')
    expect(build({ businessName: '{{company}}' }).brand.businessName).toBe('')
    expect(build({ businessName: 'Acme   Roofing ' }).brand.businessName).toBe('Acme Roofing')
  })
})

describe('buildPreviewInput image sources', () => {
  const imageSource = { mediaType: 'image', sourceMedia: '/media/photo.jpg', poster: '/media/photo.jpg' }
  const run = (source: unknown, previewVideo: unknown = null) =>
    buildPreviewInput({ source: source as never, previewSettings: createDefaultPreviewSettings(), previewVideo: previewVideo as never, clientForm: { businessName: 'Acme' } as never, assets: {} as never })
  it('never feeds a still picture to the video player: it is drawn through its poster', () => {
    const input = run(imageSource)
    expect(input.videoUrl).toBeNull()
    expect(input.isImageSource).toBe(true)
    expect(input.posterUrl).toBe('/media/photo.jpg')
  })
  it('Step 2 auto-selecting the still as the preview video does not turn it into footage', () => {
    expect(run(imageSource, { url: '/media/photo.jpg', kind: 'source' }).videoUrl).toBeNull()
  })
  it('a video made from the picture (recast) still plays', () => {
    expect(run(imageSource, { url: '/media/made.mp4' }).videoUrl).toBe('/media/made.mp4')
  })
  it('a video source keeps its footage', () => {
    expect(run({ mediaType: 'video', sourceMedia: '/media/clip.mp4' }).videoUrl).toBe('/media/clip.mp4')
  })
})
