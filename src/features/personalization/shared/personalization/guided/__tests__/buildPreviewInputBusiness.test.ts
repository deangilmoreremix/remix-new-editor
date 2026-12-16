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
