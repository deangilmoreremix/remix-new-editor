import { describe, it, expect, vi } from 'vitest'
import { gzipSync } from 'node:zlib'
import { parseRobots, robotsFromResponse } from '../robots'
import { DomainThrottle, parseRetryAfter } from '../throttle'
import { withRetry, CircuitBreaker, isTransientError } from '../retry'
import { extractFromHtml, isValidEmail, isRealTld, decodeCloudflareEmail, decodeTextObfuscation, classifySocialUrl, mergeEvidence } from '../extract'
import { pickContactPages, scoreContactLink } from '../contactPages'
import { parseSitemapXml, crawlSitemaps } from '../sitemap'
import { textRatio, fingerprintOf, selectResilient, findSimilar } from '../similarity'
import { enrichBusinessWebsite, type FetchedPage } from '../enrich'
import * as cheerio from 'cheerio'

describe('robots', () => {
  const txt = `User-agent: *\nDisallow: /private\nAllow: /private/ok\nDisallow: /*.pdf$\nCrawl-delay: 3\nSitemap: https://x.com/s.xml\nUser-agent: badbot\nDisallow: /`
  it('applies longest-match Allow/Disallow, wildcards, crawl-delay, sitemaps', () => {
    const r = parseRobots(txt)
    expect(r.isAllowed('/about')).toBe(true)
    expect(r.isAllowed('/private/x')).toBe(false)
    expect(r.isAllowed('/private/ok')).toBe(true)
    expect(r.isAllowed('/menu.pdf')).toBe(false)
    expect(r.crawlDelaySec).toBe(3)
    expect(r.sitemaps).toEqual(['https://x.com/s.xml'])
  })
  it('a specific group for our agent overrides *', () => {
    expect(parseRobots('User-agent: openhiggsboltbot\nDisallow: /\nUser-agent: *\nAllow: /').isAllowed('/a')).toBe(false)
  })
  it('status semantics: 4xx allow, 5xx/network disallow-all', () => {
    expect(robotsFromResponse(404, '').status).toBe('allow-all')
    expect(robotsFromResponse(503, '').isAllowed('/')).toBe(false)
    expect(robotsFromResponse(null, '').isAllowed('/')).toBe(false)
    expect(robotsFromResponse(200, 'User-agent: *\nDisallow: /').isAllowed('/')).toBe(false)
  })
  it('empty Disallow allows everything', () => { expect(parseRobots('User-agent: *\nDisallow:').isAllowed('/any')).toBe(true) })
})

describe('throttle', () => {
  it('doubles delay after a 429, honours Retry-After, enforces concurrency', async () => {
    let t = 0; const sleeps: number[] = []
    const th = new DomainThrottle({ minDelayMs: 100, now: () => t, sleep: async (ms) => { sleeps.push(ms); t += ms } })
    await th.run('a.com', async () => ({ status: 429, retryAfterMs: 2000 }))
    expect(th.delayFor('a.com')).toBeGreaterThanOrEqual(2000)
    await th.run('a.com', async () => ({ status: 200 }))
    expect(sleeps[0]).toBeGreaterThan(1000) // waited out the Retry-After
    th.setFloor('b.com', 5)
    expect(th.delayFor('b.com')).toBe(5000)
  })
  it('limits per-domain concurrency', async () => {
    const th = new DomainThrottle({ minDelayMs: 0, perDomainConcurrency: 2, sleep: async () => {} })
    let active = 0, peak = 0
    await Promise.all(Array.from({ length: 6 }, () => th.run('c.com', async () => { active++; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 5)); active--; return { status: 200 } })))
    expect(peak).toBeLessThanOrEqual(2)
  })
  it('parses Retry-After seconds and dates', () => {
    expect(parseRetryAfter('3')).toBe(3000)
    expect(parseRetryAfter(new Date(10_000).toUTCString(), 4_000)).toBe(6000)
    expect(parseRetryAfter('junk')).toBeNull()
  })
})

describe('retry + breaker', () => {
  it('retries transient errors with backoff then succeeds', async () => {
    let n = 0; const sleeps: number[] = []
    const r = await withRetry(async () => { if (++n < 3) throw Object.assign(new Error('x'), { response: { status: 503 } }); return 'ok' }, { sleep: async (m) => { sleeps.push(m) }, jitter: () => 0 })
    expect(r).toBe('ok'); expect(n).toBe(3); expect(sleeps[1]).toBeGreaterThan(sleeps[0])
  })
  it('does not retry permanent errors', async () => {
    let n = 0
    await expect(withRetry(async () => { n++; throw Object.assign(new Error('nf'), { response: { status: 404 } }) }, { sleep: async () => {} })).rejects.toThrow()
    expect(n).toBe(1)
    expect(isTransientError({ code: 'ENOTFOUND' })).toBe(false)
  })
  it('opens after the threshold and closes after cooldown', () => {
    let t = 0; const b = new CircuitBreaker(2, 1000, () => t)
    b.failure('h'); expect(b.isOpen('h')).toBe(false); b.failure('h'); expect(b.isOpen('h')).toBe(true)
    t = 1500; expect(b.isOpen('h')).toBe(false)
  })
})

describe('extract', () => {
  const html = `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"LocalBusiness","name":"Joe's","telephone":"+1 813-555-0100","email":"hello@joes.com","address":{"@type":"PostalAddress","streetAddress":"1 Main St","addressLocality":"Tampa","addressRegion":"FL","postalCode":"33601"},"sameAs":["https://www.facebook.com/joesplumbing"],"founder":{"@type":"Person","name":"Joe Rivera"}}</script></head>
  <body><footer><a href="mailto:info@joes.com?subject=Hi">Email</a><a href="tel:+18135550100">Call</a>
  <a href="https://instagram.com/joesplumbing/">IG</a><a href="https://www.facebook.com/sharer/sharer.php?u=x">share</a><a href="https://twitter.com/intent/tweet">t</a>
  <p>Sales: sales [at] joes [dot] com · (813) 555-0199</p><span class="__cf_email__" data-cfemail="${'4a' + [...'cf@joes.com'].map((c) => (c.charCodeAt(0) ^ 0x4a).toString(16).padStart(2, '0')).join('')}"></span></footer>
  <p>Not an email: logo@2x.png and user@example.com</p></body></html>`
  const ex = extractFromHtml(html, 'https://joes.com/contact')
  it('finds emails with method + source + confidence and decodes obfuscation', () => {
    const by = Object.fromEntries(ex.emails.map((e) => [e.value, e]))
    expect(by['info@joes.com']).toMatchObject({ method: 'mailto', sourceUrl: 'https://joes.com/contact' })
    expect(by['info@joes.com'].confidence).toBeGreaterThan(0.9)
    expect(by['hello@joes.com'].method).toBe('json-ld')
    expect(by['sales@joes.com'].method).toBe('obfuscated-decoded')
    expect(by['cf@joes.com'].method).toBe('obfuscated-decoded')
    expect(ex.emails.find((e) => /example\.com|\.png/.test(e.value))).toBeUndefined()
  })
  it('phones deduped by digits; socials exclude share links and homepages', () => {
    expect(ex.phones.map((p) => p.value.replace(/\D/g, '')).filter((d) => d.endsWith('5550100'))).toHaveLength(1)
    expect(ex.phones.some((p) => p.value.includes('555-0199') || p.value.includes('555 0199') || p.value.includes('555-0199'))).toBe(true)
    expect(ex.socials.facebook?.value).toBe('https://www.facebook.com/joesplumbing')
    expect(ex.socials.instagram?.value).toBe('https://instagram.com/joesplumbing')
    expect(ex.socials.x).toBeUndefined()
    expect(classifySocialUrl('https://facebook.com/')).toBeNull()
  })
  it('structured data: address + founder name from JSON-LD only', () => {
    expect(ex.addresses[0]).toMatchObject({ value: '1 Main St, Tampa, FL, 33601', method: 'json-ld' })
    expect(ex.contactNames.map((n) => n.value)).toEqual(['Joe Rivera'])
  })
  it('never invents: a page with no contact data yields nothing', () => {
    const e = extractFromHtml('<html><body><h1>Welcome</h1><p>We fix pipes.</p></body></html>', 'https://x.com')
    expect(e.emails).toEqual([]); expect(e.phones).toEqual([]); expect(e.contactNames).toEqual([]); expect(Object.keys(e.socials)).toEqual([])
  })
  it('helpers', () => {
    expect(decodeCloudflareEmail('zz')).toBeNull()
    expect(decodeTextObfuscation('a (at) b (dot) co')).toEqual(['a@b.co'])
    expect(decodeTextObfuscation('we are at the store')).toEqual([])
  })
  it('mergeEvidence keeps the best and boosts corroborated values', () => {
    const m = mergeEvidence([[{ value: 'A@x.com', sourceUrl: 'p1', confidence: 0.7, method: 'page-text' }], [{ value: 'a@x.com', sourceUrl: 'p2', confidence: 0.95, method: 'mailto' }]])
    expect(m).toHaveLength(1); expect(m[0]).toMatchObject({ method: 'mailto', confidence: 0.99 })
  })
})

describe('contact pages + sitemap', () => {
  it('ranks contact/about/team above blog/shop and stays on-site', () => {
    const urls = pickContactPages([
      { href: '/contact-us', text: 'Contact' }, { href: '/about', text: 'About' }, { href: '/blog/post', text: 'Blog' },
      { href: 'https://other.com/contact', text: 'Contact' }, { href: '/menu.pdf', text: 'Menu' }, { href: '/team', text: 'Our team' }, { href: '/shop/contact-lens', text: 'x' },
    ], 'https://joes.com/', 4)
    expect(urls).toEqual(['https://joes.com/contact-us', 'https://joes.com/about', 'https://joes.com/team'].sort((a, b) => urls.indexOf(a) - urls.indexOf(b)))
    expect(urls[0]).toBe('https://joes.com/contact-us')
    expect(scoreContactLink('https://j.com/blog/contact', '')).toBe(0)
  })
  it('parses index + urlset, gzip, honours caps', async () => {
    const urlset = (n: number) => `<urlset>${Array.from({ length: n }, (_, i) => `<url><loc>https://j.com/p${i}</loc></url>`).join('')}</urlset>`
    expect(parseSitemapXml('<sitemapindex><sitemap><loc>https://j.com/a.xml</loc></sitemap></sitemapindex>').kind).toBe('index')
    const files: Record<string, Buffer> = {
      'https://j.com/sitemap.xml': Buffer.from('<sitemapindex><sitemap><loc>https://j.com/a.xml.gz</loc></sitemap></sitemapindex>'),
      'https://j.com/a.xml.gz': gzipSync(urlset(10)),
    }
    const r = await crawlSitemaps(['https://j.com/sitemap.xml'], { fetchBytes: async (u) => files[u] ?? null, maxUrls: 4 })
    expect(r.urls).toHaveLength(4); expect(r.sitemapsFetched).toBe(2)
  })
  it('drops off-site sitemap entries', async () => {
    const r = await crawlSitemaps(['https://j.com/s.xml'], { fetchBytes: async () => Buffer.from('<urlset><url><loc>https://evil.com/x</loc></url><url><loc>https://j.com/ok</loc></url></urlset>'), sameSite: (u) => u.includes('j.com') })
    expect(r.urls).toEqual(['https://j.com/ok'])
  })
})

describe('similarity / resilient selection', () => {
  const before = cheerio.load('<div class="c"><a class="btn contact" id="c1" href="/contact">Contact us</a><span>x</span></div>')
  const fp = fingerprintOf(before, before('a').get(0))
  it('textRatio basics', () => { expect(textRatio('abc', 'abc')).toBe(1); expect(textRatio('abc', 'xyz')).toBe(0); expect(textRatio('contact', 'contacts')).toBeGreaterThan(0.9) })
  it('relocates a changed element via fingerprint, but not a weak guess', () => {
    const after = cheerio.load('<div class="c"><a class="btn contact-link" id="c1" href="/contact">Contact us</a><span>x</span></div>')
    const hit = selectResilient(after, ['a.contact'], { fingerprint: fp })
    expect(hit.matchedBy).toBe('similar'); expect(hit.score).toBeGreaterThanOrEqual(60)
    const unrelated = cheerio.load('<div><a class="zzz" href="/shop/widgets">Buy widgets now today</a></div>')
    expect(selectResilient(unrelated, ['a.contact'], { fingerprint: fp }).matchedBy).toBe('none')
    expect(selectResilient(before, ['a.nope', 'a.contact'], {}).matchedBy).toBe('selector')
  })
  it('findSimilar returns siblings of the same shape', () => {
    const $ = cheerio.load('<ul><li class="s"><a href="/1">1</a></li><li class="s"><a href="/2">2</a></li><li class="other-thing x"><a>3</a></li></ul>')
    expect(findSimilar($, $('li').get(0)!, 0.8)).toHaveLength(1)
  })
})

describe('review fixes', () => {
  it('keeps the Facebook profile.php id and drops other query noise', () => {
    expect(classifySocialUrl('https://www.facebook.com/profile.php?id=100012345678&ref=x')?.url).toBe('https://www.facebook.com/profile.php?id=100012345678')
    expect(classifySocialUrl('https://www.facebook.com/joes?utm_source=a')?.url).toBe('https://www.facebook.com/joes')
  })
  it('robots Crawl-delay stays a minimum: fast responses cannot speed the domain past it', async () => {
    let t = 0; const sleeps: number[] = []
    const th = new DomainThrottle({ minDelayMs: 100, now: () => t, sleep: async (ms) => { sleeps.push(ms); t += ms } })
    await th.run('a.com', async () => ({ status: 200 }))
    th.setFloor('a.com', 5)
    for (let i = 0; i < 4; i++) await th.run('a.com', async () => ({ status: 200 }))
    expect(th.delayFor('a.com')).toBeGreaterThanOrEqual(5000)
    expect(sleeps.every((s) => s >= 4000)).toBe(true) // the very first request after setFloor already waited
  })
  it('a deadline abort cancels a throttle wait instead of sleeping through it', async () => {
    const th = new DomainThrottle({ minDelayMs: 100 })
    await th.run('b.com', async () => ({ status: 429, retryAfterMs: 120_000 }))
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 20)
    const t0 = Date.now()
    await expect(th.run('b.com', async () => ({ status: 200 }), ctl.signal)).rejects.toThrow(/abort/)
    expect(Date.now() - t0).toBeLessThan(1000)
  })
  it('resolves contact links against the redirected homepage and does not trip the breaker on an abort', async () => {
    const pages: Record<string, { body: string; finalUrl?: string }> = {
      'https://r.com/robots.txt': { body: '' },
      'https://r.com/': { body: '<body><a href="contact">Contact</a></body>', finalUrl: 'https://r.com/en/' },
      'https://r.com/en/contact': { body: '<body><a href="mailto:hi@r.com">m</a></body>' },
    }
    const calls: string[] = []
    const fetchPage = async (u: string): Promise<FetchedPage> => { calls.push(u); const p = pages[u] ?? { body: '' }; return { status: pages[u] ? 200 : 404, body: p.body, finalUrl: p.finalUrl ?? u, contentType: 'text/html' } }
    const r = await enrichBusinessWebsite('https://r.com/', { fetchPage, sleep: async () => {}, fetchBytes: async () => null })
    expect(calls).toContain('https://r.com/en/contact')
    expect(r.emails[0]?.value).toBe('hi@r.com')
  })
})

describe('enrichBusinessWebsite (offline orchestration)', () => {
  const site = (pages: Record<string, { status?: number; body: string; ct?: string }>) => {
    const calls: string[] = []
    const fetchPage = async (url: string): Promise<FetchedPage> => {
      calls.push(url)
      const p = pages[url] ?? { status: 404, body: '' }
      return { status: p.status ?? 200, body: p.body, finalUrl: url, contentType: p.ct ?? 'text/html' }
    }
    return { calls, fetchPage }
  }
  const noSleep = async () => {}
  const home = '<html><body><a href="/contact">Contact</a><a href="/private/admin">Admin</a><p>Hi</p></body></html>'

  it('visits homepage + contact page, merges evidence with sources, never fetches robots-disallowed paths', async () => {
    const s = site({
      'https://joes.com/robots.txt': { body: 'User-agent: *\nDisallow: /private' },
      'https://joes.com/': { body: home },
      'https://joes.com/contact': { body: '<body><a href="mailto:info@joes.com">e</a><a href="tel:8135550100">c</a></body>' },
    })
    const r = await enrichBusinessWebsite('https://joes.com/', { fetchPage: s.fetchPage, sleep: noSleep, fetchBytes: async () => null })
    expect(r.emails[0]).toMatchObject({ value: 'info@joes.com', sourceUrl: 'https://joes.com/contact', method: 'mailto' })
    expect(r.phones).toHaveLength(1)
    expect(s.calls).not.toContain('https://joes.com/private/admin')
    expect(r.robots.status).toBe('rules')
  })
  it('robots Disallow: / → nothing is fetched and the result says why', async () => {
    const s = site({ 'https://x.com/robots.txt': { body: 'User-agent: *\nDisallow: /' }, 'https://x.com/': { body: home } })
    const r = await enrichBusinessWebsite('https://x.com', { fetchPage: s.fetchPage, sleep: noSleep })
    expect(s.calls).toEqual(['https://x.com/robots.txt'])
    expect(r.emails).toEqual([]); expect(r.notes.join(' ')).toMatch(/robots/)
  })
  it('robots 5xx is treated as disallow-all (conservative)', async () => {
    const s = site({ 'https://x.com/robots.txt': { status: 503, body: '' }, 'https://x.com/': { body: home } })
    const r = await enrichBusinessWebsite('https://x.com', { fetchPage: s.fetchPage, sleep: noSleep })
    expect(r.robots.status).toBe('disallow-all'); expect(s.calls).toHaveLength(1)
  })
  it('falls back to the sitemap to find a contact page when the homepage has no links', async () => {
    const s = site({
      'https://j.com/robots.txt': { body: 'Sitemap: https://j.com/sm.xml' },
      'https://j.com/': { body: '<body><p>JS-light page</p></body>' },
      'https://j.com/contact-us': { body: '<body><a href="mailto:hi@j.com">m</a></body>' },
    })
    const r = await enrichBusinessWebsite('https://j.com', {
      fetchPage: s.fetchPage, sleep: noSleep,
      fetchBytes: async (u) => (u === 'https://j.com/sm.xml' ? Buffer.from('<urlset><url><loc>https://j.com/contact-us</loc></url><url><loc>https://j.com/blog/x</loc></url></urlset>') : null),
    })
    expect(r.emails[0]?.value).toBe('hi@j.com')
  })
  it('retries a 503 page and reports a persistent failure without throwing', async () => {
    let hits = 0
    const fetchPage = async (url: string): Promise<FetchedPage> => {
      if (url.endsWith('robots.txt')) return { status: 404, body: '', finalUrl: url }
      hits++; return { status: 503, body: '', finalUrl: url }
    }
    const r = await enrichBusinessWebsite('https://down.com', { fetchPage, sleep: noSleep })
    expect(hits).toBe(3); expect(r.emails).toEqual([]); expect(r.pagesSkipped.some((p) => p.reason === 'error')).toBe(true)
  })
  it('escalates an empty JS shell to the injected renderer', async () => {
    const shell = '<html><body><div id="root"></div><script src="/static/app.js"></script><script>window.__NEXT_DATA__={}</script></body></html>'
    const s = site({ 'https://app.com/robots.txt': { status: 404, body: '' }, 'https://app.com/': { body: shell } })
    const renderPage = vi.fn(async () => '<body><a href="mailto:team@app.com">t</a></body>')
    const r = await enrichBusinessWebsite('https://app.com', { fetchPage: s.fetchPage, renderPage, sleep: noSleep, fetchBytes: async () => null })
    expect(renderPage).toHaveBeenCalled(); expect(r.jsRendered).toBe(true); expect(r.emails[0]?.value).toBe('team@app.com')
  })
  it('rejects non-http schemes and invalid URLs', async () => {
    expect((await enrichBusinessWebsite('ftp://x.com')).notes[0]).toMatch(/scheme/)
    expect((await enrichBusinessWebsite('http://')).notes[0]).toMatch(/invalid/)
  })

  it('reports site signals (form, booking, video, homepage quality) with sources, and a freshness timestamp', async () => {
    const s = site({
      'https://sig.com/robots.txt': { status: 404, body: '' },
      'https://sig.com/': { body: '<html><head><title>T</title><meta name="viewport" content="x"></head><body><a href="/contact">Contact</a><iframe src="https://www.youtube.com/embed/x"></iframe><footer>© 2019</footer></body></html>' },
      'https://sig.com/contact': { body: '<body><form action="/send"><input type="email" name="email"><input type="text" name="n"><textarea></textarea></form><a href="https://calendly.com/a">Book</a></body>' },
    })
    const r = await enrichBusinessWebsite('https://sig.com/', { fetchPage: s.fetchPage, sleep: noSleep, fetchBytes: async () => null })
    expect(r.siteSignals?.contactForm?.sourceUrl).toBe('https://sig.com/contact')
    expect(r.siteSignals?.booking?.provider).toBe('Calendly')
    expect(r.siteSignals?.video?.kinds).toEqual(['youtube'])
    expect(r.siteSignals?.quality).toMatchObject({ sourceUrl: 'https://sig.com/', https: true, mobileViewport: true, copyrightYear: 2019 })
    expect(Number.isNaN(Date.parse(r.enrichedAt ?? ''))).toBe(false)
  })
})

describe('contact extraction never stitches text together', () => {
  const emailsOf = (html: string) => extractFromHtml(`<html><body>${html}</body></html>`, 'https://iana.example/').emails.map((e) => e.value)
  const phonesOf = (html: string) => extractFromHtml(`<html><body>${html}</body></html>`, 'https://iana.example/').phones.map((p) => p.value)

  it('does not run "contact", an address and "postal" from sibling elements into one address', () => {
    expect(emailsOf('<span>contact</span><span>iana@iana.example</span><span>postal</span>')).toEqual(['iana@iana.example'])
    expect(emailsOf('<div>contact</div><div>iana@iana.org</div><div>postal</div>')).toEqual(['iana@iana.org'])
    expect(emailsOf('<li>Email</li><li>info@shop.example.com</li><li>Postal address</li>')).toEqual(['info@shop.example.com'])
  })
  it('drops an address whose top-level domain is a real TLD with letters stuck on it', () => {
    expect(emailsOf('<p>contactiana@iana.orgpostal</p>')).toEqual([])
    expect(isValidEmail('contactiana@iana.orgpostal')).toBe(false)
    expect(isRealTld('org')).toBe(true); expect(isRealTld('photography')).toBe(true); expect(isRealTld('orgpostal')).toBe(false)
  })
  it('takes a mailto link as written', () => {
    expect(emailsOf('<a href="mailto:Hello@Biz.example.org?subject=Hi">write to us</a>')).toEqual(['hello@biz.example.org'])
  })
  it('does not turn "name [at] example.com" into an address, but still decodes a fully spelled-out one', () => {
    expect(emailsOf('<p>Write to sales [at] biz.example.com today</p>')).toEqual([])
    expect(decodeTextObfuscation('sales [at] biz.example.com')).toEqual([])
    expect(emailsOf('<p>Write to sales [at] biz [dot] org today</p>')).toEqual(['sales@biz.org'])
  })
  it('dedupes case variants and keeps a plain footer address', () => {
    expect(emailsOf('<footer><a href="mailto:Info@Biz.example.org">x</a><p>INFO@biz.example.org.</p><p>Info@Biz.Example.org</p></footer>')).toEqual(['info@biz.example.org'])
    expect(emailsOf('<footer><p>Contact us: info@biz.example.org.</p></footer>')).toEqual(['info@biz.example.org'])
  })
  it('does not stitch digits from separate elements into a phone number, and keeps real ones', () => {
    expect(phonesOf('<p>Call</p><p>212</p><p>555</p><p>0100</p>')).toEqual([])
    expect(phonesOf('<footer><span>Tel</span><span>(212) 555-0100</span></footer>').map((p) => p.replace(/\D/g, ''))).toEqual(['2125550100'])
  })
  it('keeps an address whole when inline markup sits inside it', () => {
    expect(emailsOf('<p><a>john.<b>smith</b>@acme.example.com</a></p>')).toEqual(['john.smith@acme.example.com'])
    expect(emailsOf('<p>info@<i>acme</i>.com.au</p>')).toEqual(['info@acme.com.au'])
    expect(emailsOf('<p>hello@<em>shop</em>.com.au</p>')).toEqual(['hello@shop.com.au'])
    expect(emailsOf('<p><strong>john</strong>.<em>smith</em>@<i>biz</i>.org</p>')).toEqual(['john.smith@biz.org'])
    expect(emailsOf('<p><a href="mailto:john.smith@biz.example.org">john.<b>smith</b>@biz.example.org</a></p>')).toEqual(['john.smith@biz.example.org'])
  })
  it('still separates at block boundaries, <br> and sibling fields', () => {
    expect(emailsOf('<p>contact</p><p>iana@iana.org</p><p>postal</p>')).toEqual(['iana@iana.org'])
    expect(emailsOf('contact<br>iana@iana.org<br>postal')).toEqual(['iana@iana.org'])
    expect(emailsOf('<table><tr><td>contact</td><td>iana@iana.org</td><td>postal</td></tr></table>')).toEqual(['iana@iana.org'])
    expect(emailsOf('<a>contact</a><a>iana@iana.org</a><a>postal</a>')).toEqual(['iana@iana.org'])
    expect(emailsOf('<span>contact</span><span>iana@iana.example</span><span>postal</span>')).toEqual(['iana@iana.example'])
    expect(emailsOf('<p>Mail</p><p>a@b.org</p><p>x@y.org</p>')).toEqual(['a@b.org', 'x@y.org'])
  })
  it('keeps the full domain when only part of an obfuscated address is spelled out', () => {
    expect(decodeTextObfuscation('sales [at] acme [dot] com.au')).toEqual(['sales@acme.com.au'])
    expect(decodeTextObfuscation('sales [at] acme [dot] co.uk')).toEqual(['sales@acme.co.uk'])
    expect(decodeTextObfuscation('sales [at] joes [dot] com')).toEqual(['sales@joes.com'])
    expect(decodeTextObfuscation('Write sales [at] joes [dot] com. Thanks')).toEqual(['sales@joes.com'])
    expect(emailsOf('<p>sales [at] acme [dot] com.au</p>')).toEqual(['sales@acme.com.au'])
  })
  it('takes a single-quoted address and still reads O\'brien@... whole', () => {
    expect(emailsOf("<p>Email 'info@acme.example.com'</p>")).toEqual(['info@acme.example.com'])
    expect(emailsOf("<p>Email: <b>'info@acme.example.com'</b>.</p>")).toEqual(['info@acme.example.com'])
    expect(emailsOf("<p>o'brien@acme.example.com</p>")).toEqual(["o'brien@acme.example.com"])
  })
  it('keeps a leading "+", "-", "%" or "_" on a plain-text local part', () => {
    expect(emailsOf('<p>Email +sales@acme.com</p>')).toEqual(['+sales@acme.com'])
    expect(emailsOf('<p>-sales@acme.com</p>')).toEqual(['-sales@acme.com'])
    expect(emailsOf('<p>%sales@acme.com</p>')).toEqual(['%sales@acme.com'])
    expect(emailsOf('<p>+alerts@acme.com</p>')).toEqual(['+alerts@acme.com'])
    expect(emailsOf('<p>_sales@acme.com</p>')).toEqual(['_sales@acme.com'])
    // never starts in the middle of a longer token, and never with a dot
    expect(emailsOf('<p>x..+sales@acme.com</p>')).toEqual([])
    expect(emailsOf('<p>See .info@acme.com</p>')).toEqual([])
  })
  it('keeps the whole local part of an obfuscated address, never skipping leading characters', () => {
    expect(decodeTextObfuscation('_sales [at] acme [dot] org')).toEqual(['_sales@acme.org'])
    expect(decodeTextObfuscation('+sales [at] acme [dot] org')).toEqual(['+sales@acme.org'])
    expect(decodeTextObfuscation('-sales [at] acme [dot] org')).toEqual(['-sales@acme.org'])
    expect(decodeTextObfuscation('%sales [at] acme [dot] org')).toEqual(['%sales@acme.org'])
    expect(emailsOf('<p>_sales [at] acme [dot] org</p>')).toEqual(['_sales@acme.org'])
    // refused rather than returned without its leading character
    expect(decodeTextObfuscation('.sales [at] acme [dot] org')).toEqual([])
    expect(decodeTextObfuscation('x..+sales [at] acme [dot] org')).toEqual([])
  })
  it('single-character local parts still match, and a trailing dot is not part of the address', () => {
    expect(emailsOf('<p>a@acme.com</p>')).toEqual(['a@acme.com'])
    expect(emailsOf('<p>Write to info@acme.com.</p>')).toEqual(['info@acme.com'])
    expect(decodeTextObfuscation('x [at] acme [dot] org')).toEqual(['x@acme.org'])
    expect(decodeTextObfuscation('Write sales [at] acme [dot] org.')).toEqual(['sales@acme.org'])
  })
  // DELIBERATE MISSES. Text is never re-joined across an element boundary: an address is only taken when it is one contiguous run of characters
  // inside one text unit (or comes from a mailto: link, JSON-LD or microdata). A missed address is acceptable, a wrong or shortened one is not.
  // Every input below used to yield an address on the base branch and now yields nothing from page text.
  it('misses (on purpose) an address that a span, link or label cuts in two', () => {
    expect(emailsOf('<p>john.<span>smith</span>@acme.com</p>')).toEqual([])
    expect(emailsOf('<p>john.smith@<span>acme</span>.com.au</p>')).toEqual([])
    expect(emailsOf('<p>info@<span>acme</span>.com.au</p>')).toEqual([])
    expect(emailsOf('<p><span>john.</span>smith@acme.com</p>')).toEqual([])
    expect(emailsOf('<p>sales@acme.co<span>m</span></p>')).toEqual([])
    expect(emailsOf('<p>sales@acme.co<a>m</a> thanks</p>')).toEqual([])
    expect(emailsOf('<p>sales@acme.<span>co</span>m</p>')).toEqual([])
    expect(emailsOf('<p>sales@acme.<span>com</span></p>')).toEqual([])
    expect(emailsOf('<p>sales@acme.co<span>m</span><span>pany</span></p>')).toEqual([])
    expect(emailsOf('<p>sales@acme.co<span>m</span>.au</p>')).toEqual([])
    expect(emailsOf('<p>sales@acme.com<span>2.au</span></p>')).toEqual([])
    expect(emailsOf('<p>sales@acme.com<span>.au</span></p>')).toEqual([])
  })
  it('refuses a match that could continue across a child element, on either side', () => {
    // end side: the next element starts with a letter or digit, so "sales@acme.co" might be the start of a longer address
    expect(emailsOf('<p>info@acme.com<span>au</span></p>')).toEqual([])
    expect(emailsOf('<p>iana@iana.org<span>postal</span></p>')).toEqual([])
    expect(emailsOf('<p>info@acme.me<span>postal</span></p>')).toEqual([])
    expect(emailsOf('<p>sales@acme.co<span>m</span></p>')).toEqual([])
    // start side: the text before the element ends with a letter, digit or address punctuation
    expect(emailsOf('<p>john<span></span>smith@acme.com</p>')).toEqual([])
    expect(emailsOf('<p>john.<span></span>smith@acme.com</p>')).toEqual([])
    expect(emailsOf('<p>john-<i>x</i><span>y</span>smith@acme.com</p>')).toEqual([])
    // a space (or any non-address character) next to the element is a real word break
    expect(emailsOf('<p>info@acme.com <span>au</span></p>')).toEqual(['info@acme.com'])
    expect(emailsOf('<p>info@acme.com<span> au</span></p>')).toEqual(['info@acme.com'])
    expect(emailsOf('<p>Email: <span>x</span> info@acme.com</p>')).toEqual(['info@acme.com'])
    expect(emailsOf('<p>info@acme.com<span>, thanks</span></p>')).toEqual(['info@acme.com'])
  })
  it('accepts a match that is the whole text of its own element, whatever its neighbours are', () => {
    expect(emailsOf('<p>contact<span>iana@iana.org</span>postal</p>')).toEqual(['iana@iana.org'])
    expect(emailsOf('<p>Email <a>info@acme.com</a>au</p>')).toEqual(['info@acme.com'])
    expect(emailsOf('<span>info@acme.com</span><span>au</span>')).toEqual(['info@acme.com'])
    expect(emailsOf('<p>info@acme.com</p><span>au</span>')).toEqual(['info@acme.com'])
    expect(emailsOf('<p>Email: info@acme.com</p><p>Hello</p>')).toEqual(['info@acme.com'])
    expect(emailsOf('<p>Email: <span>info@acme.com</span> today</p>')).toEqual(['info@acme.com'])
    // the address is the last thing in its element: whatever follows is a different field
    expect(emailsOf('<div><p>Email: info@acme.com</p></div><div>Hours</div>')).toEqual(['info@acme.com'])
    expect(emailsOf('<p>Email: info@acme.com<img src="x.png"></p><p>Hello</p>')).toEqual(['info@acme.com'])
  })
  it('keeps two neighbouring addresses apart: each one is its own text unit', () => {
    // base branch: "net" + "work" ran together into sales@acme.network
    expect(emailsOf('<span>sales@acme.net</span><span>work@other.com</span>')).toEqual(['sales@acme.net', 'work@other.com'])
    expect(emailsOf('<p>sales@acme.net</p><p>work@other.com</p>')).toEqual(['sales@acme.net', 'work@other.com'])
    // inside one paragraph the first could continue into the span, so it is refused; the second is the whole span
    expect(emailsOf('<p>sales@acme.net<span>work@other.com</span></p>')).toEqual(['work@other.com'])
  })
  it('reads a dotted domain with a digit label inside one text node as a plain address', () => {
    expect(emailsOf('<p>sales@acme.com2.au</p>')).toEqual(['sales@acme.com2.au'])
  })
  it('still takes a mailto link whose text is split by elements', () => {
    const ex = extractFromHtml('<html><body><a href="mailto:sales@acme.com"><span>sales</span>@<span>acme.com</span></a></body></html>', 'https://acme.com/')
    expect(ex.emails.map((e) => [e.value, e.method])).toEqual([['sales@acme.com', 'mailto']])
  })
  it('decodes [at]/[dot] through markup, but never a label that markup cut', () => {
    expect(emailsOf('<p>sales <span>[at]</span> acme <span>[dot]</span> org</p>')).toEqual(['sales@acme.org'])
    expect(emailsOf('<p>sales<span>[at]</span>acme<span>[dot]</span>org</p>')).toEqual(['sales@acme.org'])
    expect(emailsOf('<p>sales<span> [at] </span>acme<span> [dot] </span>org</p>')).toEqual(['sales@acme.org'])
    expect(emailsOf('<p><b>sales</b> [at] <i>acme</i> [dot] <u>org</u></p>')).toEqual(['sales@acme.org'])
    expect(emailsOf('<p>sales [at] acme [dot] org</p>')).toEqual(['sales@acme.org'])
    expect(emailsOf('<p>Write sales (at) acme (dot) org today</p>')).toEqual(['sales@acme.org'])
    expect(emailsOf('<p>sales <span>[at]</span> acme <span>[dot]</span> com.au</p>')).toEqual(['sales@acme.com.au'])
    // the last label is cut by markup: nothing, rather than the shortened sales@acme.co
    expect(emailsOf('<p>sales [at] acme [dot] co<span>m</span></p>')).toEqual([])
    expect(emailsOf('<p>sales [at] acme [dot] org<span>postal</span></p>')).toEqual([])
    // a whole element at the end is fine
    expect(emailsOf('<p>sales [at] acme [dot] <span>org</span></p><p>postal</p>')).toEqual(['sales@acme.org'])
  })
  it('allows literal domain labels before an obfuscated dot', () => {
    expect(decodeTextObfuscation('sales [at] support.acme [dot] com')).toEqual(['sales@support.acme.com'])
    expect(decodeTextObfuscation('sales [at] a.b.c [dot] org')).toEqual(['sales@a.b.c.org'])
    expect(decodeTextObfuscation('sales [at] support.acme [dot] my-co.co.uk')).toEqual(['sales@support.acme.my-co.co.uk'])
    expect(decodeTextObfuscation('_sales [at] a.b [dot] org')).toEqual(['_sales@a.b.org'])
    expect(emailsOf('<p>sales [at] support.acme [dot] com</p>')).toEqual(['sales@support.acme.com'])
    // still refused
    expect(decodeTextObfuscation('sales [at] support..acme [dot] com')).toEqual([])
    expect(decodeTextObfuscation('sales [at] -acme [dot] com')).toEqual([])
    expect(decodeTextObfuscation('sales [at] acme. [dot] com')).toEqual([])
    expect(decodeTextObfuscation('.sales [at] support.acme [dot] com')).toEqual([])
    expect(decodeTextObfuscation('sales [at] support.acme.com')).toEqual([])
    expect(decodeTextObfuscation('sales [at] support.acme [dot] com.au-x')).toEqual([])
    expect(decodeTextObfuscation('joes [dot] com')).toEqual([])
  })
  it('keeps ordinary domain labels written after the last [dot]', () => {
    expect(decodeTextObfuscation('sales [at] support [dot] my-company.com')).toEqual(['sales@support.my-company.com'])
    expect(decodeTextObfuscation('sales [at] acme [dot] 365.com')).toEqual(['sales@acme.365.com'])
    expect(decodeTextObfuscation('sales [at] acme [dot] my-co.co.uk')).toEqual(['sales@acme.my-co.co.uk'])
    expect(emailsOf('<p>sales [at] support [dot] my-company.com</p>')).toEqual(['sales@support.my-company.com'])
    expect(decodeTextObfuscation('sales [at] acme [dot] com.au')).toEqual(['sales@acme.com.au'])
    expect(decodeTextObfuscation('sales [at] acme [dot] com.au-x')).toEqual([])
    expect(decodeTextObfuscation('sales [at] acme [dot] 365')).toEqual([])
    expect(decodeTextObfuscation('sales [at] acme [dot] -x.com')).toEqual([])
  })
  it('does not join a phone across a block-level boundary', () => {
    const ex = extractFromHtml('<div>212</div>-<div>555</div>-0100', 'https://acme.com/')
    expect(ex.phones).toEqual([])
  })
  it('never publishes a phone whose country code or opening digits sit in a neighbouring element', () => {
    const phonesOf = (h: string) => extractFromHtml(`<body>${h}</body>`, 'https://acme.com/').phones.map((p) => p.value)
    // refused: the digits next to the match belong to the same number
    expect(phonesOf('<span>+44</span><span>2079460123</span>')).toEqual([])
    expect(phonesOf('+44<span>2079460123</span>')).toEqual([])
    expect(phonesOf('<p>+44<span> 20 7946 0123</span></p>')).toEqual([])
    expect(phonesOf('<span>+1</span><span>212 555 0100</span>')).toEqual([])
    expect(phonesOf('<p>+1<span> 212 555 0100</span></p>')).toEqual([])
    expect(phonesOf('1-<span>212 555 0100</span>')).toEqual([])
    // deliberate miss: "(" and the area code are separate elements, so the number is never re-joined
    expect(phonesOf('(<span>212</span>) 555 0100')).toEqual([])
    expect(phonesOf('(<span>020</span>) 7946 0123')).toEqual([])
    // still accepted: the phone is the whole text of its own element, or sits among plain words
    expect(phonesOf('<span>+1 212 555 0100</span>')).toEqual(['+1 212 555 0100'])
    expect(phonesOf('Call us on 212 555 0100 today')).toEqual(['212 555 0100'])
    expect(phonesOf('<span>Phone:</span><span>212 555 0100</span>')).toEqual(['212 555 0100'])
    expect(phonesOf('<li>212 555 0100</li><li>312 555 0100</li>')).toEqual(['212 555 0100', '312 555 0100'])
    expect(phonesOf('<p>Tel<span>212 555 0100</span></p>')).toEqual(['212 555 0100'])
    expect(phonesOf('<p>(212) 555-0100</p>')).toEqual(['(212) 555-0100'])
    expect(phonesOf('<a href="tel:+442079460123">call</a>')).toEqual(['+442079460123'])
    // the phone pattern is North American: UK-style numbers written in text are never published, in or out of markup
    expect(phonesOf('<span>+44 20 7946 0123</span>')).toEqual([])
    expect(phonesOf('Call us on 020 7946 0123 today')).toEqual([])
    expect(phonesOf('<span>Phone:</span><span>020 7946 0123</span>')).toEqual([])
  })
  it('does not decode "[at]" alone', () => {
    expect(decodeTextObfuscation('sales [at] biz.example.com')).toEqual([])
    expect(decodeTextObfuscation('sales [at] acme.com.au')).toEqual([])
  })
  it('socials come from links only, never from adjacent text', () => {
    const ex = extractFromHtml('<html><body><p>follow</p><span>instagram.com/</span><span>acme</span><a href="https://instagram.com/acme/">ig</a></body></html>', 'https://x.example/')
    expect(ex.socials.instagram?.value).toBe('https://instagram.com/acme')
    expect(Object.keys(ex.socials)).toEqual(['instagram'])
  })
})

describe('contact extraction invariant: never an address or phone the page does not literally say', () => {
  const run = (html: string) => extractFromHtml(`<html><body>${html}</body></html>`, 'https://acme.example/')
  const emailsOf = (html: string) => run(html).emails.map((e) => e.value)
  const phonesOf = (html: string) => run(html).phones.map((p) => p.value)

  /** The readable text of every single element: its own text, with inline formatting (b, em ...) read through and every other child element
   *  replaced by a separator, so text from two sibling elements is never one string. Plus the values a page states explicitly (mailto:, tel:, JSON-LD). */
  function allowedForms(html: string) {
    const $ = cheerio.load(`<html><body>${html}</body></html>`)
    const inline = new Set('b strong em i u s small mark code abbr sup sub font del ins cite q kbd samp var tt big bdi bdo wbr time data'.split(' '))
    const unitOf = (node: any): string => (node.children ?? []).map((c: any) => c.type === 'text' ? c.data : c.type === 'tag' ? (inline.has(c.name) ? unitOf(c) : '\u0000') : '').join('')
    const units: string[] = []
    $('*').each((_, el) => { units.push(unitOf(el).toLowerCase()) })
    const explicit = new Set<string>()
    $('a[href]').each((_, a) => {
      const h = ($(a).attr('href') ?? '').trim()
      if (/^mailto:/i.test(h)) explicit.add(h.replace(/^mailto:/i, '').split('?')[0].trim().toLowerCase())
      if (/^tel:/i.test(h)) explicit.add(decodeURIComponent(h).replace(/^tel:/i, '').trim())
    })
    // "[at]" / "[dot]" may be wrapped in markup, so decoded forms are read from an element's whole text with every child element set off by spaces
    const flat = (node: any): string => (node.children ?? []).map((c: any) => c.type === 'text' ? c.data : c.type === 'tag' ? ` ${flat(c)} ` : '').join('')
    const decoded = new Set<string>()
    $('*').each((_, el) => { for (const d of decodeTextObfuscation(flat(el).replace(/\s+/g, ' '))) decoded.add(d) })
    return { units, explicit, decoded }
  }
  /** Every returned value is a contiguous piece of one element's text, or an explicit mailto/tel/"[at]/[dot]" form. */
  function expectOnlyLiteral(html: string) {
    const { units, explicit, decoded } = allowedForms(html)
    for (const v of emailsOf(html)) expect(units.some((u) => u.includes(v)) || explicit.has(v) || decoded.has(v), `email ${v} in ${html}`).toBe(true)
    for (const v of phonesOf(html)) expect(units.some((u) => u.includes(v.toLowerCase())) || explicit.has(v), `phone ${v} in ${html}`).toBe(true)
  }

  // [html, intended emails, intended phones]: the full value when the page says it plainly, nothing when markup could hide part of it.
  const TABLE: Array<[string, string[], string[]]> = [
    ['<p>info@acme.com</p>', ['info@acme.com'], []],
    ['<p>Write to info@acme.com.</p>', ['info@acme.com'], []],
    ['<span>contact</span><span>iana@iana.org</span><span>postal</span>', ['iana@iana.org'], []],
    ['<p>john.<b>smith</b>@acme.com</p>', ['john.smith@acme.com'], []],
    ['<a href="mailto:sales@acme.com"><span>sales</span>@<span>acme.com</span></a>', ['sales@acme.com'], []],
    ['<p>john.<span>smith</span>@acme.com</p>', [], []],
    ['<p>sales@acme.co<span>m</span></p>', [], []],
    ['<div><span>Office</span>info@acme.com</div>', [], []],
    ['sales <span>[at]</span> acme <span>[dot]</span> org', ['sales@acme.org'], []],
    ['sales [at] acme [dot] co<span>m</span>', [], []],
    ['sales [at] acme [dot] <span>co</span>m', [], []],
    ['sales [at] acme [dot] <span>co</span><span>m</span>', [], []],
    ['sa<span>les</span> [at] acme [dot] com', [], []],
    ['sales [at] acme [dot] com.<span>au</span>', [], []],
    ['sales@acme.com<span>.au</span>', [], []],
    ['sales@acme.com.<span>au</span>', [], []],
    ['sales@acme.com<span>.</span>au', [], []],
    ['<a href="mailto: info@acme.com">a</a><a href="mailto:info@acme.com">b</a>', ['info@acme.com'], []],
    ['Call 2079460123 now', [], ['2079460123']],
    ['<span>+1 212 555 0100</span>', [], ['+1 212 555 0100']],
    ['001 212 555 0100', [], ['1 212 555 0100']],
    ['+44 2079460123', [], []],
    ['00 44 2079460123', [], []],
    ['00442079460123', [], []],
    ['+442079460123', [], []],
    ['<p>+44<span> 20 7946 0123</span></p>', [], []],
    ['<p>0044<span>2079460123</span></p>', [], []],
    ['<p>00 44<span> 2079460123</span></p>', [], []],
    ['<span>+44 2079460123</span>', [], []],
    ['(<span>212</span>) 555 0100', [], []],
    ['<li>212 555 0100</li><li>312 555 0100</li>', [], ['212 555 0100', '312 555 0100']],
    ['<a href="tel:+442079460123">call</a>', [], ['+442079460123']],
  ]
  it.each(TABLE)('%s', (html, emails, phones) => {
    expect(emailsOf(html)).toEqual(emails)
    expect(phonesOf(html)).toEqual(phones)
    expectOnlyLiteral(html)
  })

  // DELIBERATE MISSES. Each of these used to give an address on the base branch and gives nothing now, because the markup could hide part of the
  // address: refusing is safe, publishing "sales@acme.co" for "sales@acme.com" or "sales@acme.com" for "sales@acme.com.au" is not.
  it('misses (on purpose) a decoded address whose label or tail is split by markup', () => {
    expect(emailsOf('sales [at] acme [dot] co<span>m</span>')).toEqual([])
    expect(emailsOf('sa<span>les</span> [at] acme [dot] com')).toEqual([])
    expect(emailsOf('sales [at] acme [dot] com<span>.au</span>')).toEqual([])
  })
  it('misses (on purpose) an address that continues with a dot and another label across markup', () => {
    expect(emailsOf('sales@acme.com<span>.au</span>')).toEqual([])
    expect(emailsOf('sales@acme.com.<span>au</span>')).toEqual([])
    // a sentence-ending dot is still just a dot
    expect(emailsOf('<p>Mail sales@acme.com.</p><p>au</p>')).toEqual(['sales@acme.com'])
  })
  it('misses (on purpose) a label in its own element in front of the address: nothing says where the word ends', () => {
    // the merge base published the stitched "officeinfo@acme.com"; refusing is the safe choice
    expect(emailsOf('<div><span>Office</span>info@acme.com</div>')).toEqual([])
  })
  it('reads one "mailto: " address once, however it is written', () => {
    expect(emailsOf('<a href="mailto: info@acme.com">a</a><a href="mailto:info@acme.com">b</a>')).toEqual(['info@acme.com'])
    expect(emailsOf('<a href="mailto: Info@Acme.com?subject=Hi">a</a>')).toEqual(['info@acme.com'])
  })
  it('does not read the national part of an international number written in one text run', () => {
    expect(phonesOf('+44 2079460123')).toEqual([])
    expect(phonesOf('00 44 2079460123')).toEqual([])
    expect(phonesOf('0044 212 555 0100')).toEqual([])
    expect(phonesOf('<p>0044<span>2079460123</span></p>')).toEqual([]) // the merge base joined the digits and found nothing
    // North American numbers are untouched, with or without a country code 1
    expect(phonesOf('Call +1 (212) 555-0100 now')).toEqual(['+1 (212) 555-0100'])
    expect(phonesOf('001 212 555 0100')).toEqual(['1 212 555 0100']) // as on the merge base
    expect(phonesOf('tel 212-555-0100')).toEqual(['212-555-0100'])
  })
})
