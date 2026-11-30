// @vitest-environment node
/**
 * HTML entities in text read from a homepage must be decoded: a site titled "Beans &amp; Shops" is the
 * business "Beans & Shops", not a name with a literal "&amp;" in it (that name was shown in the wizard and
 * drawn into the rendered video).
 *
 * Same isolation as researchProviderVideo.test.ts: DNS is mocked so the SSRF gate passes and axios serves
 * an inline homepage.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockResolve4 = vi.hoisted(() => vi.fn())
const mockResolve6 = vi.hoisted(() => vi.fn())

vi.mock('node:dns', async (importOriginal) => {
  const actual = (await importOriginal()) as typeof import('dns') & { default: { promises: { resolve4: typeof import('dns').promises.resolve4; resolve6: typeof import('dns').promises.resolve6 } } }
  const promises = { ...actual.default.promises, resolve4: mockResolve4, resolve6: mockResolve6 }
  return { ...actual, default: { ...actual.default, promises } }
})

import axios from 'axios'
import { decodeHtmlAttribute, decodeHtmlText, researchBusiness } from '../researchProvider'

describe('decodeHtmlText', () => {
  it('decodes named, decimal and hex entities', () => {
    expect(decodeHtmlText('Craft Coffee Beans Online &amp; In Shops')).toBe('Craft Coffee Beans Online & In Shops')
    expect(decodeHtmlText('Joe&#39;s &quot;Best&quot; Pizza')).toBe('Joe\'s "Best" Pizza')
    expect(decodeHtmlText('Caf&#xE9; &lt;Nord&gt;')).toBe('Café <Nord>')
  })

  it('leaves text without entities unchanged', () => {
    expect(decodeHtmlText('Plain Title | Austin')).toBe('Plain Title | Austin')
    expect(decodeHtmlText('')).toBe('')
  })

  it('decodes an ampersand only once', () => {
    // "&amp;amp;" is the literal text "&amp;" on the page, so one decode gives "&amp;", not "&".
    expect(decodeHtmlText('A &amp;amp; B')).toBe('A &amp; B')
  })

  it('keeps only text: markup in the value is dropped, never kept', () => {
    expect(decodeHtmlText('Hi &amp; <b>there</b><script>alert(1)</script>')).not.toMatch(/<|>/)
  })
})

describe('decodeHtmlAttribute', () => {
  it('decodes &amp; and the other entities that end in a semicolon', () => {
    expect(decodeHtmlAttribute('https://cdn.example.com/logo.png?v=1&amp;w=600')).toBe('https://cdn.example.com/logo.png?v=1&w=600')
    expect(decodeHtmlAttribute('Fresh &quot;local&quot; beans &#39;n&#39; more')).toBe('Fresh "local" beans \'n\' more')
  })

  it('keeps a legacy entity name without its semicolon, as a browser does inside an attribute', () => {
    // In text "&copy=1" would become "©=1"; in an attribute it stays as written.
    expect(decodeHtmlAttribute('https://cdn.example.com/logo.png?v=1&copy=1')).toBe('https://cdn.example.com/logo.png?v=1&copy=1')
  })

  it('leaves a value without an ampersand unchanged', () => {
    expect(decodeHtmlAttribute('https://cdn.example.com/logo.png')).toBe('https://cdn.example.com/logo.png')
    expect(decodeHtmlAttribute('')).toBe('')
  })
})

describe('researchBusiness entity handling', () => {
  beforeEach(() => {
    mockResolve4.mockReset()
    mockResolve6.mockReset()
    mockResolve4.mockResolvedValue(['8.8.8.8'])
    mockResolve6.mockResolvedValue([])
    vi.restoreAllMocks()
  })
  afterEach(() => vi.restoreAllMocks())

  function serve(html: string) {
    vi.spyOn(axios, 'get').mockResolvedValue({
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
      data: html,
    } as any)
  }

  it('decodes the title and description', async () => {
    serve(
      '<html><head><title>Craft Coffee Beans Online &amp; In Shops</title>' +
        '<meta name="description" content="Fresh beans &amp; cold brew, shop &quot;local&quot;">' +
        '</head><body></body></html>',
    )
    const result = await researchBusiness('https://example.com')
    expect(result.title).toBe('Craft Coffee Beans Online & In Shops')
    expect(result.description).toBe('Fresh beans & cold brew, shop "local"')
  })

  it('decodes an ampersand inside the og:image URL', async () => {
    serve(
      '<html><head><title>t</title>' +
        '<meta property="og:image" content="https://cdn.example.com/logo.png?v=1&amp;w=600">' +
        '</head><body></body></html>',
    )
    const result = await researchBusiness('https://example.com')
    expect(result.logoUrl).toBe('https://cdn.example.com/logo.png?v=1&w=600')
  })

  it('does not mis-decode a legacy entity name inside an og:image query string', async () => {
    serve(
      '<html><head><title>t</title>' +
        '<meta property="og:image" content="https://cdn.example.com/logo.png?v=1&copy=1&amp;w=2">' +
        '</head><body></body></html>',
    )
    const result = await researchBusiness('https://example.com')
    expect(result.logoUrl).toBe('https://cdn.example.com/logo.png?v=1&copy=1&w=2')
  })

  it('leaves a plain title alone', async () => {
    serve('<html><head><title>Acme Plumbing | Austin</title></head><body></body></html>')
    const result = await researchBusiness('https://example.com')
    expect(result.title).toBe('Acme Plumbing | Austin')
  })
})
