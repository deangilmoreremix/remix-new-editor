import { describe, it, expect, vi } from 'vitest'

vi.mock('../discoverAssets', () => ({ fetchPageWithFinalUrl: vi.fn(), fetchStylesheet: vi.fn(async () => null), fetchTextFile: vi.fn(async () => ({ status: 404, body: '' })) }))

import { fetchPageWithFinalUrl, fetchStylesheet } from '../discoverAssets'
import { extractContactFacts, looksLikeOffering, extractJsonLdFacts, pickSubpageLinks, extractPageFacts, inferTone, buildBrandProfile, crawlBrandSite, fontsFromCss, pickStylesheets } from '../brandKitCrawl'

const HOME = `<html><head><title>Acme Plumbing | Austin</title>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400&family=Lora" rel="stylesheet">
<style>body{font-family:'Poppins',sans-serif;color:#112233}</style></head>
<body><nav>
 <a href="/about-us">About</a><a href="/services/">Our services</a><a href="/reviews">Reviews</a>
 <a href="/blog/post-1">Blog</a><a href="/cart">Cart</a><a href="https://other.com/about">Elsewhere</a>
 <a href="mailto:a@b.com">Mail</a><a href="#top">Top</a><a href="/team">Meet the team</a><a href="/files/menu.pdf">Menu PDF</a>
</nav><h1>Acme Plumbing</h1><p>Friendly, family owned and trusted. Welcome! We love our community and care about every home.</p></body></html>`

const ABOUT = `<html><title>About</title><body><h1>Our story</h1><p>${'Acme has been a family business serving Austin with professional, reliable, expert plumbing for 20 years. '.repeat(3)}</p></body></html>`
const SERVICES = `<html><title>Services</title><body><h1>Services</h1><h2>Drain cleaning</h2><h2>Water heater repair</h2><h3>Contact us</h3><h2>Drain cleaning</h2></body></html>`
const REVIEWS = `<html><title>Reviews</title><body><blockquote>They fixed our leak the same day and the crew was spotless and polite. Highly recommend.<cite>Dana R.</cite></blockquote><div class="testimonial"><p>Short</p></div></body></html>`

describe('pickSubpageLinks', () => {
  it('keeps same-site content pages, one per kind, and skips cart/blog/files/mail/anchors/other sites', () => {
    const links = pickSubpageLinks(HOME, 'https://www.acme.com/')
    expect(links.map((l) => l.kind).sort()).toEqual(['about', 'reviews', 'services', 'team'].sort())
    expect(links.every((l) => l.url.startsWith('https://www.acme.com/'))).toBe(true)
    expect(links.find((l) => l.kind === 'about')!.url).toBe('https://www.acme.com/about-us')
  })
  it('treats www and bare host as the same site and respects the max', () => {
    expect(pickSubpageLinks(HOME.replace('/about-us', 'https://acme.com/about-us'), 'https://www.acme.com/', 2)).toHaveLength(2)
  })
  it('returns nothing for a bad base', () => {
    expect(pickSubpageLinks(HOME, 'not a url')).toEqual([])
  })
})

describe('page facts, tone and profile', () => {
  it('reads fonts from inline CSS and Google Fonts links', () => {
    const f = extractPageFacts(HOME, 'https://acme.com/', 'home')
    expect(f.fonts).toEqual(expect.arrayContaining(['Poppins', 'Lora']))
  })
  it('lists real headings only, once, and long testimonials only', () => {
    expect(extractPageFacts(SERVICES, 'https://acme.com/services', 'services').headings).toEqual(['Drain cleaning', 'Water heater repair'])
    expect(extractPageFacts(REVIEWS, 'https://acme.com/reviews', 'reviews').quotes).toHaveLength(1)
  })
  it('infers tone only with real signal', () => {
    expect(inferTone('short').toneOfVoice).toEqual([])
    const t = inferTone(`${'Friendly family welcome. We love our community. Professional, reliable and trusted experts. '.repeat(2)}`)
    expect(t.toneOfVoice).toEqual(expect.arrayContaining(['friendly', 'professional']))
    expect(t.brandPersonality.length).toBe(t.toneOfVoice.length)
  })
  it('merges pages into one profile and marks tone as inferred', () => {
    const p = buildBrandProfile([
      extractPageFacts(HOME, 'https://acme.com/', 'home'),
      extractPageFacts(ABOUT, 'https://acme.com/about-us', 'about'),
      extractPageFacts(SERVICES, 'https://acme.com/services', 'services'),
      extractPageFacts(REVIEWS, 'https://acme.com/reviews', 'reviews'),
    ])
    expect(p.fonts).toEqual(expect.arrayContaining(['Poppins', 'Lora']))
    expect(p.fonts).not.toContain('sans-serif')
    expect(p.offerings).toEqual(['Drain cleaning', 'Water heater repair'])
    expect(p.aboutText).toContain('family business')
    expect(p.testimonials[0]).toContain('same day')
    expect(p.toneOfVoice.length).toBeGreaterThan(0)
    expect(p.inferred).toContain('toneOfVoice')
    expect(p.pages).toHaveLength(4)
  })
})

describe('crawlBrandSite', () => {
  it('reads the home page and the sub pages it links to; null when home is unreadable', async () => {
    const pages: Record<string, string> = {
      'https://www.acme.com/': HOME, 'https://www.acme.com/about-us': ABOUT, 'https://www.acme.com/services/': SERVICES,
      'https://www.acme.com/reviews': REVIEWS,
    }
    vi.mocked(fetchPageWithFinalUrl).mockImplementation(async (u: string) => (pages[u] ? { html: pages[u], finalUrl: u } : null))
    const profile = await crawlBrandSite('https://www.acme.com/', Date.now() + 5000)
    expect(profile!.pages.map((p) => p.kind)).toEqual(expect.arrayContaining(['home', 'about', 'services', 'reviews']))
    expect(profile!.offerings).toContain('Drain cleaning')
    vi.mocked(fetchPageWithFinalUrl).mockResolvedValue(null)
    expect(await crawlBrandSite('https://down.example/', Date.now() + 5000)).toBeNull()
  })
})

// What went wrong on a real site (a bakery brand): menu and footer calls to action read as "offers",
// a mission statement read as a customer quote, and fonts sat in external stylesheets.
const REAL_WORLD = `<html><head><link rel="stylesheet" href="/themes/site.css"><link rel="stylesheet" href="https://cdn.example.net/more.css"><link rel="stylesheet" href="https://use.typekit.net/x.css"></head><body>
<header><nav><h2>Store Locator</h2></nav></header>
<main><h1>Shop</h1><h2>Bread flour</h2><h2>Baking mixes</h2><h3>Get in Touch</h3><h2>Download Our Recipe App</h2>
<blockquote>From farms to kitchens, we’re on a mission to restore nature and build a more equitable world for everyone.</blockquote>
<blockquote>We believe baking brings people together and makes every home a little warmer for the whole family.<cite>The Team</cite></blockquote>
<blockquote>The flour is consistently excellent and my sourdough has never risen better, thank you so much!<cite>Maria T.</cite></blockquote></main>
<footer><h3>Receive Recipes &amp; Special Offers</h3><h3>Our Social Communities</h3></footer></body></html>`

const OFFER_PAGE = `<html><body><main><h2>Social Media Management</h2><h2>Corporate Events</h2><h2>Water heater repair</h2>
<h2>My Account</h2><h2>Order Status</h2><h2>Industry Involvement</h2><h2>Our Sustainability Goals</h2><h2>Investor Relations</h2><h2>Wish List</h2></main></body></html>`

describe('offers and font names', () => {
  it('drops account, cart and corporate-section headings but keeps real services (even ones with words like Media or Events)', () => {
    expect(extractPageFacts(OFFER_PAGE, 'https://shop.example/services', 'services').headings)
      .toEqual(['Social Media Management', 'Corporate Events', 'Water heater repair'])
  })
  it('shows a lowercase code slug as a proper font name, and leaves real names alone', () => {
    expect(fontsFromCss('@font-face{font-family:brandon-grotesque} @font-face{font-family:"Para Supreme"} @font-face{font-family:open_sans_condensed} body{font-family:Playfair Display}'))
      .toEqual(['Brandon Grotesque', 'Para Supreme', 'Open Sans Condensed', 'Playfair Display'])
  })
})

describe('font names, generic and duplicate spellings', () => {
  it('never turns a generic family into a brand font (sans-serif must not become "Sans Serif")', () => {
    expect(fontsFromCss('body{font-family:sans-serif} h1{font-family:ui-sans-serif,system-ui} p{font-family:serif} code{font-family:monospace}')).toEqual([])
  })
  it('lists one font once however it is spelled, across stylesheets and the page', () => {
    expect(fontsFromCss('@font-face{font-family:brandon-grotesque} h1{font-family:"Brandon Grotesque",sans-serif}')).toEqual(['Brandon Grotesque'])
    const page = `<html><head><style>body{font-family:brandon-grotesque,sans-serif}</style></head><body><h1>Hi</h1></body></html>`
    const profile = buildBrandProfile([extractPageFacts(page, 'https://shop.example/', 'home')], ['Brandon Grotesque', 'Para Supreme'])
    expect(profile.fonts).toEqual(['Brandon Grotesque', 'Para Supreme'])
  })
})

describe('real-world cleanup', () => {
  it('lists only what is sold, not menu, footer or call-to-action headings', () => {
    expect(extractPageFacts(REAL_WORLD, 'https://shop.example/shop', 'products').headings).toEqual(['Bread flour', 'Baking mixes'])
  })
  it('keeps only attributed customer quotes, never the business talking about itself', () => {
    expect(extractPageFacts(REAL_WORLD, 'https://shop.example/', 'home').quotes).toEqual([
      'The flour is consistently excellent and my sourdough has never risen better, thank you so much!',
    ])
  })
  it('reads fonts from CSS: loaded @font-face first, then the most used, with generic and icon fonts left out', () => {
    const css = `@font-face{font-family:"Brand Serif";src:url(a.woff2)} @font-face{font-family:FontAwesome;src:url(b.woff)}
      body{font-family:"Open Sans",Arial,sans-serif} h1,h2{font-family:"Brand Serif",Georgia,serif} p{font-family:"Open Sans",sans-serif} .x{font-family:var(--f)}
      @import url("https://fonts.googleapis.com/css2?family=Lora:wght@400&display=swap");`
    expect(fontsFromCss(css)).toEqual(['Brand Serif', 'Lora', 'Open Sans'])
    expect(fontsFromCss('')).toEqual([])
  })
  it('picks the site\'s own stylesheets first and skips widget hosts, at most three', () => {
    const links = ['https://use.typekit.net/x.css', 'https://cdn.example.net/more.css', 'https://www.shop.example/a.css', 'https://shop.example/b.css', 'https://shop.example/c.css', 'https://shop.example/d.css']
    expect(pickStylesheets(links, 'https://shop.example/')).toEqual(['https://www.shop.example/a.css', 'https://shop.example/b.css', 'https://shop.example/c.css'])
    expect(pickStylesheets(links, 'not a url')).toEqual([])
  })
  it('puts the fonts found in stylesheets into the profile', async () => {
    vi.mocked(fetchPageWithFinalUrl).mockImplementation(async (u: string) => (u === 'https://shop.example/' ? { html: REAL_WORLD, finalUrl: u } : null))
    vi.mocked(fetchStylesheet).mockImplementation(async (u: string) => (u.endsWith('/themes/site.css') ? '@font-face{font-family:"Brand Serif"} body{font-family:"Open Sans",sans-serif}' : null))
    const profile = await crawlBrandSite('https://shop.example/', Date.now() + 5000)
    expect(profile!.fonts).toEqual(['Brand Serif', 'Open Sans'])
    expect(fetchStylesheet).toHaveBeenCalledWith('https://shop.example/themes/site.css', expect.any(Number))
  })
})


describe('extractJsonLdFacts', () => {
  const ld = (o: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(o)}</script></head><body></body></html>`
  it('reads offerings, reviews and organisation details from the site\'s own JSON-LD', () => {
    const f = extractJsonLdFacts(ld({ '@graph': [
      { '@type': 'Organization', name: 'Acme', telephone: '+1 512 555 0100', email: 'mailto:hi@acme.com', foundingDate: '2009-04-01',
        address: { streetAddress: '1 Main St', addressLocality: 'Austin', addressRegion: 'TX' },
        sameAs: ['https://www.instagram.com/acme', 'https://acme.com/blog', 'javascript:alert(1)'] },
      { '@type': 'Service', name: 'Drain cleaning' },
      { '@type': 'Product', name: 'Pipe kit', review: { '@type': 'Review', author: { name: 'Sam' }, reviewBody: 'They fixed our leak in under an hour and cleaned up after.' } },
    ] }))
    expect(f.offerings).toEqual(['Drain cleaning', 'Pipe kit'])
    expect(f.testimonials[0]).toMatch(/fixed our leak.*— Sam/)
    expect(f.org).toEqual({ socials: ['https://www.instagram.com/acme'], phone: '+1 512 555 0100', email: 'hi@acme.com', address: '1 Main St, Austin, TX', foundedYear: '2009' })
  })
  it('ignores invalid JSON-LD and business self-talk', () => {
    expect(extractJsonLdFacts('<script type="application/ld+json">{nope</script>').offerings).toEqual([])
    const f = extractJsonLdFacts(ld({ '@type': 'Review', reviewBody: 'We believe in doing the best job for every customer.' }))
    expect(f.testimonials).toEqual([])
  })
  it('flows into the profile', () => {
    const page = ld({ '@type': 'Organization', sameAs: ['https://x.com/acme'], telephone: '123' })
    const profile = buildBrandProfile([extractPageFacts(page, 'https://acme.com/', 'home')])
    expect(profile.org.socials).toEqual(['https://x.com/acme'])
    expect(profile.org.phone).toBe('123')
  })
})

describe('framework data images', () => {
  it('reads images a Next.js page keeps in __NEXT_DATA__', () => {
    const html = `<html><body><div id="__next"></div><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { hero: { src: 'https://cdn.acme.com/hero-photo.jpg' } } })}</script></body></html>`
    const facts = extractPageFacts(html, 'https://acme.com/', 'home')
    expect(facts.images).toContain('https://cdn.acme.com/hero-photo.jpg')
  })
})

describe('looksLikeOffering', () => {
  it('keeps names of products and services', () => {
    for (const ok of ['Drain cleaning', 'Water heater repair', 'Mailchimp Email and SMS Marketing Platform', 'Sourdough loaf', 'Wool Runners', 'Outdoor', 'Living room', 'Meerkat and Prairie Dog exhibit', 'Website design & hosting']) expect(looksLikeOffering(ok)).toBe(true)
  })
  it('drops cart and error messages, sentences, claims, questions and plan tiers', () => {
    for (const bad of ['Added to Cart', 'Uh-Oh, Nothing To See Here!', 'The same core features are included with every package', 'A stable, well-run company is part of the deal, too',
      'Risk-free, cancel anytime, no long-term lock-in', 'A big boost for bootstrappers & small businesses', 'Save 15% on the ultimate expert-assisted platform for growth',
      'Standard', 'Premium', 'Why choose us?', 'Basecamp eliminates the Hassle Tax', 'I have pricing questions…', 'Here are your results', 'Work with a trusted industry leader', 'Customize plans & offers', 'Lookup Safety Recalls & Service Campaigns', 'Important Takata Airbag Recall Information', 'Guest Services', 'Parking lot', 'Main Gate', 'FAQs', 'Free shipping on all orders', 'Page not found', '']) expect(looksLikeOffering(bad), bad).toBe(false)
  })
  it('is applied to the profile', () => {
    const page = { url: 'https://s.com/shop', kind: 'products' as const, title: '', headings: ['Wool Runners', 'Added to Cart', 'Standard'], quotes: [], text: '', images: [], fonts: [], styleLinks: [], ld: { offerings: ['Gift cards', 'Sign up for our newsletter'], testimonials: [], org: { socials: [], phone: '', email: '', address: '', foundedYear: '' } } }
    expect(buildBrandProfile([page]).offerings).toEqual(['Gift cards', 'Wool Runners'])
  })
})

describe('contact points and contact pages', () => {
  it('reads a phone number from a ContactPoint inside an Organization', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({ '@type': 'Organization', name: 'Ikea', contactPoint: { '@type': 'ContactPoint', telephone: '+1 888-888-4532', email: 'mailto:help@ikea.com' } })}</script>`
    const f = extractJsonLdFacts(html)
    expect(f.org.phone).toBe('+1 888-888-4532')
    expect(f.org.email).toBe('help@ikea.com')
  })
  it('follows a contact page link', () => {
    const links = pickSubpageLinks('<a href="/contact-us">Contact</a><a href="/about">About</a>', 'https://acme.com/')
    expect(links.map((l) => l.kind)).toEqual(expect.arrayContaining(['about', 'contact']))
  })
})

describe('extractContactFacts', () => {
  const html = `<footer><a href="tel:+1-512-555-0100">Call us</a><a href="mailto:Hello@acme.com?subject=Hi">Email</a>
    <address>1 Main St, Austin, TX 78701</address></footer>`
  it('reads phone, email and address from plain links and markup', () => {
    expect(extractContactFacts(html, 'https://www.acme.com/')).toEqual({ phone: '+1-512-555-0100', email: 'hello@acme.com', address: '1 Main St, Austin, TX 78701' })
  })
  it('ignores other domains, no-reply and image-like addresses, and short phone numbers', () => {
    const f = extractContactFacts('<a href="mailto:help@partner.com">x</a><a href="mailto:noreply@acme.com">y</a><a href="mailto:logo@2x.png">z</a><a href="tel:123">t</a>', 'https://acme.com/')
    expect(f).toEqual({})
  })
  it('reads microdata and flows into the profile when the JSON-LD said nothing', () => {
    const page = `<div itemprop="address"><span itemprop="streetAddress">9 Oak Ave</span><span itemprop="addressLocality">Dallas</span></div><span itemprop="telephone">214 555 0199</span>`
    const profile = buildBrandProfile([extractPageFacts(page, 'https://oak.com/', 'home')])
    expect(profile.org.phone).toBe('214 555 0199')
    expect(profile.org.address).toBe('9 Oak Ave, Dallas')
  })
})
