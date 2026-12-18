import { describe, expect, it } from 'vitest'
import { discoverFeeds, gdeltDate, parseBlueskyFeed, parseBlueskyProfile, parseFeed, parseGdelt, parseOpenGraph } from '../publicIntelParsers'
import { ogChecks, ogImprovementReport, publishingFrequency } from '../publicIntelReports'
import { contentGaps, extractTopics, termsOf } from '../tfidf'
import { createMemoryCache, GDELT_MIN_GAP_MS, HostLimiter, normaliseHandle, cleanQuery, runPublicIntel, type PublicIntelDeps, type FetchedText } from '../publicIntelCore'
import * as F from './fixtures'

describe('open graph', () => {
  const og = parseOpenGraph(F.PAGE_HTML, 'https://competitor.example/')
  it('reads tags and resolves relative URLs', () => {
    expect(og.ogTitle).toBe('Bright Smile Dental: family dentist in Leeds')
    expect(og.ogImage).toBe('https://competitor.example/img/share.jpg')
    expect(og.canonical).toBe('https://competitor.example/')
    expect(og.favicon).toBe('https://competitor.example/favicon.ico')
    expect(og.twitterCard).toBeUndefined()
  })
  it('finds advertised feeds', () => expect(discoverFeeds(F.PAGE_HTML, 'https://competitor.example/')).toEqual(['https://competitor.example/blog/feed.xml']))
  it('reports what a sharing preview is missing, worst first', () => {
    const bare = ogImprovementReport(parseOpenGraph(F.PAGE_HTML_BARE, 'https://joe.example/'))
    const fix = bare.sections.find((s) => s.heading === 'To fix')!.bullets!
    expect(fix[0]).toMatch(/^\[high\]/)
    expect(fix.join(' ')).toMatch(/og:image/)
    const checks = ogChecks(og)
    expect(checks.find((c) => c.id === 'twitter-card')!.ok).toBe(false)
    expect(checks.find((c) => c.id === 'og-image')!.ok).toBe(true)
  })
})

describe('feeds', () => {
  it('parses RSS with HTML stripped from summaries', async () => {
    const f = await parseFeed(F.RSS_XML)
    expect(f.items).toHaveLength(6)
    expect(f.items[0]).toMatchObject({ title: 'Teeth whitening: what to expect', isoDate: '2025-12-08T09:00:00.000Z' })
    expect(f.items[0].summary).toBe('A guide to professional teeth whitening and aftercare.')
  })
  it('parses Atom and JSON Feed', async () => {
    expect((await parseFeed(F.ATOM_XML)).items.map((i) => i.isoDate)).toEqual(['2025-12-01T10:00:00.000Z', '2025-09-01T10:00:00.000Z'])
    expect((await parseFeed(F.JSON_FEED)).items[0].isoDate).toBe('2025-12-05T10:00:00.000Z')
  })
  it('rejects non-feeds', async () => { await expect(parseFeed('<html><body>nope</body></html>')).rejects.toThrow() })
})

describe('publishing frequency', () => {
  const dates = ['2025-12-08', '2025-12-01', '2025-11-24', '2025-11-17', '2025-11-10', '2025-10-27']
  it('computes rate, gaps and activity deterministically', () => {
    const f = publishingFrequency(dates, '2025-12-10T00:00:00Z')
    expect(f.count).toBe(6)
    expect(f.postsPerWeek).toBeGreaterThanOrEqual(0.8)
    expect(f.postsPerWeek).toBeLessThan(1.1)
    expect(f.medianGapDays).toBe(7)
    expect(f.daysSinceLast).toBe(2)
    expect(f.activity).toBe('active')
    expect(publishingFrequency(dates, '2025-12-10T00:00:00Z')).toEqual(f)
  })
  it('marks an old feed dormant and a one-item feed insufficient', () => {
    expect(publishingFrequency(dates, '2026-06-01T00:00:00Z').activity).toBe('dormant')
    const one = publishingFrequency(['2025-12-01'], '2025-12-10T00:00:00Z')
    expect(one.postsPerWeek).toBeNull()
    expect(one.activity).toBe('insufficient data')
    expect(publishingFrequency([], '2025-12-10T00:00:00Z').count).toBe(0)
  })
  it('ignores unparseable and future dates', () => {
    expect(publishingFrequency(['nonsense', undefined, '2030-01-01'], '2025-12-10T00:00:00Z').count).toBe(0)
  })
})

describe('bluesky and gdelt parsers', () => {
  it('parses a profile and an author feed, flagging reposts, links and media', () => {
    const p = parseBlueskyProfile(JSON.parse(F.BSKY_PROFILE))
    expect(p).toMatchObject({ handle: 'brightsmile.bsky.social', followers: 412, posts: 230 })
    const posts = parseBlueskyFeed(JSON.parse(F.BSKY_FEED))
    expect(posts).toHaveLength(4)
    expect(posts[0]).toMatchObject({ hasLink: true, likes: 14, hashtags: ['#whitening'] })
    expect(posts[1].hasMedia).toBe(true)
    expect(posts[2].isRepost).toBe(true)
  })
  it('throws on shapes that are not Bluesky data', () => {
    expect(() => parseBlueskyProfile({ error: 'x' })).toThrow()
    expect(() => parseBlueskyFeed({})).toThrow()
  })
  it('parses GDELT, dropping non-http links, and treats plain text as an error', () => {
    const g = parseGdelt(F.GDELT_JSON)
    expect(g.articles.map((a) => a.url)).toEqual(['https://news.example/a', 'https://other.example/b'])
    expect(g.articles[0].seenAt).toBe('2025-12-10T08:30:00.000Z')
    expect(parseGdelt(F.GDELT_THROTTLED).error).toMatch(/limit requests/)
    expect(parseGdelt('').articles).toEqual([])
    expect(gdeltDate('bad')).toBeUndefined()
  })
})

describe('tf-idf topics and content gaps', () => {
  const comp = [
    { id: 'c1', group: 'c', text: 'Teeth whitening guide and aftercare' }, { id: 'c2', group: 'c', text: 'Invisalign aligners compared with braces' },
    { id: 'c3', group: 'c', text: 'Teeth whitening myths from our hygienist' }, { id: 'c4', group: 'c', text: 'Invisalign aftercare for adults' }, { id: 'c5', group: 'c', text: 'Family check-up reminders' },
  ]
  const own = [{ id: 'o1', text: 'Family check-up appointments and children’s dentistry' }]
  it('ranks repeated distinctive terms and phrases', () => {
    const t = extractTopics(comp).map((x) => x.term)
    expect(t).toContain('teeth whitening')
    expect(t).toContain('invisalign')
    expect(termsOf('The Dentists’ appointments')).toContain('appointment')
  })
  it('finds topics competitors cover and the business does not', () => {
    const gaps = contentGaps(comp, own).map((g) => g.topic)
    expect(gaps).toContain('invisalign')
    expect(gaps).toContain('teeth whitening')
    expect(gaps).not.toContain('family')
  })
  it('handles empty input', () => { expect(extractTopics([])).toEqual([]); expect(contentGaps([], own)).toEqual([]) })
})

describe('guards', () => {
  it('validates handles and queries', () => {
    expect(normaliseHandle('@Bright.Bsky.Social')).toBe('bright.bsky.social')
    expect(normaliseHandle('nodots')).toBeNull()
    expect(normaliseHandle('a.b/../c')).toBeNull()
    expect(cleanQuery('  ab ')).toBeNull()
    expect(cleanQuery('bright smile')).toBe('bright smile')
    expect(cleanQuery('x'.repeat(101))).toBeNull()
  })
  it('limits requests per host per minute', () => {
    let t = 0
    const l = new HostLimiter(() => t, 3)
    expect([1, 2, 3, 4].map(() => l.take('a.example'))).toEqual([true, true, true, false])
    expect(l.take('b.example')).toBe(true)
    t = 61_000
    expect(l.take('a.example')).toBe(true)
  })
})

function makeDeps(overrides: Record<string, FetchedText | null> = {}, robotsDisallow: string[] = []) {
  let t = Date.parse('2025-12-10T12:00:00Z')
  const sleeps: number[] = []
  const calls: string[] = []
  const table: Record<string, FetchedText> = {
    'https://competitor.example/': { status: 200, contentType: 'text/html', body: F.PAGE_HTML, finalUrl: 'https://competitor.example/' },
    'https://competitor.example/blog/feed.xml': { status: 200, contentType: 'application/rss+xml', body: F.RSS_XML, finalUrl: 'https://competitor.example/blog/feed.xml' },
    'https://own.example/': { status: 200, contentType: 'text/html', body: F.PAGE_HTML_BARE, finalUrl: 'https://own.example/' },
    'https://own.example/feed': { status: 200, contentType: 'application/atom+xml', body: F.ATOM_XML, finalUrl: 'https://own.example/feed' },
    'https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=brightsmile.bsky.social': { status: 200, contentType: 'application/json', body: F.BSKY_PROFILE, finalUrl: '' },
    'https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=brightsmile.bsky.social&limit=50&filter=posts_no_replies': { status: 200, contentType: 'application/json', body: F.BSKY_FEED, finalUrl: '' },
  }
  const deps: PublicIntelDeps = {
    now: () => t, sleep: async (ms) => { sleeps.push(ms); t += ms }, cache: createMemoryCache(() => t),
    robots: async () => ({ crawlDelaySec: null, isAllowed: (p) => !robotsDisallow.some((d) => p.startsWith(d)) }),
    fetchText: async (url) => {
      calls.push(url)
      if (url.startsWith('https://api.gdeltproject.org')) return { status: 200, contentType: 'application/json', body: F.GDELT_JSON, finalUrl: url }
      if (url in overrides) return overrides[url] ?? { status: null, contentType: '', body: '', finalUrl: url }
      return table[url] ?? { status: 404, contentType: '', body: '', finalUrl: url }
    },
  }
  return { deps, sleeps, calls }
}

describe('runPublicIntel with fixtures', () => {
  it('builds all reports from a competitor, own site, Bluesky and GDELT', async () => {
    const { deps } = makeDeps()
    const r = await runPublicIntel({ competitorUrl: 'competitor.example', ownUrl: 'https://own.example/', competitorBlueskyHandle: '@brightsmile.bsky.social', gdeltQuery: 'Bright Smile Dental', ownText: 'Family check-up appointments' }, deps)
    if (!r.ok) throw new Error(r.error)
    expect(r.reports.map((x) => x.id)).toEqual(expect.arrayContaining(['social-presence', 'social-competitor', 'content-gap', 'publishing-frequency', 'og-improvements', 'news']))
    expect(r.competitor?.feed?.items).toHaveLength(6)
    expect(r.competitor?.frequency?.activity).toBe('active')
    expect(r.competitorBluesky?.engagement.original).toBe(3)
    expect(r.gaps.map((g) => g.topic)).toContain('invisalign')
    expect(r.news?.credit).toMatch(/GDELT/)
    expect(r.limits.join(' ')).toMatch(/Private analytics/)
    expect(JSON.stringify(r.reports.find((x) => x.id === 'news'))).toMatch(/GDELT/)
  })
  it('refuses to read a page robots.txt disallows and says so', async () => {
    const { deps, calls } = makeDeps({}, ['/'])
    const r = await runPublicIntel({ competitorUrl: 'https://competitor.example/' }, deps)
    if (!r.ok) throw new Error()
    expect(calls).toEqual([])
    expect(r.notices.join(' ')).toMatch(/robots\.txt/)
  })
  it('serves repeat requests from cache and spaces GDELT calls by five seconds', async () => {
    const { deps, calls, sleeps } = makeDeps()
    await runPublicIntel({ gdeltQuery: 'alpha beta' }, deps)
    await runPublicIntel({ gdeltQuery: 'alpha beta' }, deps)
    expect(calls.filter((c) => c.includes('gdeltproject'))).toHaveLength(1)
    await runPublicIntel({ gdeltQuery: 'gamma delta' }, deps)
    expect(calls.filter((c) => c.includes('gdeltproject'))).toHaveLength(2)
    expect(sleeps.some((s) => s > 0 && s <= GDELT_MIN_GAP_MS)).toBe(true)
  })
  it('does not cache a throttled GDELT answer', async () => {
    const { deps, calls } = makeDeps()
    const orig = deps.fetchText
    let first = true
    deps.fetchText = async (u, o) => { if (u.includes('gdeltproject') && first) { first = false; calls.push(u); return { status: 200, contentType: 'text/plain', body: F.GDELT_THROTTLED, finalUrl: u } } return orig(u, o) }
    const a = await runPublicIntel({ gdeltQuery: 'one two' }, deps)
    if (!a.ok) throw new Error()
    expect(a.news?.error).toMatch(/limit/)
    const b = await runPublicIntel({ gdeltQuery: 'one two' }, deps)
    if (!b.ok) throw new Error()
    expect(b.news?.articles).toHaveLength(2)
  })
  it('rate-limits a host and rejects an empty request or bad handle', async () => {
    const { deps } = makeDeps()
    expect(await runPublicIntel({}, deps)).toMatchObject({ ok: false })
    const r = await runPublicIntel({ competitorBlueskyHandle: 'not a handle' }, deps)
    if (!r.ok) throw new Error()
    expect(r.notices.join(' ')).toMatch(/does not look like a Bluesky handle/)
    const limiter = new HostLimiter(() => 0, 1)
    deps.hostLimiter = limiter
    const r2 = await runPublicIntel({ competitorUrl: 'https://competitor.example/' }, deps)
    if (!r2.ok) throw new Error()
    expect(r2.notices.join(' ')).toMatch(/too many requests/)
  })
  it('survives a failing fetch', async () => {
    const { deps } = makeDeps({ 'https://competitor.example/': null })
    const r = await runPublicIntel({ competitorUrl: 'https://competitor.example/' }, deps)
    if (!r.ok) throw new Error()
    expect(r.competitor?.og).toBeUndefined()
    expect(r.notices.join(' ')).toMatch(/Could not fetch/)
  })
})
