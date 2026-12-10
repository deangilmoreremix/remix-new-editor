// @vitest-environment node
/** The free brand scan keeps the whole palette and reads Tailwind-style colours (`rgb(r g b / var(--tw-bg-opacity))`). */
import { describe, it, expect } from 'vitest'
import { sanitizeDemoDiscoveryPayload } from '../demoDiscovery'
import { extractBrandColors } from '../pageSignals'

const base = { url: 'https://example.com/', title: 'x', description: null, logo: null, assets: [] }

describe('free discovery palette', () => {
  it('keeps up to six well-formed palette colours, lower-cased and de-duplicated', () => {
    const p = sanitizeDemoDiscoveryPayload({
      ...base,
      brandColors: { primary: '#D9FF00', accent: '#1d3557', palette: ['#D9FF00', '#1d3557', 'nope', '#2a9d8f', '#2a9d8f', '#f4a261', '#264653', '#111111', '#222222'] },
    })
    expect(p?.brandColors).toEqual({ primary: '#d9ff00', accent: '#1d3557', palette: ['#d9ff00', '#1d3557', '#2a9d8f', '#f4a261', '#264653', '#111111'] })
  })
  it('still accepts an older cached entry with only primary and accent', () => {
    expect(sanitizeDemoDiscoveryPayload({ ...base, brandColors: { primary: '#d9ff00' } })?.brandColors).toEqual({ primary: '#d9ff00' })
  })
})

describe('Tailwind colours with a variable alpha', () => {
  it('finds a brand colour written as rgb(r g b / var(--tw-bg-opacity))', () => {
    const css = ['.bg-primary{--tw-bg-opacity:1;background-color:rgb(217 255 0/var(--tw-bg-opacity))}',
      '.btn{background-color:rgb(217 255 0 / var(--tw-bg-opacity))}', '.link{color:rgb(217 255 0/var(--tw-text-opacity))}']
    const colors = extractBrandColors('<html><head><meta name="theme-color" content="#000000"></head></html>', [css.join('\n')])
    expect(colors.primary).toBe('#d9ff00')
  })
})
