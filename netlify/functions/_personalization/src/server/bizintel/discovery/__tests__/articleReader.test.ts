import { describe, expect, it } from 'vitest'
import { discoverFeeds, readArticle } from '../articleReader'
import type { FetchedPage } from '../../../businessEnrichment/enrich'

const page = (body: string, status = 200, contentType = 'text/html'): FetchedPage => ({ status, body, finalUrl: 'https://blog.example.com/', contentType })
const ARTICLE = `<html><head><title>How to pick a plumber</title></head><body><nav>menu menu</nav><article><h1>How to pick a plumber</h1>${'<p>Choosing a plumber means checking licences, asking for references and comparing written quotes before any work starts. '.repeat(8)}</p></article></body></html>`
const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>Plumber Blog</title><item><title>Post one</title><link>https://blog.example.com/blog/one</link><pubDate>Mon, 06 Jan 2025 10:00:00 GMT</pubDate><description>First post</description></item></channel></rss>`

function fetcher(map: Record<string, FetchedPage>, seen: string[] = []) {
  return async (url: string) => { seen.push(url); return map[url] ?? page('', 404) }
}

describe('readArticle', () => {
  it('extracts readable text and never returns HTML', async () => {
    const r = await readArticle('https://blog.example.com/post', { fetchPage: fetcher({ 'https://blog.example.com/robots.txt': page('User-agent: *\nAllow: /'), 'https://blog.example.com/post': page(ARTICLE) }) })
    expect(r.ok).toBe(true); expect(r.title).toMatch(/plumber/i); expect(r.text).toContain('written quotes'); expect(r.text).not.toContain('<p>')
  })
  it('honours robots.txt and does not fetch the page', async () => {
    const seen: string[] = []
    const r = await readArticle('https://blog.example.com/post', { fetchPage: fetcher({ 'https://blog.example.com/robots.txt': page('User-agent: *\nDisallow: /post') }, seen) })
    expect(r).toMatchObject({ ok: false, reason: 'robots' }); expect(seen).toEqual(['https://blog.example.com/robots.txt'])
  })
  it('rejects bad schemes and non-html', async () => {
    expect((await readArticle('ftp://x.example/a')).reason).toBe('invalid-url')
    const r = await readArticle('https://blog.example.com/a.pdf', { fetchPage: fetcher({ 'https://blog.example.com/robots.txt': page('', 404), 'https://blog.example.com/a.pdf': page('%PDF', 200, 'application/pdf') }) })
    expect(r.reason).toBe('not-html')
  })
})

describe('discoverFeeds', () => {
  it('finds a linked feed, parses items, and lists blog links', async () => {
    const home = `<link rel="alternate" type="application/rss+xml" href="/feed.xml"><a href="/blog/one-post-here">One post here</a>`
    const r = await discoverFeeds('https://blog.example.com/', { fetchPage: fetcher({ 'https://blog.example.com/robots.txt': page('', 404), 'https://blog.example.com/': page(home), 'https://blog.example.com/feed.xml': page(RSS, 200, 'application/rss+xml') }) })
    expect(r.ok).toBe(true); expect(r.feeds[0].title).toBe('Plumber Blog'); expect(r.feeds[0].items[0]).toMatchObject({ title: 'Post one', link: 'https://blog.example.com/blog/one' })
    expect(r.blogLinks[0].href).toBe('https://blog.example.com/blog/one-post-here')
  })
  it('ignores cross-site feed links and robots-disallowed feeds', async () => {
    const seen: string[] = []
    const home = `<link rel="alternate" type="application/rss+xml" href="https://evil.example.net/feed">`
    const r = await discoverFeeds('https://blog.example.com/', { fetchPage: fetcher({ 'https://blog.example.com/robots.txt': page('User-agent: *\nDisallow: /feed'), 'https://blog.example.com/': page(home) }, seen) })
    expect(r.feeds).toEqual([]); expect(seen.some((u) => u.includes('evil.example.net'))).toBe(false); expect(seen.includes('https://blog.example.com/feed')).toBe(false)
  })
})
