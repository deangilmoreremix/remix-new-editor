/**
 * Content extractors for a prospect's own pages: products/services/prices, offers, testimonials, FAQs,
 * calls to action, headlines, and blog / feed links. Everything here is DISCOVERED: it is read from HTML
 * that was already fetched (robots.txt honoured by the caller) and carries the page it came from.
 * Nothing is inferred or invented. A missing section means "not found on the pages we read", not "absent".
 */
import * as cheerio from 'cheerio'

export type ContentMethod = 'json-ld' | 'microdata' | 'markup' | 'page-text'

export interface ContentItem {
  text: string
  sourceUrl: string
  method: ContentMethod
}
export interface PricedItem extends ContentItem {
  /** What is sold (a product or a service). */
  name: string
  /** The price exactly as published, e.g. "$35" or "from $120". */
  price?: string
  currency?: string
  kind: 'product' | 'service' | 'unknown'
}
export interface Testimonial extends ContentItem { author?: string; rating?: number }
export interface FaqItem extends ContentItem { question: string; answer: string }
export interface CtaItem extends ContentItem { href?: string }
export interface LinkItem { text: string; href: string; sourceUrl: string }
export interface FeedLink { href: string; title?: string; type: 'rss' | 'atom'; sourceUrl: string }

export interface SiteContent {
  headlines: ContentItem[]
  ctas: CtaItem[]
  products: PricedItem[]
  offers: ContentItem[]
  testimonials: Testimonial[]
  faqs: FaqItem[]
  blogLinks: LinkItem[]
  feedLinks: FeedLink[]
}

export const SITE_CONTENT_CAPS = { headlines: 12, ctas: 12, products: 30, offers: 10, testimonials: 10, faqs: 15, blogLinks: 15, feedLinks: 5 } as const

export const emptySiteContent = (): SiteContent => ({ headlines: [], ctas: [], products: [], offers: [], testimonials: [], faqs: [], blogLinks: [], feedLinks: [] })

const clean = (s: string | undefined | null, max = 300): string => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

const CTA_RE = /\b(book(?: now| online| a)?|call(?: us| now| today)?|get (?:a |your )?(?:free )?(?:quote|estimate|started|offer|demo)|request (?:a |an )?\w*|contact(?: us)?|order(?: now| online)?|buy(?: now)?|shop(?: now)?|schedule(?:\s\w+)?|sign[ -]?up|subscribe|reserve|free (?:consultation|estimate|trial|quote)|start (?:now|free|today)|learn more|find out more|try (?:it )?free|visit us|get directions|apply now|join(?: now| today)?)\b/i
const OFFER_RE = /\b(\d{1,2}\s?%\s?off|\$\s?\d+(?:\.\d{2})?\s?off|free (?:consultation|estimate|shipping|delivery|trial|quote|inspection)|special offers?|limited[- ]time|coupon|promo(?:tion)?(?: code)?|discount|bogo|buy one,? get one|save (?:up to )?\$?\d+|% off)\b/i
const PRICE_RE = /(?:(?:from|starting at|starts at|only|as low as)\s+)?(?:US\$|CA\$|A\$|[$€£])\s?\d[\d,]*(?:\.\d{1,2})?(?:\s?[-–]\s?(?:US\$|CA\$|A\$|[$€£])?\s?\d[\d,]*(?:\.\d{1,2})?)?/i
const BLOG_PATH = /\/(blog|news|articles?|insights|journal|stories|updates|resources|posts?)(\/|$)/i
const CURRENCY_BY_SYMBOL: Record<string, string> = { $: 'USD', '€': 'EUR', '£': 'GBP' }

function jsonLdNodes($: cheerio.CheerioAPI): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = []
  const walk = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(walk)
    if (n && typeof n === 'object') {
      const o = n as Record<string, unknown>
      out.push(o)
      if (o['@graph']) walk(o['@graph'])
      for (const k of ['mainEntity', 'itemListElement', 'hasOfferCatalog', 'review', 'offers', 'acceptedAnswer']) if (o[k]) walk(o[k])
    }
  }
  $('script[type="application/ld+json"]').each((_, el) => {
    try { walk(JSON.parse($(el).contents().text())) } catch { /* malformed JSON-LD is ignored */ }
  })
  return out
}
const typesOf = (o: Record<string, unknown>): string[] => ([] as unknown[]).concat(o['@type'] ?? []).map(String)
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')

export function extractSiteContent(html: string, pageUrl: string): SiteContent {
  const $ = cheerio.load(html)
  const out = emptySiteContent()
  const abs = (href: string | undefined): string | undefined => {
    if (!href) return undefined
    try { const u = new URL(href, pageUrl); return /^https?:$/.test(u.protocol) ? u.toString() : undefined } catch { return undefined }
  }
  const nodes = jsonLdNodes($)

  // ---- Headlines
  const title = clean($('title').first().text(), 160)
  if (title) out.headlines.push({ text: title, sourceUrl: pageUrl, method: 'markup' })
  const ogTitle = clean($('meta[property="og:title"]').attr('content'), 160)
  if (ogTitle && ogTitle !== title) out.headlines.push({ text: ogTitle, sourceUrl: pageUrl, method: 'markup' })
  $('h1, h2').slice(0, 14).each((_, el) => {
    const t = clean($(el).text(), 160)
    if (t.length >= 4) out.headlines.push({ text: t, sourceUrl: pageUrl, method: 'markup' })
  })

  // ---- Calls to action
  $('a[href], button, input[type="submit"]').each((_, el) => {
    const $el = $(el)
    const t = clean($el.is('input') ? $el.attr('value') : $el.text(), 60)
    if (t.length < 3 || t.length > 40 || !CTA_RE.test(t)) return
    const href = el.tagName === 'a' ? abs($el.attr('href')) : undefined
    if (href && /^(mailto|tel):/i.test($el.attr('href') ?? '')) { out.ctas.push({ text: t, href: $el.attr('href'), sourceUrl: pageUrl, method: 'markup' }); return }
    out.ctas.push({ text: t, ...(href ? { href } : {}), sourceUrl: pageUrl, method: 'markup' })
  })

  // ---- Products / services / prices
  for (const n of nodes) {
    const types = typesOf(n)
    const isProduct = types.includes('Product'); const isService = types.includes('Service')
    if (!isProduct && !isService && !types.includes('Offer')) continue
    const name = clean(str(n.name) || str((n.itemOffered as Record<string, unknown> | undefined)?.name), 120)
    const offerRaw = types.includes('Offer') ? n : ([] as unknown[]).concat(n.offers ?? [])[0]
    const offer = (offerRaw && typeof offerRaw === 'object' ? offerRaw : {}) as Record<string, unknown>
    const priceVal = str(offer.price) || str(offer.lowPrice)
    const currency = str(offer.priceCurrency)
    if (!name) continue
    out.products.push({
      name, text: name, sourceUrl: pageUrl, method: 'json-ld', kind: isService ? 'service' : isProduct ? 'product' : 'unknown',
      ...(priceVal ? { price: currency ? `${priceVal} ${currency}` : priceVal } : {}), ...(currency ? { currency } : {}),
    })
    const desc = clean(str(offer.description), 200)
    if (types.includes('Offer') && desc && OFFER_RE.test(desc)) out.offers.push({ text: desc, sourceUrl: pageUrl, method: 'json-ld' })
  }
  // A "Name .... $35" row in a list, table row or price element: text-level evidence, lower method.
  $('li, tr, .price, [class*="price" i], [class*="menu-item" i], [class*="service" i] p').slice(0, 400).each((_, el) => {
    if (out.products.length >= SITE_CONTENT_CAPS.products * 2) return
    const text = clean($(el).text(), 160)
    const m = PRICE_RE.exec(text)
    if (!m || text.length > 140) return
    const name = clean(text.slice(0, m.index).replace(/[-–—:.…·|]+\s*$/, ''), 80)
    if (name.length < 3 || /^(from|starting at|only)$/i.test(name) || /^\d/.test(name)) return
    out.products.push({ name, text, price: m[0].trim(), kind: 'unknown', sourceUrl: pageUrl, method: 'page-text', ...(CURRENCY_BY_SYMBOL[m[0].replace(/^[^$€£]*([$€£]).*$/, '$1')] ? { currency: CURRENCY_BY_SYMBOL[m[0].replace(/^[^$€£]*([$€£]).*$/, '$1')] } : {}) })
  })
  // Services listed under a "Services" / "What we do" heading.
  $('h2, h3').each((_, h) => {
    if (!/^(our )?(services|what we (do|offer)|treatments|specialt(y|ies)|menu)\b/i.test(clean($(h).text(), 60))) return
    $(h).nextAll('ul, ol').first().children('li').slice(0, 12).each((__, li) => {
      const t = clean($(li).text(), 80)
      if (t.length >= 3) out.products.push({ name: t, text: t, kind: 'service', sourceUrl: pageUrl, method: 'markup' })
    })
  })

  // ---- Offers / promotions (short banner-like text only)
  $('h1, h2, h3, h4, p, strong, .banner, [class*="promo" i], [class*="offer" i], [class*="announcement" i]').slice(0, 300).each((_, el) => {
    const t = clean($(el).text(), 200)
    if (t.length >= 8 && t.length <= 160 && OFFER_RE.test(t)) out.offers.push({ text: t, sourceUrl: pageUrl, method: 'page-text' })
  })

  // ---- Testimonials
  for (const n of nodes) {
    if (!typesOf(n).includes('Review')) continue
    const body = clean(str(n.reviewBody) || str(n.description), 400)
    if (body.length < 20) continue
    const author = n.author && typeof n.author === 'object' ? clean(str((n.author as Record<string, unknown>).name), 80) : clean(str(n.author), 80)
    const rv = n.reviewRating && typeof n.reviewRating === 'object' ? Number(str((n.reviewRating as Record<string, unknown>).ratingValue)) : NaN
    out.testimonials.push({ text: body, sourceUrl: pageUrl, method: 'json-ld', ...(author ? { author } : {}), ...(Number.isFinite(rv) ? { rating: rv } : {}) })
  }
  $('blockquote, [class*="testimonial" i], [id*="testimonial" i], [itemprop="review"]').slice(0, 30).each((_, el) => {
    const $el = $(el)
    if ($el.parents('blockquote, [class*="testimonial" i]').length) return
    const cite = clean($el.find('cite, [class*="author" i], [class*="name" i], footer, figcaption').first().text(), 80)
    const body = clean($el.find('p').first().text() || $el.text(), 400).replace(cite, '').trim()
    if (body.length >= 20 && body.length <= 400) out.testimonials.push({ text: body, sourceUrl: pageUrl, method: 'markup', ...(cite ? { author: cite.replace(/^[-–—~\s]+/, '') } : {}) })
  })

  // ---- FAQs
  for (const n of nodes) {
    if (!typesOf(n).includes('Question')) continue
    const q = clean(str(n.name), 200)
    const a = n.acceptedAnswer && typeof n.acceptedAnswer === 'object' ? clean(cheerio.load(`<div>${str((n.acceptedAnswer as Record<string, unknown>).text)}</div>`).text(), 500) : ''
    if (q && a) out.faqs.push({ question: q, answer: a, text: q, sourceUrl: pageUrl, method: 'json-ld' })
  }
  $('details').slice(0, 30).each((_, d) => {
    const q = clean($(d).children('summary').first().text(), 200)
    const a = clean($(d).clone().children('summary').remove().end().text(), 500)
    if (q && a) out.faqs.push({ question: q, answer: a, text: q, sourceUrl: pageUrl, method: 'markup' })
  })
  $('dl').slice(0, 5).each((_, dl) => {
    $(dl).children('dt').slice(0, 15).each((__, dt) => {
      const q = clean($(dt).text(), 200); const a = clean($(dt).next('dd').text(), 500)
      if (q.endsWith('?') && a) out.faqs.push({ question: q, answer: a, text: q, sourceUrl: pageUrl, method: 'markup' })
    })
  })
  $('h2, h3, h4').slice(0, 60).each((_, h) => {
    const q = clean($(h).text(), 200)
    if (!q.endsWith('?') || q.length < 8) return
    const a = clean($(h).next('p, div').first().text(), 500)
    if (a.length >= 10) out.faqs.push({ question: q, answer: a, text: q, sourceUrl: pageUrl, method: 'markup' })
  })

  // ---- Blog posts and feeds
  $('link[rel="alternate"]').each((_, l) => {
    const type = ($(l).attr('type') ?? '').toLowerCase()
    const href = abs($(l).attr('href'))
    if (!href || !/application\/(rss|atom)\+xml/.test(type)) return
    out.feedLinks.push({ href, type: type.includes('atom') ? 'atom' : 'rss', sourceUrl: pageUrl, ...(clean($(l).attr('title'), 100) ? { title: clean($(l).attr('title'), 100) } : {}) })
  })
  $('a[href]').each((_, a) => {
    const href = abs($(a).attr('href'))
    if (!href) return
    let path = ''
    try { path = new URL(href).pathname } catch { return }
    const text = clean($(a).text(), 120)
    // A post link has something after the section (/blog/my-post), a section link is /blog itself.
    if (BLOG_PATH.test(path) && text.length >= 8 && path.split('/').filter(Boolean).length >= 2) out.blogLinks.push({ text, href, sourceUrl: pageUrl })
  })
  return out
}

const keyOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9$%]+/g, ' ').trim()

function dedupe<T>(items: T[], key: (t: T) => string, cap: number): T[] {
  const seen = new Set<string>(); const out: T[] = []
  for (const it of items) {
    const k = key(it)
    if (!k || seen.has(k)) continue
    seen.add(k); out.push(it)
    if (out.length >= cap) break
  }
  return out
}

/** Merge per-page content: de-duplicated by normalised text, structured (json-ld) items kept ahead of page-text ones, each section capped. */
export function mergeSiteContent(list: SiteContent[]): SiteContent {
  const rank = (m: ContentMethod) => (m === 'json-ld' ? 0 : m === 'microdata' ? 1 : m === 'markup' ? 2 : 3)
  const cat = <K extends keyof SiteContent>(k: K) => list.flatMap((c) => c[k] as unknown[]) as SiteContent[K]
  const byRank = <T extends { method: ContentMethod }>(a: T[]) => [...a].sort((x, y) => rank(x.method) - rank(y.method))
  return {
    headlines: dedupe(cat('headlines'), (h) => keyOf(h.text), SITE_CONTENT_CAPS.headlines),
    ctas: dedupe(cat('ctas'), (c) => keyOf(c.text), SITE_CONTENT_CAPS.ctas),
    products: dedupe(byRank(cat('products')), (p) => keyOf(`${p.name} ${p.price ?? ''}`), SITE_CONTENT_CAPS.products),
    offers: dedupe(byRank(cat('offers')), (o) => keyOf(o.text), SITE_CONTENT_CAPS.offers),
    testimonials: dedupe(byRank(cat('testimonials')), (t) => keyOf(t.text).slice(0, 80), SITE_CONTENT_CAPS.testimonials),
    faqs: dedupe(byRank(cat('faqs')), (f) => keyOf(f.question), SITE_CONTENT_CAPS.faqs),
    blogLinks: dedupe(cat('blogLinks'), (l) => l.href, SITE_CONTENT_CAPS.blogLinks),
    feedLinks: dedupe(cat('feedLinks'), (f) => f.href, SITE_CONTENT_CAPS.feedLinks),
  }
}

export const siteContentIsEmpty = (c: SiteContent | undefined): boolean => !c || Object.values(c).every((v) => !(v as unknown[]).length)
