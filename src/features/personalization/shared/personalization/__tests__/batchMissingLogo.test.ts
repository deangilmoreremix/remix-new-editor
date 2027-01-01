import { describe, it, expect } from 'vitest'
import { prepareRecipientInput } from '../localAI/batch/overlayVideoBatch'
import { profileFromLead } from '../registry/variableRegistry'
import { createDefaultPreviewSettings } from '../preview/presets'
import type { PreviewInputProps } from '../preview/types'

const tpl = (logoUrl: string | null): PreviewInputProps => ({
  videoUrl: null, posterUrl: null, isImageSource: false, audioUrl: null,
  settings: createDefaultPreviewSettings({ showEndCard: true }),
  brand: { businessName: '', headline: 'Fast repairs', offer: '', cta: 'Call now', phone: '', website: '', logoUrl, productUrl: null, serviceUrl: null, tagline: '' } as PreviewInputProps['brand'],
})
const rec = (id: string, name: string) => ({ id, profile: profileFromLead({ businessName: name }) })

describe('batch: a recipient without a logo', () => {
  it('prepares a normal input: no logo url, the other layers keep their own text and positions, nothing throws', () => {
    const withLogo = prepareRecipientInput(tpl('https://x.test/logo.png'), rec('a', 'Zed Plumbing'))
    const without = prepareRecipientInput(tpl(null), rec('b', 'Pine Dental'))
    expect(without.inputProps.brand.logoUrl).toBeNull()
    expect(without.inputProps.brand.businessName).toBe('Pine Dental')
    // Same layers, same order; only the logo picture differs.
    expect(without.inputProps.settings.layers.map((l) => l.id)).toEqual(withLogo.inputProps.settings.layers.map((l) => l.id))
    for (const l of without.inputProps.settings.layers) expect(Number.isFinite(l.x) && Number.isFinite(l.y)).toBe(true)
  })
  it('a per-recipient override (mediaFor) can clear the template logo for one recipient only', () => {
    const t = tpl('https://x.test/logo.png')
    const opts = { mediaFor: (r: { id: string }) => (r.id === 'b' ? { logoUrl: null } : {}) }
    expect(prepareRecipientInput(t, rec('a', 'Zed'), opts).inputProps.brand.logoUrl).toBe('https://x.test/logo.png')
    expect(prepareRecipientInput(t, rec('b', 'Pine'), opts).inputProps.brand.logoUrl).toBeNull()
    expect(t.brand.logoUrl).toBe('https://x.test/logo.png')
  })
})
