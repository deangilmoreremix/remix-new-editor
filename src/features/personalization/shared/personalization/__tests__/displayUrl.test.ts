import { describe, expect, it } from 'vitest'
import { displayHost, displayUrl } from '../displayUrl'

describe('displayUrl', () => {
  it('drops tracking parameters, www and the scheme', () => {
    expect(displayUrl('https://www.kreindler.com/?gad_source=1&gclid=abc123&utm_source=g')).toBe('kreindler.com')
  })
  it('keeps a short path and trims a long one', () => {
    expect(displayUrl('https://example.com/services/')).toBe('example.com/services')
    expect(displayUrl('https://example.com/a/very/long/path/that/keeps/going/on', 20)).toBe('example.com/a/very/long/path/t…')
  })
  it('accepts a bare host and returns text it cannot parse without its query', () => {
    expect(displayUrl('bella.example')).toBe('bella.example')
    expect(displayUrl('')).toBe('')
    expect(displayUrl(null)).toBe('')
  })
  it('displayHost is the host only', () => {
    expect(displayHost('https://www.bella.example/menu?x=1')).toBe('bella.example')
  })
})
