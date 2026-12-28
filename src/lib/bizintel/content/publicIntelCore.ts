/**
 * Orchestrates a public-intel run. Network access, robots.txt, the clock and sleeping are all injected, so the route
 * supplies the SSRF-guarded fetcher and tests supply recorded fixtures.
 *
 * Reads only public pages and public APIs: the site's own HTML and feeds (robots.txt respected), the Bluesky public
 * AppView, and the GDELT DOC 2.0 API. Private analytics are not available and the output says so.
 */
import type { ReportDoc } from '../reputation/reportDoc'
import { COMMON_FEED_PATHS, discoverFeeds, parseBlueskyFeed, parseBlueskyProfile, parseFeed, parseGdelt, parseOpenGraph, type BskyPost, type BskyProfile, type FeedData, type GdeltArticle, type OgData } from './publicIntelParsers'
import { blueskyEngagement, contentGapReport, GDELT_CREDIT, newsSection, ogImprovementReport, PRIVATE_ANALYTICS_NOTE, publishingFrequency, publishingFrequencyReport, socialCompetitorAssessment, socialPresenceAssessment, type FrequencyReport, type SocialSnapshot } from './publicIntelReports'
import { contentGaps, extractTopics, type ContentGap, type TextDoc, type Topic } from './tfidf'

export const BSKY_BASE = 'https://public.api.bsky.app/xrpc'
export const GDELT_BASE = 'https://api.gdeltproject.org/api/v2/doc/doc'
export const MAX_BODY_BYTES = 1_500_000
export const GDELT_MIN_GAP_MS = 5_000
export const PER_HOST_PER_MINUTE = 8
export const CACHE_TTL_MS = { page: 10 * 60_000, feed: 10 * 60_000, bluesky: 10 * 60_000, gdelt: 15 * 60_000 }

export interface FetchedText { status: number | null; contentType: string; body: string; finalUrl: string }
export interface RobotsLike { isAllowed(pathAndQuery: string): boolean; crawlDelaySec: number | null }

export interface PublicIntelDeps {
  fetchText(url: string, opts: { maxBytes: number; accept: string }): Promise<FetchedText>
  /** robots.txt rules for an origin, already fetched through the same guard. Absent = unknown, treated as disallow. */
  robots(origin: string): Promise<RobotsLike>
  now(): number
  sleep(ms: number): Promise<void>
  cache: PublicIntelCache
  hostLimiter?: HostLimiter
  gdeltClock?: { lastCallAt: number }
}

export interface PublicIntelCache { get<T>(key: string): T | undefined; set<T>(key: string, value: T, ttlMs: number): void }

export function createMemoryCache(now: () => number = Date.now, max = 200): PublicIntelCache {
  const m = new Map<string, { v: unknown; exp: number }>()
  return {
    get<T>(key: string): T | undefined { const e = m.get(key); if (!e) return undefined; if (e.exp <= now()) { m.delete(key); return undefined } return e.v as T },
    set<T>(key: string, value: T, ttlMs: number): void { if (m.size >= max) m.delete(m.keys().next().value as string); m.set(key, { v: value, exp: now() + ttlMs }) },
  }
}

/** Per-host sliding-window limiter: at most `limit` requests per minute to one host. */
export class HostLimiter {
  private hits = new Map<string, number[]>()
  constructor(private now: () => number, private limit = PER_HOST_PER_MINUTE) {}
  take(host: string): boolean {
    const t = this.now()
    const recent = (this.hits.get(host) ?? []).filter((x) => t - x < 60_000)
    if (recent.length >= this.limit) { this.hits.set(host, recent); return false }
    recent.push(t); this.hits.set(host, recent)
    return true
  }
}

export interface PublicIntelInput {
  competitorUrl?: string
  ownUrl?: string
  competitorBlueskyHandle?: string
  ownBlueskyHandle?: string
  gdeltQuery?: string
  /** Text describing the business (services, descriptions, its own posts) for the content-gap comparison. */
  ownText?: string
}

export interface SiteIntel { url: string; og?: OgData; feedUrl?: string; feed?: FeedData; frequency?: FrequencyReport; notices: string[] }
export interface BskyIntel { profile: BskyProfile; posts: BskyPost[]; frequency: FrequencyReport; engagement: ReturnType<typeof blueskyEngagement> }

export interface PublicIntelResult {
  ok: true
  generatedAt: string
  competitor?: SiteIntel
  own?: SiteIntel
  competitorBluesky?: BskyIntel
  ownBluesky?: BskyIntel
  news?: { query: string; articles: GdeltArticle[]; credit: string; error?: string }
  topics: Topic[]
  gaps: ContentGap[]
  reports: Array<{ id: string; label: string; doc: ReportDoc }>
  notices: string[]
  limits: string[]
}

const HANDLE = /^(?:@?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+|did:(?:plc|web):[a-z0-9._:%-]{4,100})$/i
export const normaliseHandle = (h: string): string | null => { const t = h.trim().replace(/^@/, '').toLowerCase(); return HANDLE.test(t) || /^did:/.test(t) ? t : null }
export const cleanQuery = (q: string): string | null => { const t = Array.from(q, (ch) => (ch.charCodeAt(0) < 32 ? ' ' : ch)).join('').replace(/\s+/g, ' ').trim(); return t.length >= 3 && t.length <= 100 ? t : null }

function hostOf(u: string): string { try { return new URL(u).hostname } catch { return '' } }

async function guardedGet(url: string, deps: PublicIntelDeps, accept: string, notices: string[], kind: keyof typeof CACHE_TTL_MS): Promise<FetchedText | null> {
  const key = `${kind}:${url}`
  const hit = deps.cache.get<FetchedText>(key)
  if (hit) return hit
  const host = hostOf(url)
  const limiter = (deps.hostLimiter ??= new HostLimiter(deps.now))
  if (!limiter.take(host)) { notices.push(`Skipped ${url}: too many requests to ${host} in the last minute.`); return null }
  try {
    const r = await deps.fetchText(url, { maxBytes: MAX_BODY_BYTES, accept })
    if (r.status === null) { notices.push(`Could not fetch ${url} (blocked, timed out or unreachable).`); return null }
    if (r.status >= 400) { notices.push(`${url} answered ${r.status}.`); return null }
    deps.cache.set(key, r, CACHE_TTL_MS[kind])
    return r
  } catch (e) {
    notices.push(`Could not fetch ${url}: ${e instanceof Error ? e.message.slice(0, 120) : 'error'}.`)
    return null
  }
}

async function readSite(rawUrl: string, deps: PublicIntelDeps, nowIso: string): Promise<SiteIntel> {
  const notices: string[] = []
  let url: URL
  try { url = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`) } catch { return { url: rawUrl, notices: ['That is not a valid web address.'] } }
  const out: SiteIntel = { url: url.toString(), notices }
  const robots = await deps.robots(url.origin)
  const allowed = (u: string): boolean => { try { const x = new URL(u); return robots.isAllowed(x.pathname + x.search) } catch { return false } }
  if (robots.crawlDelaySec && robots.crawlDelaySec > 0) await deps.sleep(Math.min(5, robots.crawlDelaySec) * 1000)
  if (!allowed(out.url)) { notices.push(`robots.txt for ${url.host} does not allow reading this page, so it was skipped.`); return out }
  const page = await guardedGet(out.url, deps, 'text/html,application/xhtml+xml', notices, 'page')
  let candidates: string[] = []
  if (page && /html/i.test(page.contentType || 'html')) {
    out.og = parseOpenGraph(page.body, page.finalUrl || out.url)
    candidates = discoverFeeds(page.body, page.finalUrl || out.url)
  } else if (page) notices.push('The address did not return a web page.')
  if (!candidates.length) candidates = COMMON_FEED_PATHS.slice(0, 3).map((p) => new URL(p, url.origin).toString())
  for (const f of candidates.slice(0, 3)) {
    if (!allowed(f)) { notices.push(`robots.txt does not allow ${f}.`); continue }
    const r = await guardedGet(f, deps, 'application/rss+xml,application/atom+xml,application/feed+json,application/xml,text/xml;q=0.9', notices, 'feed')
    if (!r) continue
    try {
      const feed = await parseFeed(r.body)
      if (!feed.items.length) continue
      out.feedUrl = r.finalUrl || f; out.feed = feed
      out.frequency = publishingFrequency(feed.items.map((i) => i.isoDate), nowIso)
      break
    } catch { /* not a feed: try the next candidate */ }
  }
  if (!out.feed) notices.push('No readable RSS, Atom or JSON feed was found, so no publishing rhythm can be reported for this site.')
  return out
}

async function readBluesky(handleRaw: string, deps: PublicIntelDeps, nowIso: string, notices: string[]): Promise<BskyIntel | undefined> {
  const handle = normaliseHandle(handleRaw)
  if (!handle) { notices.push(`“${handleRaw.slice(0, 60)}” does not look like a Bluesky handle (for example name.bsky.social).`); return undefined }
  const p = await guardedGet(`${BSKY_BASE}/app.bsky.actor.getProfile?actor=${encodeURIComponent(handle)}`, deps, 'application/json', notices, 'bluesky')
  const f = p && (await guardedGet(`${BSKY_BASE}/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(handle)}&limit=50&filter=posts_no_replies`, deps, 'application/json', notices, 'bluesky'))
  if (!p || !f) return undefined
  try {
    const profile = parseBlueskyProfile(JSON.parse(p.body))
    const posts = parseBlueskyFeed(JSON.parse(f.body))
    const originals = posts.filter((x) => !x.isRepost)
    return { profile, posts, frequency: publishingFrequency(originals.map((x) => x.createdAt), nowIso), engagement: blueskyEngagement(posts) }
  } catch { notices.push(`Bluesky returned data for ${handle} that could not be read.`); return undefined }
}

async function readGdelt(queryRaw: string, deps: PublicIntelDeps, notices: string[]): Promise<PublicIntelResult['news']> {
  const query = cleanQuery(queryRaw)
  if (!query) { notices.push('The news query must be 3 to 100 characters.'); return undefined }
  const url = `${GDELT_BASE}?query=${encodeURIComponent(`"${query.replace(/"/g, '')}"`)}&mode=ArtList&format=json&maxrecords=15&sort=DateDesc&timespan=14d`
  const clock = (deps.gdeltClock ??= { lastCallAt: 0 })
  if (!deps.cache.get(`gdelt:${url}`)) {
    // GDELT asks callers to leave at least five seconds between requests.
    const wait = clock.lastCallAt ? GDELT_MIN_GAP_MS - (deps.now() - clock.lastCallAt) : 0
    if (wait > 0) await deps.sleep(wait)
    clock.lastCallAt = deps.now()
  }
  const r = await guardedGet(url, deps, 'application/json', notices, 'gdelt')
  if (!r) return undefined
  try {
    const parsed = parseGdelt(r.body)
    // A plain-text answer is GDELT refusing or throttling: do not keep it for the cache lifetime.
    if (parsed.error) deps.cache.set(`gdelt:${url}`, r, 0)
    return { query, articles: parsed.articles, credit: GDELT_CREDIT, error: parsed.error }
  } catch { notices.push('GDELT returned data that could not be read.'); return undefined }
}

const siteDocs = (s: SiteIntel | undefined, group: string): TextDoc[] => [
  ...(s?.og ? [{ id: `${group}-page`, group, label: s.og.ogTitle ?? s.og.htmlTitle ?? s.url, text: [s.og.ogTitle ?? s.og.htmlTitle, s.og.ogDescription ?? s.og.metaDescription].filter(Boolean).join('. ') }] : []),
  ...(s?.feed?.items ?? []).map((i, n) => ({ id: `${group}-feed-${n}`, group, label: i.title, text: `${i.title}. ${i.summary ?? ''} ${i.categories.join(' ')}` })),
]
const bskyDocs = (b: BskyIntel | undefined, group: string): TextDoc[] => (b?.posts ?? []).filter((p) => !p.isRepost && p.text.length > 20).map((p, n) => ({ id: `${group}-bsky-${n}`, group, label: p.text.slice(0, 90), text: p.text }))

export async function runPublicIntel(input: PublicIntelInput, deps: PublicIntelDeps): Promise<PublicIntelResult | { ok: false; error: string }> {
  if (!input.competitorUrl && !input.ownUrl && !input.competitorBlueskyHandle && !input.ownBlueskyHandle && !input.gdeltQuery) return { ok: false, error: 'Give at least one address, Bluesky handle or news query.' }
  const nowIso = new Date(deps.now()).toISOString()
  const notices: string[] = []
  const [competitor, own, competitorBluesky, ownBluesky] = await Promise.all([
    input.competitorUrl ? readSite(input.competitorUrl, deps, nowIso) : undefined,
    input.ownUrl ? readSite(input.ownUrl, deps, nowIso) : undefined,
    input.competitorBlueskyHandle ? readBluesky(input.competitorBlueskyHandle, deps, nowIso, notices) : undefined,
    input.ownBlueskyHandle ? readBluesky(input.ownBlueskyHandle, deps, nowIso, notices) : undefined,
  ])
  const news = input.gdeltQuery ? await readGdelt(input.gdeltQuery, deps, notices) : undefined

  const competitorDocs = [...siteDocs(competitor, 'competitor'), ...bskyDocs(competitorBluesky, 'competitor-bsky')]
  const ownDocs: TextDoc[] = [...siteDocs(own, 'own'), ...bskyDocs(ownBluesky, 'own-bsky'), ...(input.ownText?.trim() ? [{ id: 'own-text', group: 'own', label: 'your text', text: input.ownText.slice(0, 20_000) }] : [])]
  const topics = extractTopics(competitorDocs.length ? competitorDocs : ownDocs, { limit: 15 })
  const gaps = competitorDocs.length ? contentGaps(competitorDocs, ownDocs, { limit: 12 }) : []

  const snap = (label: string, s?: SiteIntel, b?: BskyIntel): SocialSnapshot => ({ label, url: s?.url, og: s?.og, frequency: s?.frequency?.count && s.frequency.count >= 2 ? s.frequency : b?.frequency ?? s?.frequency, bluesky: b ? { profile: b.profile, posts: b.posts } : undefined })
  const reports: PublicIntelResult['reports'] = []
  const add = (label: string, doc: ReportDoc) => reports.push({ id: doc.id, label, doc })
  if (own || ownBluesky) add('Social presence assessment', socialPresenceAssessment(snap('Your business', own, ownBluesky)))
  if (competitor || competitorBluesky) add('Social competitor assessment', socialCompetitorAssessment(own || ownBluesky ? snap('Your business', own, ownBluesky) : null, snap('Competitor', competitor, competitorBluesky)))
  if (competitorDocs.length) add('Content gap report', contentGapReport(gaps, topics, competitor?.og?.ogSiteName ?? competitor?.url ?? 'competitor', { competitorDocs: competitorDocs.length, ownDocs: ownDocs.length }))
  const freqs = [
    ...(competitor?.frequency ? [{ label: 'Competitor feed', frequency: competitor.frequency }] : []), ...(competitorBluesky ? [{ label: 'Competitor on Bluesky', frequency: competitorBluesky.frequency }] : []),
    ...(own?.frequency ? [{ label: 'Your feed', frequency: own.frequency }] : []), ...(ownBluesky ? [{ label: 'You on Bluesky', frequency: ownBluesky.frequency }] : []),
  ]
  add('Publishing frequency report', publishingFrequencyReport(freqs))
  if (own?.og) add('Social sharing improvements (your site)', ogImprovementReport(own.og, 'your page'))
  if (competitor?.og) add('Social sharing preview (competitor)', ogImprovementReport(competitor.og, 'competitor page'))
  if (news) add('News mentions', newsSection(news.articles, news.query))

  for (const s of [competitor, own]) if (s) notices.push(...s.notices)
  return {
    ok: true, generatedAt: nowIso, competitor, own, competitorBluesky, ownBluesky, news, topics, gaps, reports, notices,
    limits: [PRIVATE_ANALYTICS_NOTE, 'All findings are indicative and based on a small public sample. Bluesky data is read from its public AppView without logging in. News data is credited to GDELT.'],
  }
}
