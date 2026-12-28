import { describe, expect, it } from 'vitest'
import { extractSiteContent, mergeSiteContent, siteContentIsEmpty } from '../siteContent'

const URL_ = 'https://shop.example.com/'
const HTML = `<html><head><title>Joe's Barbershop - Haircuts in Town</title>
<link rel="alternate" type="application/rss+xml" title="News" href="/feed.xml">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[
 {"@type":"Service","name":"Classic Haircut","offers":{"@type":"Offer","price":"35","priceCurrency":"USD"}},
 {"@type":"Review","reviewBody":"Best haircut I have had in years, friendly staff.","author":{"@type":"Person","name":"Ana P."},"reviewRating":{"@type":"Rating","ratingValue":5}},
 {"@type":"FAQPage","mainEntity":[{"@type":"Question","name":"Do you take walk-ins?","acceptedAnswer":{"@type":"Answer","text":"<p>Yes, every day until 5pm.</p>"}}]}]}</script></head>
<body><h1>The sharpest cuts in town</h1><h2>Our services</h2><ul><li>Beard trim</li><li>Hot towel shave</li></ul>
<p>20% off your first visit this month</p>
<ul><li>Kids cut .... $20</li><li>Beard trim - $15</li></ul>
<a href="/book">Book now</a><a href="tel:+15551234567">Call us today</a><button>Get a free quote</button><a href="/privacy">Privacy</a>
<blockquote class="testimonial"><p>They always make me look sharp and the shop is spotless every time.</p><cite>- Marcus</cite></blockquote>
<details><summary>Do you sell gift cards?</summary>Yes, in store and online.</details>
<h3>Is parking available?</h3><p>Free parking behind the shop.</p>
<a href="/blog/summer-hair-trends">Summer hair trends for men</a><a href="/blog">Blog</a></body></html>`

describe('extractSiteContent', () => {
  const c = extractSiteContent(HTML, URL_)
  it('reads json-ld services with prices and text-level price rows', () => {
    const haircut = c.products.find((p) => p.name === 'Classic Haircut')
    expect(haircut).toMatchObject({ kind: 'service', price: '35 USD', method: 'json-ld' })
    expect(c.products.find((p) => p.name.startsWith('Kids cut'))).toMatchObject({ price: '$20', method: 'page-text' })
    expect(c.products.some((p) => p.name === 'Hot towel shave' && p.kind === 'service')).toBe(true)
  })
  it('finds offers, CTAs and headlines with their source page', () => {
    expect(c.offers.map((o) => o.text)).toContain('20% off your first visit this month')
    const ctas = c.ctas.map((x) => x.text)
    expect(ctas).toEqual(expect.arrayContaining(['Book now', 'Call us today', 'Get a free quote']))
    expect(ctas).not.toContain('Privacy')
    expect(c.headlines[0].text).toContain("Joe's Barbershop")
    expect(c.headlines.every((h) => h.sourceUrl === URL_)).toBe(true)
  })
  it('finds testimonials, FAQs, blog posts and feeds', () => {
    expect(c.testimonials.map((t) => t.author)).toEqual(expect.arrayContaining(['Ana P.', 'Marcus']))
    expect(c.faqs.map((f) => f.question)).toEqual(expect.arrayContaining(['Do you take walk-ins?', 'Do you sell gift cards?', 'Is parking available?']))
    expect(c.faqs.find((f) => f.question === 'Do you take walk-ins?')?.answer).toBe('Yes, every day until 5pm.')
    expect(c.blogLinks).toEqual([{ text: 'Summer hair trends for men', href: 'https://shop.example.com/blog/summer-hair-trends', sourceUrl: URL_ }])
    expect(c.feedLinks[0]).toMatchObject({ href: 'https://shop.example.com/feed.xml', type: 'rss' })
  })
  it('tolerates malformed json-ld and empty pages', () => {
    const e = extractSiteContent('<script type="application/ld+json">{bad</script><p>hello</p>', URL_)
    expect(siteContentIsEmpty(e)).toBe(true)
  })
  it('merges pages, de-duplicates and keeps structured items first', () => {
    const m = mergeSiteContent([c, c])
    expect(m.ctas.length).toBe(c.ctas.length)
    expect(m.products[0].method).toBe('json-ld')
  })
})
