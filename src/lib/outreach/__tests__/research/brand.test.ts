import { describe, expect, it } from 'vitest'
import { brandDetails, fontStack, suggestTone, testimonialId, withPermission } from '../../research/brand.js'
import { normalizeBeam } from '../../research/profile.js'
import { BEAM_CONTRACT } from './fixtures'

const profile = normalizeBeam(BEAM_CONTRACT as never, { website: 'https://acme-plumbing.example' } as never)

describe('brand details (VO-B04 to B08, B10, P04)', () => {
  it('shows colours with their source, marks guesses, and lets a typed colour win', () => {
    const d = brandDetails(profile, undefined)
    expect(d.colors.primary).toBe('#0a5cff'); expect(d.colors.source).toBe('website'); expect(d.colors.text).toMatch(/^#/)
    const typed = brandDetails(profile, { overrides: { color: '#ff0000' } } as never)
    expect(typed.colors.primary).toBe('#ff0000'); expect(typed.colors.source).toBe('you')
  })
  it('reads the slogan with its page, and a typed slogan replaces it and is marked as yours', () => {
    const d = brandDetails(profile, undefined)
    expect(d.slogan?.text).toBe('Fixed right, first time'); expect(d.slogan?.by).toBe('website'); expect(d.slogan?.sourceUrl).toMatch(/^https:/)
    const mine = brandDetails(profile, { overrides: { slogan: 'Plumbing, sorted' } } as never)
    expect(mine.slogan).toEqual({ text: 'Plumbing, sorted', by: 'you' })
  })
  it('invents nothing when there is no profile', () => {
    const d = brandDetails(null, undefined)
    expect(d.slogan).toBeNull(); expect(d.description).toBeNull(); expect(d.socials).toEqual([]); expect(d.testimonials).toEqual([]); expect(d.fonts).toEqual([]); expect(d.tone).toBeNull()
  })
  it('keeps one safe link per social network', () => {
    const d = brandDetails(profile, undefined)
    expect(d.socials.map((s: { network: string }) => s.network)).toContain('facebook')
    for (const s of d.socials) expect(s.url).toMatch(/^https:/)
  })
  it('a font name can never break out of the font stack', () => {
    expect(fontStack('Inter')).toMatch(/^"Inter", system-ui/)
    expect(fontStack('Inter; background:url(x)')).not.toContain('url'); expect(fontStack('"><script>')).toBe(fontStack(''))
    expect(brandDetails(profile, undefined).fonts[0].stack).toContain('sans-serif')
  })
  it('a testimonial is unusable until permission is recorded for that exact quote', () => {
    const d = brandDetails(profile, undefined)
    expect(d.testimonials.length).toBeGreaterThan(0); expect(d.testimonials.every((t: { usable: boolean }) => !t.usable)).toBe(true)
    const id = d.testimonials[0].id
    const granted = brandDetails(profile, { approved: { testimonialPermission: withPermission({}, id, true) } } as never)
    expect(granted.testimonials[0].usable).toBe(true)
    const other = brandDetails(profile, { approved: { testimonialPermission: withPermission({}, 'someone-elses', true) } } as never)
    expect(other.testimonials[0].usable).toBe(false)
    expect(withPermission({ [id]: true }, id, false)).toEqual({})
    expect(testimonialId({ value: { quote: 'a' }, sourceUrl: 'u' })).not.toBe(testimonialId({ value: { quote: 'b' }, sourceUrl: 'u' }))
  })
  it('suggests a tone only when two words agree, labels it inferred, and a typed tone wins', () => {
    expect(suggestTone('A family business, friendly and local since 1980')).toMatchObject({ id: 'friendly', inferred: true })
    expect(suggestTone('Plumbing services')).toBeNull(); expect(suggestTone('')).toBeNull()
    expect(brandDetails(profile, { overrides: { tone: 'Warm and funny' } } as never).tone).toMatchObject({ label: 'Warm and funny', inferred: false, by: 'you' })
  })
})
