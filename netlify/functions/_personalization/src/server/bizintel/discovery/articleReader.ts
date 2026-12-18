/**
 * Article text and blog/feed discovery for a prospect's site. Every fetch goes through the existing
 * SSRF-validated fetch (every redirect hop re-checked), honours the site's robots.txt, and is capped in
 * size and time. Article text comes from Mozilla Readability over a script-less jsdom document (nothing is
 * executed and no sub-resource is loaded); feeds are parsed with rss-parser from the fetched text.
 */
import { safeFetchPage, type FetchedPage } from '../../businessEnrichment/enrich'
import { robotsFromResponse, type RobotsRules } from '../../businessEnrichment/robots'
import { extractSiteContent } from '../../../lib/bizintel/discovery/siteContent'

export interface ArticleDeps {
  fetchPage?: (url: string, signal?: AbortSignal) => Promise<FetchedPage>
  signal?: AbortSignal
}
export interface ArticleResult {
  ok: boolean
  url: string
  title?: string
  byline?: string
  siteName?: string
  excerpt?: string
  /** Plain text only (no HTML is returned). */
  text?: string
  wordCount?: number
  reason?: 'invalid-url' | 'robots' | 'fetch-failed' | 'not-html' | 'no-article'
}
export interface FeedItem { title: string; link?: string; isoDate?: string; snippet?: string }
export interface FeedResult { url: string; title?: string; items: FeedItem[] }
export interface FeedDiscovery { ok: boolean; site: string; feeds: FeedResult[]; blogLinks: Array<{ text: string; href: string }>; reason?: 'invalid-url' | 'robots' | 'fetch-failed' }

export const MAX_ARTICLE_CHARS = 20_000
const MAX_FEEDS = 3
const MAX_ITEMS = 10
const COMMON_FEED_PATHS = ['/feed', '/rss', '/blog/feed', '/feed.xml', '/rss.xml', '/atom.xml']

function parseHttpUrl(raw: string): URL | null {
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`)
    return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u : null
  } catch { return null }
}

async function robotsFor(origin: string, fetchPage: NonNullable<ArticleDeps['fetchPage']>, signal?: AbortSignal): Promise<RobotsRules> {
  try { const r = await fetchPage(`${origin}/robots.txt`, signal); return robotsFromResponse(r.status, r.body, 'OpenHiggsBoltBot') } catch { return robotsFromResponse(null, '') }
}
const allowedBy = (rules: RobotsRules, u: URL) => rules.isAllowed(u.pathname + u.search)

export async function readArticle(rawUrl: string, deps: ArticleDeps = {}): Promise<ArticleResult> {
  const u = parseHttpUrl(rawUrl)
  if (!u) return { ok: false, url: rawUrl, reason: 'invalid-url' }
  const fetchPage = deps.fetchPage ?? safeFetchPage
  const rules = await robotsFor(u.origin, fetchPage, deps.signal)
  if (!allowedBy(rules, u)) return { ok: false, url: u.toString(), reason: 'robots' }
  let page: FetchedPage
  try { page = await fetchPage(u.toString(), deps.signal) } catch { return { ok: false, url: u.toString(), reason: 'fetch-failed' } }
  if (page.status >= 400 || !page.body) return { ok: false, url: u.toString(), reason: 'fetch-failed' }
  if (page.contentType && !/html|xml/i.test(page.contentType)) return { ok: false, url: u.toString(), reason: 'not-html' }
  // The page may have redirected: the final URL must still be allowed by the robots rules read for this host.
  const fin = parseHttpUrl(page.finalUrl) ?? u
  if (fin.origin === u.origin && !allowedBy(rules, fin)) return { ok: false, url: u.toString(), reason: 'robots' }
  const [{ JSDOM, VirtualConsole }, { Readability }] = await Promise.all([import('jsdom'), import('@mozilla/readability')])
  const dom = new JSDOM(page.body, { url: fin.toString(), virtualConsole: new VirtualConsole() }) // no runScripts, no resources: inert
  try {
    const parsed = new Readability(dom.window.document).parse()
    const text = (parsed?.textContent ?? '').replace(/\s+\n/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
    if (!parsed || text.length < 200) return { ok: false, url: fin.toString(), reason: 'no-article' }
    const clipped = text.slice(0, MAX_ARTICLE_CHARS)
    return {
      ok: true, url: fin.toString(), title: parsed.title?.trim() || undefined, byline: parsed.byline?.trim() || undefined, siteName: parsed.siteName?.trim() || undefined,
      excerpt: parsed.excerpt?.trim() || undefined, text: clipped, wordCount: clipped.split(/\s+/).filter(Boolean).length,
    }
  } finally { dom.window.close() }
}

export async function discoverFeeds(rawSite: string, deps: ArticleDeps = {}): Promise<FeedDiscovery> {
  const u = parseHttpUrl(rawSite)
  if (!u) return { ok: false, site: rawSite, feeds: [], blogLinks: [], reason: 'invalid-url' }
  const fetchPage = deps.fetchPage ?? safeFetchPage
  const rules = await robotsFor(u.origin, fetchPage, deps.signal)
  if (!allowedBy(rules, new URL(u.origin + (u.pathname || '/')))) return { ok: false, site: u.origin, feeds: [], blogLinks: [], reason: 'robots' }
  let home: FetchedPage
  try { home = await fetchPage(u.toString(), deps.signal) } catch { return { ok: false, site: u.origin, feeds: [], blogLinks: [], reason: 'fetch-failed' } }
  if (home.status >= 400) return { ok: false, site: u.origin, feeds: [], blogLinks: [], reason: 'fetch-failed' }
  const content = extractSiteContent(home.body, home.finalUrl || u.toString())
  const sameOrigin = (h: string) => { try { return new URL(h).origin === u.origin } catch { return false } }
  const candidates = content.feedLinks.map((f) => f.href).filter(sameOrigin)
  if (!candidates.length) for (const p of COMMON_FEED_PATHS.slice(0, 3)) candidates.push(u.origin + p)

  const { default: Parser } = await import('rss-parser')
  const parser = new Parser()
  const feeds: FeedResult[] = []
  for (const href of [...new Set(candidates)].slice(0, MAX_FEEDS)) {
    const fu = parseHttpUrl(href)
    if (!fu || !allowedBy(rules, fu)) continue
    try {
      const r = await fetchPage(fu.toString(), deps.signal)
      if (r.status >= 400 || !/<(rss|feed|rdf)[\s>]/i.test(r.body.slice(0, 2000))) continue
      const feed = await parser.parseString(r.body)
      feeds.push({
        url: fu.toString(), title: feed.title?.trim() || undefined,
        items: (feed.items ?? []).slice(0, MAX_ITEMS).map((i) => ({ title: (i.title ?? '').trim().slice(0, 200), ...(i.link ? { link: i.link } : {}), ...(i.isoDate ? { isoDate: i.isoDate } : {}), ...(i.contentSnippet ? { snippet: i.contentSnippet.slice(0, 300) } : {}) })).filter((i) => i.title),
      })
    } catch { /* a feed that will not parse is a miss, not an error */ }
  }
  return { ok: true, site: u.origin, feeds, blogLinks: content.blogLinks.slice(0, 10).map((b) => ({ text: b.text, href: b.href })) }
}
