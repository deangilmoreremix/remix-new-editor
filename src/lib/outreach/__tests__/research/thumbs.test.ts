import { describe, expect, it } from 'vitest'
import { thumbExtras, styleKey } from '../../research/thumbs.js'
import { thumbSettings } from '../../thumbnail.js'

const base = thumbSettings({})

describe('per-prospect thumbnail styling (VO-T02, T04, T05)', () => {
  it('changes nothing unless the user chose something', () => {
    const x = thumbExtras({ overrides: {}, approved: {} } as never, base)
    expect(x).toEqual({ settings: base, image: '', styled: false })
    expect(thumbExtras(undefined, base).styled).toBe(false)
  })
  it('a chosen colour sets the banner and picks readable text, without changing the shared settings', () => {
    const dark = thumbExtras({ overrides: { color: '#0A5CFF' } } as never, base)
    expect(dark.settings.bannerColor).toBe('#0a5cff'); expect(dark.settings.textColor).toBe('#ffffff')
    const light = thumbExtras({ overrides: { color: '#ffee00' } } as never, base)
    expect(light.settings.textColor).toBe('#000000')
    expect(base.bannerColor).toBe('#000000') // the shared object was not mutated
  })
  it('rejects a colour or picture that is not a plain hex colour or an https address', () => {
    const x = thumbExtras({ overrides: { color: 'red; background:url(x)', thumbImage: 'javascript:alert(1)' } } as never, base)
    expect(x).toEqual({ settings: base, image: '', styled: false })
    expect(thumbExtras({ overrides: { thumbImage: 'http://a.example/p.jpg' } } as never, base).image).toBe('')
    expect(thumbExtras({ overrides: { thumbImage: 'https://a.example/p.jpg' } } as never, base).image).toBe('https://a.example/p.jpg')
  })
  it('two prospects share a rendered thumbnail only when their styling matches', () => {
    const a = thumbExtras({ overrides: { color: '#0a5cff' } } as never, base); const b = thumbExtras({ overrides: {} } as never, base)
    expect(styleKey(a)).not.toBe(styleKey(b)); expect(styleKey(b)).toBe(styleKey(thumbExtras(undefined, base)))
  })
})
