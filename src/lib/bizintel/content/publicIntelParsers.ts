/**
 * Parsers for public data about a brand: Open Graph tags, feeds, Bluesky public AppView JSON, and GDELT DOC 2.0 JSON.
 * Server-side only (cheerio and rss-parser). Every function is pure: text in, structured data out.
 */
import * as cheerio from 'cheerio'
import Parser from 'rss-parser'

export interface OgData {
  url: string
  htmlTitle?: string
  metaDescription?: string
  canonical?: string
  ogTitle?: string
  ogDescription?: string
  ogImage?: string
  ogImageWidth?: number
  ogImageHeight?: number
  ogImageAlt?: string
  ogType?: string
  ogUrl?: string
  ogSiteName?: string
  ogLocale?: string
  twitterCard?: string
  twitterTitle?: string
  twitterDescription?: string
  twitterImage?: string
  favicon?: string
}

const abs = (v: string | undefined, base: string): string | undefined => {
  if (!v || !v.trim()) return undefined
  try { return new URL(v.trim(), base).toString() } catch { return undefined }
}
const num = (v: string | undefined): number | undefined => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : undefined }

export function parseOpenGraph(html: string, pageUrl: string): OgData {
  const $ = cheerio.load(html)
  const meta = (attr: 'property' | 'name', key: string): string | undefined => {
    const el = $(`meta[${attr}="${key}"]`).first()
    const v = el.attr('content')
    return v && v.trim() ? v.trim() : undefined
  }
  const icon = $('link[rel~="icon"], link[rel="shortcut icon"]').first().attr('href')
  return {
    url: pageUrl,
    htmlTitle: $('title').first().text().replace(/\s+/g, ' ').trim() || undefined,
    metaDescription: meta('name', 'description'),
    canonical: abs($('link[rel="canonical"]').first().attr('href'), pageUrl),
    ogTitle: meta('property', 'og:title'),
    ogDescription: meta('property', 'og:description'),
    ogImage: abs(meta('property', 'og:image') ?? meta('property', 'og:image:url'), pageUrl),
    ogImageWidth: num(meta('property', 'og:image:width')),
    ogImageHeight: num(meta('property', 'og:image:height')),
    ogImageAlt: meta('property', 'og:image:alt'),
    ogType: meta('property', 'og:type'),
    ogUrl: abs(meta('property', 'og:url'), pageUrl),
    ogSiteName: meta('property', 'og:site_name'),
    ogLocale: meta('property', 'og:locale'),
    twitterCard: meta('name', 'twitter:card'),
    twitterTitle: meta('name', 'twitter:title'),
    twitterDescription: meta('name', 'twitter:description'),
    twitterImage: abs(meta('name', 'twitter:image'), pageUrl),
    favicon: abs(icon, pageUrl),
  }
}

/** Feed addresses advertised in <link rel="alternate">. */
export function discoverFeeds(html: string, pageUrl: string): string[] {
  const $ = cheerio.load(html)
  const out: string[] = []
  $('link[rel~="alternate"]').each((_i, el) => {
    const type = ($(el).attr('type') ?? '').toLowerCase()
    if (!/(rss\+xml|atom\+xml|feed\+json|application\/json)/.test(type) && !/rss|atom|feed/.test(type)) return
    const href = abs($(el).attr('href'), pageUrl)
    if (href && !out.includes(href)) out.push(href)
  })
  return out
}

export const COMMON_FEED_PATHS = ['/feed', '/feed.xml', '/rss.xml', '/blog/feed', '/atom.xml']

export interface FeedItem { title: string; link?: string; isoDate?: string; summary?: string; categories: string[] }
export interface FeedData { title?: string; link?: string; items: FeedItem[]; format: 'rss/atom' | 'json' }

const stripTags = (s: string | undefined): string => cheerio.load(`<p>${s ?? ''}</p>`)('p').text().replace(/\s+/g, ' ').trim()
const validDate = (s: string | undefined): string | undefined => { if (!s) return undefined; const t = Date.parse(s); return Number.isFinite(t) ? new Date(t).toISOString() : undefined }

export async function parseFeed(body: string): Promise<FeedData> {
  const text = body.replace(/^\uFEFF/, '').trim()
  if (text.startsWith('{')) {
    const j = JSON.parse(text) as { title?: string; home_page_url?: string; items?: Array<{ title?: string; url?: string; date_published?: string; date_modified?: string; summary?: string; content_text?: string; tags?: string[] }> }
    if (!Array.isArray(j.items)) throw new Error('Not a JSON Feed')
    return { format: 'json', title: j.title, link: j.home_page_url, items: j.items.slice(0, 100).map((i) => ({ title: stripTags(i.title), link: i.url, isoDate: validDate(i.date_published ?? i.date_modified), summary: stripTags(i.summary ?? i.content_text).slice(0, 400), categories: i.tags ?? [] })) }
  }
  const parser = new Parser()
  const feed = await parser.parseString(text)
  return {
    format: 'rss/atom', title: feed.title, link: feed.link,
    items: (feed.items ?? []).slice(0, 100).map((i) => ({
      title: stripTags(i.title), link: i.link, isoDate: validDate(i.isoDate ?? i.pubDate),
      summary: stripTags(i.contentSnippet ?? i.content ?? (i as { summary?: string }).summary).slice(0, 400), categories: (i.categories ?? []).map(String),
    })),
  }
}

export interface BskyProfile { handle: string; did?: string; displayName?: string; description?: string; followers: number; follows: number; posts: number; createdAt?: string }
export interface BskyPost { text: string; createdAt?: string; likes: number; reposts: number; replies: number; quotes: number; hasLink: boolean; hasMedia: boolean; hashtags: string[]; isRepost: boolean }

const int = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

export function parseBlueskyProfile(json: unknown): BskyProfile {
  const j = json as Record<string, unknown>
  if (!j || typeof j.handle !== 'string') throw new Error('Not a Bluesky profile')
  return { handle: j.handle, did: typeof j.did === 'string' ? j.did : undefined, displayName: typeof j.displayName === 'string' ? j.displayName : undefined, description: typeof j.description === 'string' ? j.description : undefined, followers: int(j.followersCount), follows: int(j.followsCount), posts: int(j.postsCount), createdAt: typeof j.createdAt === 'string' ? j.createdAt : undefined }
}

export function parseBlueskyFeed(json: unknown): BskyPost[] {
  const feed = (json as { feed?: unknown[] })?.feed
  if (!Array.isArray(feed)) throw new Error('Not a Bluesky author feed')
  return feed.map((entry) => {
    const e = entry as { post?: Record<string, any>; reason?: { $type?: string } }
    const post = e.post ?? {}
    const rec = (post.record ?? {}) as { text?: string; createdAt?: string; facets?: Array<{ features?: Array<{ $type?: string }> }>; embed?: { $type?: string } }
    const text = typeof rec.text === 'string' ? rec.text : ''
    const features = (rec.facets ?? []).flatMap((f) => f.features ?? [])
    const embedType = String(post.embed?.$type ?? rec.embed?.$type ?? '')
    return {
      text, createdAt: validDate(rec.createdAt ?? post.indexedAt), likes: int(post.likeCount), reposts: int(post.repostCount), replies: int(post.replyCount), quotes: int(post.quoteCount),
      hasLink: features.some((f) => f.$type === 'app.bsky.richtext.facet#link') || /https?:\/\//.test(text) || /external/.test(embedType),
      hasMedia: /images|video/.test(embedType),
      hashtags: (text.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((h) => h.toLowerCase()),
      isRepost: e.reason?.$type === 'app.bsky.feed.defs#reasonRepost',
    }
  })
}

export interface GdeltArticle { title: string; url: string; domain?: string; language?: string; country?: string; seenAt?: string }
export interface GdeltResult { articles: GdeltArticle[]; error?: string }

/** "20241201T123000Z" -> ISO. */
export function gdeltDate(s: string | undefined): string | undefined {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(s ?? '')
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.000Z` : undefined
}

/** GDELT answers plain text (not JSON) for a bad query or when throttled; that is returned as an error, not thrown. */
export function parseGdelt(body: string): GdeltResult {
  const t = body.trim()
  if (!t) return { articles: [] }
  if (!t.startsWith('{')) return { articles: [], error: t.slice(0, 200) }
  const j = JSON.parse(t) as { articles?: Array<Record<string, string>> }
  return {
    articles: (j.articles ?? []).map((a) => ({ title: a.title ?? '', url: a.url ?? '', domain: a.domain, language: a.language, country: a.sourcecountry, seenAt: gdeltDate(a.seendate) })).filter((a) => a.title && /^https?:\/\//.test(a.url)),
  }
}
