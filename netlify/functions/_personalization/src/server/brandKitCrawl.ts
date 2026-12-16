/**
 * Brand Kit crawl: reads a business's home page plus a few of its own pages (About, Products/Services,
 * Reviews, Team) and boils them down to a brand profile: fonts, tone of voice, what the business offers,
 * testimonials, and more images.
 *
 * Free and static: every page goes through `fetchPageWithFinalUrl`, which validates the destination and every
 * redirect hop (SSRF guard). No browser, no paid crawler, no AI call. Only links on the SAME site are followed
 * and at most MAX_SUBPAGES of them. Nothing is invented: tone is a keyword reading of the site's own words and
 * is reported as inferred.
 */
import * as cheerio from 'cheerio'
import { fetchPageWithFinalUrl, fetchStylesheet, fetchTextFile } from './discoverAssets'
import { robotsFromResponse, type RobotsRules } from './businessEnrichment/robots'
import { parseBrandHtml } from './brandStaticScrape'
import { extractEmbeddedImageUrls, looksJsRendered } from './pageSignals'

export const MAX_SUBPAGES = 4
const MAX_IMAGES = 40
const MAX_OFFERINGS = 12

/** Cart, error, pricing-tier and marketing-claim text that sits in headings but is not something the business offers. */
const NOT_OFFER_PHRASE = /(added to (your )?(cart|bag|basket)|add to (cart|bag|basket)|your (cart|bag|basket)|nothing to see|uh-?oh|oops|page (not found|can.?t be found)|not found|\b404\b|something went wrong|sold out|out of stock|coming soon|free shipping|% off|\bsave \d|risk-?free|cancel anytime|money.?back|no (long-term|credit card|contract)|lock-?in|sign (up|in)|log ?in|subscribe|newsletter|cookie|privacy|terms|frequently asked|\bfaqs?\b|how it works|why (choose|us)|what (we|you)|learn more|read more|get started|view all|shop all|see all)/i
const PRICING_TIER = /^(free|basic|standard|premium|pro|plus|starter|essentials?|enterprise|business|team|growth|essential|advanced|ultimate)( plan)?$/i

/** Pure: a heading or structured-data name that reads like a product or service, not a sentence, claim or UI message. */
const FIRST_SECOND_PERSON = /(^|\s)(i|i'm|we|we're|you|you're|your|our|my|us)(\s|['’]|$)/i
const NOT_A_NAME = /(…|\.\.\.|\bhere (are|is)\b|\b(results?|questions?|information|recalls?|important|guest services|disability|parking|main gate|directions|admission|hours)\b|^(customize|work with|look ?up|get|see|find|learn|build|create|discover|start|try|meet|join)\b|\b\w+(es|s) (the|a|an|your|our|every)\b)/i

export function looksLikeOffering(raw: string): boolean {
  const t = clean(String(raw || ''))
  if (t.length < 3 || t.length > 60) return false
  if (/[.!?:]$/.test(t)) return false // sentences and questions
  if (t.split(' ').length > 7) return false
  if (FIRST_SECOND_PERSON.test(t) || NOT_A_NAME.test(t)) return false // reads as a sentence, a message or site furniture
  if ((t.match(/,/g) || []).length >= 2) return false // a list of claims, not a name
  if (NOT_OFFER_PHRASE.test(t) || PRICING_TIER.test(t)) return false
  return true
}
const MAX_TESTIMONIALS = 4

export type PageKind = 'home' | 'about' | 'products' | 'services' | 'reviews' | 'team' | 'contact'

/** Path/anchor keywords → page kind, most useful first. */
const KINDS: { kind: PageKind; re: RegExp }[] = [
  { kind: 'about', re: /\b(about|our[-_ ]story|who[-_ ]we[-_ ]are|company|mission)\b/i },
  { kind: 'products', re: /\b(products?|shop|store|menu|catalog(ue)?|collections?|rooms|packages|pricing)\b/i },
  { kind: 'services', re: /\b(services?|what[-_ ]we[-_ ]do|solutions|treatments|offerings|specialt(y|ies))\b/i },
  { kind: 'reviews', re: /\b(reviews?|testimonials?|case[-_ ]stud(y|ies)|customers|results)\b/i },
  { kind: 'team', re: /\b(team|our[-_ ]people|staff|meet|crew)\b/i },
  { kind: 'contact', re: /\b(contact|contact[-_ ]us|find[-_ ]us|locations?|visit[-_ ]us|directions)\b/i },
]
const SKIP_PATH = /\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4|docx?|xlsx?)$|\/(cart|checkout|login|log-in|signin|sign-in|account|privacy|terms|cookie|careers?|jobs|blog|news|press|wp-admin|wp-login)\b/i

export interface SubpageLink { url: string; kind: PageKind }

const stripWww = (host: string) => host.replace(/^www\./i, '').toLowerCase()

/** Pure: the best same-site links to read next, one per kind first, at most `max`. */
export function pickSubpageLinks(html: string, baseUrl: string, max = MAX_SUBPAGES): SubpageLink[] {
  let base: URL
  try { base = new URL(baseUrl) } catch { return [] }
  const $ = cheerio.load(html)
  const best = new Map<string, { link: SubpageLink; score: number }>()
  $('a[href]').each((_i, el) => {
    const href = ($(el).attr('href') || '').trim()
    if (!href || href.startsWith('#') || /^(mailto|tel|javascript):/i.test(href)) return
    let u: URL
    try { u = new URL(href, base) } catch { return }
    if (!/^https?:$/.test(u.protocol) || stripWww(u.hostname) !== stripWww(base.hostname)) return
    u.hash = ''
    const path = u.pathname.replace(/\/+$/, '') || '/'
    if (path === '/' || path === (base.pathname.replace(/\/+$/, '') || '/') || SKIP_PATH.test(u.pathname)) return
    if (path.split('/').filter(Boolean).length > 3) return
    const label = `${path.replace(/[-_/]/g, ' ')} ${$(el).text().replace(/\s+/g, ' ').trim().slice(0, 40)}`
    const hit = KINDS.findIndex((k) => k.re.test(label))
    if (hit < 0) return
    const score = 100 - hit * 10 - Math.min(path.length, 40) / 4 + ($(el).closest('nav, header').length ? 5 : 0)
    const key = KINDS[hit].kind
    const cur = best.get(key)
    if (!cur || score > cur.score) best.set(key, { link: { url: u.href, kind: KINDS[hit].kind }, score })
  })
  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, max).map((v) => v.link)
}

// ── Tone ────────────────────────────────────────────────────────────────────────────────────────────────────
const TONE_WORDS: Record<string, RegExp> = {
  friendly: /\b(welcome|friendly|family|love|happy|care|together|community|we['’]re here|neighbou?r)\b/gi,
  professional: /\b(professional|expert|certified|licensed|experience|quality|reliable|trusted|industry|solutions)\b/gi,
  premium: /\b(luxury|premium|exclusive|bespoke|artisan|crafted|handcrafted|elegant|refined|finest)\b/gi,
  playful: /\b(fun|play|enjoy|delight|awesome|amazing|wow|yummy|treat|adventure|let['’]s)\b|!/gi,
  innovative: /\b(innovative|innovation|cutting[- ]edge|next[- ]gen|ai|smart|technology|future|platform|automation)\b/gi,
  bold: /\b(bold|powerful|unleash|dominate|fearless|strong|best|no\.?\s?1|#1|number one|ultimate)\b/gi,
  calm: /\b(calm|relax|peace|gentle|natural|wellness|mindful|soothing|organic|pure)\b/gi,
}
const PERSONALITY: Record<string, string> = {
  friendly: 'warm and approachable', professional: 'credible and dependable', premium: 'refined and upscale',
  playful: 'fun and energetic', innovative: 'modern and forward-looking', bold: 'confident and direct', calm: 'calm and reassuring',
}

/** Pure: the top tones found in a body of the site's own copy (needs real signal; otherwise empty). */
export function inferTone(text: string): { toneOfVoice: string[]; brandPersonality: string[] } {
  const sample = String(text || '').slice(0, 20000)
  if (sample.length < 120) return { toneOfVoice: [], brandPersonality: [] }
  const scored = Object.entries(TONE_WORDS)
    .map(([tone, re]) => ({ tone, n: (sample.match(re) || []).length }))
    .filter((t) => t.n >= 2)
    .sort((a, b) => b.n - a.n)
    .slice(0, 3)
  return { toneOfVoice: scored.map((t) => t.tone), brandPersonality: scored.map((t) => PERSONALITY[t.tone]) }
}

// ── JSON-LD facts (the site's own structured data) ───────────────────────────────────────────────────────────
export interface OrgFacts {
  socials: string[]
  phone: string
  email: string
  address: string
  foundedYear: string
}
export interface LdFacts { offerings: string[]; testimonials: string[]; org: OrgFacts }

const SOCIAL_HOST = /(^|\.)(facebook|instagram|twitter|x|linkedin|youtube|tiktok|pinterest|threads|github|vimeo|snapchat)\.(com|net)$/i
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v])
const text1 = (v: unknown): string => (typeof v === 'string' ? clean(v) : typeof v === 'object' && v && typeof (v as any).name === 'string' ? clean((v as any).name) : '')
const hasType = (node: any, ...types: string[]) => asArray(node?.['@type']).some((t) => types.includes(String(t)))

function flattenLd(input: unknown, out: any[] = []): any[] {
  for (const n of asArray(input)) {
    if (!n || typeof n !== 'object') continue
    out.push(n)
    flattenLd((n as any)['@graph'], out)
    for (const k of ['itemListElement', 'hasOfferCatalog', 'makesOffer', 'review', 'offers', 'itemOffered', 'mainEntity', 'contactPoint']) flattenLd((n as any)[k], out)
  }
  return out
}

/** Pure: offerings, customer reviews and organisation details the site declares in its own JSON-LD. */
export function extractJsonLdFacts(html: string): LdFacts {
  const $ = cheerio.load(html)
  const nodes: any[] = []
  $('script[type="application/ld+json"]').each((_i, el) => {
    try { flattenLd(JSON.parse($(el).contents().text() || 'null'), nodes) } catch { /* invalid JSON-LD: skip */ }
  })
  const offerings: string[] = []
  const testimonials: string[] = []
  const org: OrgFacts = { socials: [], phone: '', email: '', address: '', foundedYear: '' }
  const addOffer = (name: string) => { if (name.length >= 3 && name.length <= 90 && !offerings.includes(name)) offerings.push(name) }
  for (const n of nodes) {
    if (hasType(n, 'Product', 'Service', 'Course', 'SoftwareApplication')) addOffer(text1(n.name))
    if (hasType(n, 'Review')) {
      const body = clean(String(n.reviewBody || ''))
      const who = text1(n.author)
      if (body.length >= 20 && body.length <= 280 && !SELF_VOICE.test(body)) {
        const q = who ? `${body} — ${who}` : body
        if (!testimonials.includes(q)) testimonials.push(q)
      }
    }
    if (hasType(n, 'ContactPoint')) {
      if (!org.phone && typeof n.telephone === 'string') org.phone = clean(n.telephone).slice(0, 30)
      const mail = typeof n.email === 'string' ? n.email.replace(/^mailto:/i, '') : ''
      if (!org.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) org.email = mail.slice(0, 80)
    }
    if (hasType(n, 'Organization', 'LocalBusiness', 'Corporation', 'WebSite', 'Person') || asArray(n['@type']).some((t) => /Business|Store|Restaurant|Organization/.test(String(t)))) {
      for (const u of asArray(n.sameAs)) {
        try {
          const url = new URL(String(u))
          if (/^https?:$/.test(url.protocol) && SOCIAL_HOST.test(url.hostname) && !org.socials.includes(url.href)) org.socials.push(url.href)
        } catch { /* skip */ }
      }
      if (!org.phone && typeof n.telephone === 'string') org.phone = clean(n.telephone).slice(0, 30)
      if (!org.email && typeof n.email === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(n.email.replace(/^mailto:/i, ''))) org.email = n.email.replace(/^mailto:/i, '').slice(0, 80)
      if (!org.address && n.address) {
        const a = n.address
        org.address = typeof a === 'string' ? clean(a).slice(0, 160)
          : clean([a.streetAddress, a.addressLocality, a.addressRegion, a.postalCode, typeof a.addressCountry === 'string' ? a.addressCountry : ''].filter((x) => typeof x === 'string' && x).join(', ')).slice(0, 160)
      }
      if (!org.foundedYear && n.foundingDate) { const y = String(n.foundingDate).match(/\b(1[89]\d\d|20\d\d)\b/); if (y) org.foundedYear = y[1] }
    }
  }
  org.socials = org.socials.slice(0, 8)
  return { offerings: offerings.slice(0, 10), testimonials: testimonials.slice(0, 5), org }
}

// ── Contact details from plain page markup (tel: / mailto: links, microdata, <address>) ────────────────────
const siteDomain = (u: string) => { try { return stripWww(new URL(u).hostname).split('.').slice(-2).join('.') } catch { return '' } }
const BAD_EMAIL = /(no-?reply|donotreply|do-not-reply|sentry|wixpress|example\.|@2x|\.(png|jpe?g|gif|svg|webp)$|^(u00|x)[0-9a-f]{4})/i

/** Pure: the phone, email and address a site shows as plain contact links and markup. Only an email on the site's own domain counts. */
export function extractContactFacts(html: string, pageUrl: string): Partial<OrgFacts> {
  const $ = cheerio.load(html)
  const out: Partial<OrgFacts> = {}
  const own = siteDomain(pageUrl)
  const tel = $('a[href^="tel:" i]').toArray().map((el) => decodeURIComponent(($(el).attr('href') || '').replace(/^tel:/i, '')).trim())
    .concat($('[itemprop="telephone"]').toArray().map((el) => clean($(el).attr('content') || $(el).text())))
  for (const t of tel) {
    const digits = t.replace(/\D/g, '')
    if (digits.length >= 7 && digits.length <= 15 && /^[+\d\s().-]+$/.test(t)) { out.phone = t.slice(0, 30); break }
  }
  const mails = $('a[href^="mailto:" i]').toArray().map((el) => decodeURIComponent(($(el).attr('href') || '').replace(/^mailto:/i, '').split('?')[0]).trim().toLowerCase())
    .concat($('[itemprop="email"]').toArray().map((el) => clean($(el).attr('content') || $(el).text()).toLowerCase()))
  for (const m of mails) {
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m) && !BAD_EMAIL.test(m) && own && m.split('@')[1].endsWith(own)) { out.email = m.slice(0, 80); break }
  }
  const street = clean($('[itemprop="streetAddress"]').first().text())
  if (street) {
    out.address = clean([street, $('[itemprop="addressLocality"]').first().text(), $('[itemprop="addressRegion"]').first().text(), $('[itemprop="postalCode"]').first().text()].filter(Boolean).join(', ')).slice(0, 160)
  } else {
    const a = clean($('address').first().text())
    if (a.length >= 10 && a.length <= 160 && /\d/.test(a)) out.address = a
  }
  return out
}

// ── Page facts ──────────────────────────────────────────────────────────────────────────────────────────────
export interface PageFacts {
  url: string
  kind: PageKind
  title: string
  headings: string[]
  quotes: string[]
  text: string
  images: string[]
  fonts: string[]
  styleLinks: string[]
  ld: LdFacts
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()
const GENERIC_HEADING = /^(home|menu|about( us)?|contact( us)?|services?|products?|shop|search|cart|login|sign in|subscribe|newsletter|follow us|our (services|products|team|story)|reviews?|testimonials?|faq|footer)$/i
/** Calls to action, utility links and site chrome that are not something the business offers. */
const CTA_HEADING = /^(get|download|receive|subscribe|sign|join|follow|view|see|learn|read|find|call|email|book|request|contact|visit|shop all|start|try|watch|explore|discover|connect|stay|store locator|our social|social communities|help|support|privacy|terms|cookie|accessibility|careers?)\b|\b(store locator|social communities|get in touch|newsletter|special offers|recipe app|back to top)\b/i
/** Account, cart and corporate-section headings ("My Account", "Industry Involvement") are not products or services. */
const NOT_AN_OFFER = /^(my |your )?(account|orders?|order status|wish ?list|cart|basket|checkout|log ?in|register)\b|\b(involvement|sustainability|investors?|newsroom|governance|corporate responsibility|diversity)\b/i
/** A business talking about itself is not a customer testimonial. */
const SELF_VOICE = /^(we|our|at [A-Z])\b|\b(our mission|we['’]re (on|here|a)|we believe|we are)\b/i
/** Parts of a page that are navigation and chrome, not the business's own content. */
const CHROME = 'nav, header, footer, aside, form, [role="navigation"], [role="banner"], [role="contentinfo"], [class*="cookie" i], [class*="newsletter" i], [class*="subscribe" i], [id*="cookie" i], [class*="footer" i], [class*="breadcrumb" i]'

/** Pure: headings, testimonial quotes, copy, images, fonts and stylesheet links of one page. */
export function extractPageFacts(html: string, pageUrl: string, kind: PageKind): PageFacts {
  const parsed = parseBrandHtml(html, pageUrl)
  const ld = extractJsonLdFacts(html)
  const contact = extractContactFacts(html, pageUrl) // plain links and markup fill what the structured data did not say
  ld.org.phone ||= contact.phone || ''
  ld.org.email ||= contact.email || ''
  ld.org.address ||= contact.address || ''
  const $ = cheerio.load(html)
  const styleLinks: string[] = []
  $('link[rel~="stylesheet"][href]').each((_i, el) => {
    try { styleLinks.push(new URL($(el).attr('href') || '', pageUrl).href) } catch { /* skip */ }
  })
  $('script, style, noscript, svg, template').remove()

  // Quotes first (they can sit in a footer-ish block), by clear testimonial markup only.
  const quotes: string[] = []
  const addQuote = (raw: string) => {
    const t = clean(raw).replace(/^["“”']+|["“”']+$/g, '')
    if (t.length >= 40 && t.length <= 280 && !SELF_VOICE.test(t) && !quotes.includes(t)) quotes.push(t)
  }
  $('[itemprop="reviewBody"], [class*="testimonial" i] blockquote, [class*="testimonial" i] p, [class*="review" i] blockquote, [class*="review" i] p').each((_i, el) => addQuote($(el).text()))
  // A plain blockquote counts only with an attribution (a customer's name), so a pull quote is not mistaken for one.
  $('blockquote').each((_i, el) => {
    if ($(el).find('cite, footer, figcaption').length || $(el).next('cite, figcaption').length || $(el).closest('figure').find('figcaption').length) {
      const copy = $(el).clone()
      copy.find('cite, footer, figcaption').remove()
      addQuote(copy.text())
    }
  })

  $(CHROME).remove()
  const headings: string[] = []
  $('h1, h2, h3').each((_i, el) => {
    const t = clean($(el).text())
    if (t.length >= 3 && t.length <= 90 && !GENERIC_HEADING.test(t) && !CTA_HEADING.test(t) && !NOT_AN_OFFER.test(t) && !headings.includes(t)) headings.push(t)
  })
  return { url: pageUrl, kind, title: parsed.title, headings: headings.slice(0, 30), quotes: quotes.slice(0, 8), text: parsed.bodyText, images: [...new Set([...parsed.images, ...extractEmbeddedImageUrls(html, pageUrl, 24).map((e) => e.url)])], fonts: parsed.fonts, styleLinks: styleLinks.slice(0, 12), ld }
}

export interface BrandProfile {
  pages: { url: string; kind: PageKind; title: string }[]
  fonts: string[]
  toneOfVoice: string[]
  brandPersonality: string[]
  aboutText: string
  offerings: string[]
  testimonials: string[]
  images: string[]
  /** Details the site declares about itself in structured data: social profiles, phone, email, address, founding year. */
  org: OrgFacts
  /** Which parts were reported by the site and which were inferred. */
  inferred: string[]
  /** True when the home page is mostly an empty JavaScript shell, so only part of the site could be read. */
  jsRendered: boolean
}

const GENERIC_FONT = /^(serif|sans[- ]serif|monospace|cursive|system-ui|ui[- ]sans[- ]serif|ui[- ]serif|-apple-system|blinkmacsystemfont|segoe ui|helvetica( neue)?|arial|times( new roman)?|georgia|verdana|tahoma|courier( new)?|roboto|inherit)$/i

/** Icon, symbol and UI-widget fonts are not brand typography. */
const ICON_FONT = /(awesome|icon|glyph|symbol|dashicons|material|\bfa\b|fa-|slick|swiper|emoji|genericons|ionicons|bootstrap)/i
const rawFontName = (raw: string) => raw.trim().replace(/^['"]|['"]$/g, '').replace(/\s+/g, ' ')
/** A lowercase code slug ("brandon-grotesque") becomes a name ("Brandon Grotesque"); real names are left alone. */
const prettyFont = (name: string) =>
  /^[a-z][a-z0-9]*([-_][a-z0-9]+)+$/.test(name)
    ? name.split(/[-_]/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
    : name
/** Same font however it is spelled: brandon-grotesque, Brandon Grotesque. */
const fontKey = (name: string) => name.toLowerCase().replace(/[-_\s]+/g, ' ').trim()
const usableFont = (name: string) => name.length >= 2 && name.length <= 40 && !/^(inherit|initial|unset|var\(|-)/i.test(name) && !GENERIC_FONT.test(name) && !ICON_FONT.test(name)

/**
 * Pure: brand font names from CSS. Fonts the site loads itself (@font-face) come first, then the most-used names in
 * font-family rules. Generic, system and icon fonts are left out.
 */
export function fontsFromCss(css: string): string[] {
  const text = String(css || '').slice(0, 800_000)
  const out: string[] = []
  const add = (n: string) => {
    const raw = rawFontName(n)
    if (!usableFont(raw)) return // judged on the original name: a prettified "sans-serif" would slip through
    const name = prettyFont(raw)
    if (!out.some((o) => fontKey(o) === fontKey(name))) out.push(name)
  }
  for (const m of text.matchAll(/@font-face\s*\{[^}]*?font-family\s*:\s*([^;}]+)/gi)) add(m[1])
  for (const m of text.matchAll(/@import[^;]*fonts\.googleapis\.com[^;]*family=([^&;'")]+)/gi)) add(decodeURIComponent(m[1].split(':')[0]).replace(/\+/g, ' '))
  const counts = new Map<string, number>()
  for (const m of text.replace(/@font-face\s*\{[^}]*\}/gi, '').matchAll(/font-family\s*:\s*([^;}{]+)/gi)) {
    for (const part of m[1].split(',').slice(0, 2)) {
      const name = rawFontName(part)
      if (usableFont(name)) counts.set(name, (counts.get(name) || 0) + 1)
    }
  }
  for (const [name] of [...counts.entries()].sort((a, b) => b[1] - a[1])) add(name)
  return out.slice(0, 6)
}

const STYLE_SKIP_HOST = /(googletagmanager|hotjar|intercom|zendesk|cookiebot|onetrust|fontawesome|typekit|cdnjs|jsdelivr|unpkg)/i
const MAX_STYLESHEETS = 3

/** Pure: which stylesheets to read for fonts: the site's own first, then its CDN, a few at most. */
export function pickStylesheets(links: string[], siteUrl: string): string[] {
  let host = ''
  try { host = stripWww(new URL(siteUrl).hostname) } catch { return [] }
  const seen = new Set<string>()
  const ok = links.filter((l) => {
    try {
      const u = new URL(l)
      if (!/^https?:$/.test(u.protocol) || STYLE_SKIP_HOST.test(u.hostname) || seen.has(u.href)) return false
      seen.add(u.href)
      return true
    } catch { return false }
  })
  const own = ok.filter((l) => stripWww(new URL(l).hostname) === host)
  const other = ok.filter((l) => stripWww(new URL(l).hostname) !== host)
  return [...own, ...other].slice(0, MAX_STYLESHEETS)
}

/** Pure: merge the facts of every page read into one profile. */
export function buildBrandProfile(pages: PageFacts[], cssFonts: string[] = [], jsRendered = false): BrandProfile {
  const fonts: string[] = []
  for (const f of [...cssFonts, ...pages.flatMap((p) => p.fonts)]) {
    const raw = rawFontName(f)
    if (!usableFont(raw)) continue
    const name = prettyFont(raw)
    if (!fonts.some((o) => fontKey(o) === fontKey(name))) fonts.push(name)
  }
  fonts.splice(6)
  const copy = pages.map((p) => p.text).join(' ')
  const tone = inferTone(copy)
  const about = pages.find((p) => p.kind === 'about')
  const aboutText = about ? about.text.slice(0, 600) : ''
  const ldOf = (p: PageFacts): LdFacts => p.ld || { offerings: [], testimonials: [], org: { socials: [], phone: '', email: '', address: '', foundedYear: '' } }
  const offerings = [...new Set([...pages.flatMap((p) => ldOf(p).offerings), ...pages.filter((p) => p.kind === 'products' || p.kind === 'services').flatMap((p) => p.headings)].filter(looksLikeOffering))].slice(0, MAX_OFFERINGS)
  const testimonials = [...new Set([...pages.flatMap((p) => ldOf(p).testimonials), ...pages.flatMap((p) => p.quotes)])].slice(0, MAX_TESTIMONIALS)
  const org: OrgFacts = { socials: [], phone: '', email: '', address: '', foundedYear: '' }
  for (const p of pages) {
    const o = ldOf(p).org
    for (const u of o.socials) if (!org.socials.includes(u)) org.socials.push(u)
    org.phone ||= o.phone; org.email ||= o.email; org.address ||= o.address; org.foundedYear ||= o.foundedYear
  }
  org.socials = org.socials.slice(0, 8)
  const images = [...new Set(pages.flatMap((p) => p.images))].slice(0, MAX_IMAGES)
  return {
    pages: pages.map((p) => ({ url: p.url, kind: p.kind, title: p.title })),
    fonts, ...tone, aboutText, offerings, testimonials, images, org,
    inferred: tone.toneOfVoice.length ? ['toneOfVoice', 'brandPersonality'] : [],
    jsRendered,
  }
}

/** Thrown when the site's robots.txt asks automated tools not to read it. */
export class RobotsBlockedError extends Error {
  constructor() { super('robots.txt disallows automated reading'); this.name = 'RobotsBlockedError' }
}

const ROBOTS_AGENT = 'OpenHiggsBoltBot'

/** The site's robots.txt rules. Unreachable or a server error means "do not read" (the polite default). */
async function readRobots(origin: string, deadlineAt: number): Promise<RobotsRules> {
  const r = await fetchTextFile(`${origin}/robots.txt`, deadlineAt)
  return robotsFromResponse(r.status, r.body, ROBOTS_AGENT)
}

const pathOf = (u: string) => { try { const x = new URL(u); return x.pathname + x.search } catch { return '/' } }

/** Reads the home page and up to MAX_SUBPAGES of the site's own pages. Null when the home page cannot be read. */
export async function crawlBrandSite(rawUrl: string, deadlineAt: number): Promise<BrandProfile | null> {
  let origin = ''
  try { origin = new URL(rawUrl).origin } catch { return null }
  const rules = await readRobots(origin, deadlineAt)
  if (rules.status === 'disallow-all' || !rules.isAllowed(pathOf(rawUrl) || '/')) throw new RobotsBlockedError()
  const home = await fetchPageWithFinalUrl(rawUrl, deadlineAt)
  if (!home) return null
  const facts: PageFacts[] = [extractPageFacts(home.html, home.finalUrl, 'home')]
  const links = pickSubpageLinks(home.html, home.finalUrl).filter((l) => rules.isAllowed(pathOf(l.url)))
  const pages = await Promise.all(links.map((l) => fetchPageWithFinalUrl(l.url, deadlineAt).then((p) => (p ? { p, l } : null)).catch(() => null)))
  for (const got of pages) if (got) facts.push(extractPageFacts(got.p.html, got.p.finalUrl, got.l.kind))
  // Fonts usually live in external stylesheets, so read a few (home page links, the site's own first).
  const sheets = await Promise.all(pickStylesheets(facts[0].styleLinks, home.finalUrl).map((u) => fetchStylesheet(u, deadlineAt).catch(() => null)))
  const cssFonts = [...new Set(sheets.flatMap((css) => (css ? fontsFromCss(css) : [])))]
  let jsRendered = false
  try { jsRendered = looksJsRendered(home.html).jsRendered } catch { jsRendered = false }
  return buildBrandProfile(facts, cssFonts, jsRendered)
}
