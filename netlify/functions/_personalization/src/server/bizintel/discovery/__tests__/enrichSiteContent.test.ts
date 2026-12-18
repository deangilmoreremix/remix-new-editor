import { describe, expect, it } from 'vitest'
import { enrichBusinessWebsite } from '../../../businessEnrichment/enrich'
import { DomainThrottle } from '../../../businessEnrichment/throttle'

describe('enrich-business surfaces site content', () => {
  it('adds siteContent from the pages it visited, and respects robots', async () => {
    const pages: Record<string, string> = {
      'https://shop.example.com/robots.txt': 'User-agent: *\nAllow: /',
      'https://shop.example.com/': '<h1>Fresh bread daily</h1><a href="/contact">Contact</a><a href="/order">Order online</a><p>Free delivery on orders over $30 this week</p><ul><li>Sourdough loaf - $8</li></ul>',
      'https://shop.example.com/contact': '<h2>Is there parking?</h2><p>Yes, free parking behind the shop.</p>',
    }
    const fetchPage = async (url: string) => ({ status: pages[url] ? 200 : 404, body: pages[url] ?? '', finalUrl: url, contentType: 'text/html' })
    const out = await enrichBusinessWebsite('https://shop.example.com/', { fetchPage, throttle: new DomainThrottle({ sleep: async () => {} }), sleep: async () => {} })
    expect(out.siteContent?.offers.map((o) => o.text)).toContain('Free delivery on orders over $30 this week')
    expect(out.siteContent?.products[0]).toMatchObject({ name: 'Sourdough loaf', price: '$8' })
    expect(out.siteContent?.faqs[0].question).toBe('Is there parking?')
    expect(out.siteContent?.ctas.map((c) => c.text)).toContain('Order online')
  })
  it('adds nothing when robots disallow everything', async () => {
    const fetchPage = async (url: string) => ({ status: 200, body: url.endsWith('robots.txt') ? 'User-agent: *\nDisallow: /' : '<h1>x</h1>', finalUrl: url, contentType: 'text/html' })
    const out = await enrichBusinessWebsite('https://shop.example.com/', { fetchPage, throttle: new DomainThrottle({ sleep: async () => {} }) })
    expect(out.siteContent).toBeUndefined(); expect(out.pagesVisited).toEqual([])
  })
})
