import { describe, expect, it } from 'vitest'
import { businessOverview } from '../businessOverview'
import { readBrandStyle } from '../brandStyle'
import { combineSameSite } from '../profileMerge'
import { sanitizeProfile } from '../savedProfile'
import type { BeamBusinessProfile } from '../beamProfileContent'

const S = 'https://tea.example/'
const profile: BeamBusinessProfile = {
  name: 'Riverside Tea', about_source_url: S,
  brand: { primary_color: '#8b272d', secondary_color: '#264638', accent_color: '#dfbf87', slogan: 'Leaves with a story', tagline: 'Slow tea, made well', heading_font: 'Playfair Display', body_font: 'Lato' },
}

describe('brand intelligence reaches the modal', () => {
  it('the overview lists the secondary colour with the others and shows a tagline that differs from the slogan', () => {
    const brand = businessOverview({ profile, assets: [] }).find((s) => s.id === 'brand')!
    expect(brand.rows.find((r) => r.label === 'Colors')?.value).toBe('#8b272d · #264638 · #dfbf87')
    expect(brand.rows.find((r) => r.label === 'Tagline (their words)')).toMatchObject({ value: 'Slow tea, made well', sourceUrl: S })
  })
  it('does not repeat a tagline that is the same words as the slogan', () => {
    const same = { ...profile, brand: { ...profile.brand, tagline: 'Leaves with a story' } }
    const brand = businessOverview({ profile: same, assets: [] }).find((s) => s.id === 'brand')!
    expect(brand.rows.some((r) => r.label.startsWith('Tagline'))).toBe(false)
  })
  it('the style reading counts the secondary colour', () => {
    const only = { name: 'x', brand: { secondary_color: '#264638' } } as BeamBusinessProfile
    expect(readBrandStyle(only)).not.toBeNull()
  })
  it('a second run for the same site keeps the secondary colour and tagline the first run found', () => {
    const first = { ...profile, website: 'https://tea.example', brand: { primary_color: '#8b272d', secondary_color: '#264638', tagline: 'Slow tea, made well' } } as BeamBusinessProfile
    const second = { ...profile, website: 'https://www.tea.example/', brand: { primary_color: '#8b272d', heading_font: 'Oswald' } } as BeamBusinessProfile
    const merged = combineSameSite(first, second)
    expect(merged?.brand).toMatchObject({ secondary_color: '#264638', tagline: 'Slow tea, made well', heading_font: 'Oswald' })
  })
  it('a saved profile keeps the new brand fields', () => {
    expect(sanitizeProfile(profile)?.brand).toMatchObject({ secondary_color: '#264638', tagline: 'Slow tea, made well' })
  })
})
