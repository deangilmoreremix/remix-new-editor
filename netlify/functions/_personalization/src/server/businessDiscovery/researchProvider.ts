/**
 * Research provider for selected businesses.
 *
 * Given a business website, this module:
 * 1. Verifies the website is reachable
 * 2. Extracts structured data (JSON-LD, Open Graph, Twitter cards)
 * 3. Extracts social links
 * 4. Enriches the client profile
 *
 * Uses inexpensive static HTTP first. No browser, no Firecrawl.
 *
 * SSRF: this module backs a public, unauthenticated route that fetches a
 * user-supplied URL. Every URL — the initial one and every redirect hop — is
 * validated against the centralized `src/lib/networkSafety.ts` gate
 * (protocol allowlist, hostname literal checks for every private / metadata /
 * ULA / link-local / unspecified form, and DNS resolution that validates
 * EVERY address the host currently resolves to, so DNS rebinding is
 * rejected). The validated address is then pinned to the outbound connection
 * via `safeRequestConfig`, so a DNS answer that flips between validation and
 * connect cannot redirect the socket to a private peer. Rejected targets
 * throw a `BlockedTargetError`; the public route maps those to HTTP 400.
 *
 * A `dns_resolution_failed` reason is treated as an unreachable host rather
 * than a security violation: the fetch is allowed to attempt the connection
 * and any resulting network failure is reported as `reachable: false`. This
 * preserves the public route's contract for genuinely dead public sites
 * (the caller is not malicious; the site is just down) while every literal,
 * metadata, private, CGNAT, ULA, link-local, IPv4-mapped and unspecified
 * destination, and every hostname that resolves to one, is still rejected
 * up front.
 *
 * Redirects are followed manually so every hop pays the same validation +
 * pinning price. axios' own redirect following is disabled
 * (`maxRedirects: 0`).
 */

import { SITE_PAGE_HEADERS, SITE_STYLESHEET_HEADERS } from '../../lib/siteRequestHeaders'
import { extractBrandColors, extractStylesheetUrls, htmlToMarkdown, type BrandColors } from '../pageSignals'
import axios, { type AxiosResponse } from 'axios'
import * as cheerio from 'cheerio'
import { sanitizeUrl } from '../discoverAssets'
import {
  checkDestination,
  safeRequestConfig,
  REDIRECT_STATUSES,
  MAX_REDIRECT_HOPS,
  NetworkSafetyError,
  SSRF_BLOCKED_MESSAGE,
} from '../../../src/lib/networkSafety'
import type { BusinessDiscoveryRecord } from './types'
import { detectBrandingAssets } from './videoMarketingSignals'
import { computeVideoOpportunityScore } from './businessScoring'

const REQUEST_TIMEOUT = 15_000
const MAX_HTML_BYTES = 2_000_000
/** Brand-colour stylesheet fetches: at most two, small and quick. */
const MAX_STYLESHEETS = 2
const STYLESHEET_TIMEOUT = 4_000
const MAX_STYLESHEET_BYTES = 400_000

/**
 * `/api/personalization/research-business` maps a thrown error message to an
 * HTTP status with `/not allowed|Private|Invalid/i` (→ 400) before it falls
 * back to 500, so every blocked target carries one of those substrings:
 * an unsafe URL is a caller mistake, never an internal failure.
 */
const BLOCKED_URL_MESSAGE = 'Blocked URL: private/unsafe target'

class BlockedTargetError extends Error {
  readonly blockedTarget = true
}

function blockedTargetError(reason: string): BlockedTargetError {
  return new BlockedTargetError(`${BLOCKED_URL_MESSAGE} (${reason}) is not allowed`)
}

function reasonOf(err: unknown): string {
  if (err instanceof NetworkSafetyError) return err.reason || 'blocked'
  return err instanceof Error ? err.message : String(err)
}

/**
 * Reasons from `checkDestination` that mean the URL points at a destination
 * a caller is never allowed to reach. They become `BlockedTargetError`
 * (→ HTTP 400). `dns_resolution_failed` is intentionally excluded: a
 * hostname that does not resolve is "unreachable", not "blocked", and the
 * public route's contract is to report it as `reachable: false` so the UI
 * can show "couldn't reach site" instead of an error.
 */
const BLOCK_REASONS = new Set(['blocked_host', 'resolved_to_blocked_ip', 'invalid_url'])

/**
 * `networkSafety` already blocks `0.0.0.0` and `::` via the IPv4 `0/8` and
 * IPv6 "unspecified" rules, but keeping this pre-check makes the intent
 * explicit and protects against any future regression in those rules.
 */
function isUnspecifiedAddress(hostname: string): boolean {
  const bare = hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname
  return bare === '0.0.0.0' || bare === '::'
}

/**
 * Full SSRF validation of an already-absolute URL. Resolves the host and
 * validates every returned address so DNS-rebinding (public hostname whose
 * A-record flips to a private IP) is caught. Throws `BlockedTargetError`
 * for prohibited destinations and a plain `Error` for unreachable hosts.
 */
async function assertUrlSafe(rawUrl: string): Promise<void> {
  const result = await checkDestination(rawUrl, {})
  if (!result.ok) {
    const reason = result.reason || 'blocked'
    if (BLOCK_REASONS.has(reason)) {
      throw blockedTargetError(reason)
    }
    // Unresolvable hostnames and other "unreachable" outcomes propagate as
    // plain errors so the fetch's try/catch surfaces `reachable: false`.
    throw new Error(`Unreachable: ${reason}`)
  }
  if (isUnspecifiedAddress(result.hostname)) {
    throw new Error(`${SSRF_BLOCKED_MESSAGE} (unspecified address 0.0.0.0/[::]) is not allowed`)
  }
}

/**
 * Re-throws a `BlockedTargetError` unchanged (→ HTTP 400 via the public
 * route). A plain `Error` (unreachable host, etc.) is allowed to propagate
 * so the caller's outer try/catch downgrades it to `reachable: false`.
 */
async function guardUrl(rawUrl: string): Promise<string> {
  await assertUrlSafe(rawUrl)
  return rawUrl
}

/**
 * Normalises the caller-supplied URL and validates it before any network
 * call. Throws (BlockedTargetError) for unsafe targets.
 */
async function validateResearchTarget(websiteUrl: string): Promise<string> {
  let normalized: string
  try {
    normalized = sanitizeUrl(websiteUrl)
  } catch (err) {
    throw blockedTargetError(reasonOf(err))
  }
  return guardUrl(normalized)
}

function redirectLocationOf(response: AxiosResponse): string {
  if (!response || !REDIRECT_STATUSES.includes(response.status)) return ''
  const rawLocation: unknown = response.headers?.location
  return typeof rawLocation === 'string' ? rawLocation.trim() : ''
}

/**
 * Fetches `startUrl` with axios' redirect following disabled and each hop
 * re-validated. Only blocked redirect targets throw; every fetch-level
 * failure (DNS, connect, timeout, non-2xx/3xx status) propagates as an axios
 * error for the caller to downgrade to `reachable: false`.
 *
 * The connection is pinned to the address the gate validated, so a DNS
 * answer that changes between the check and the connect (the rebinding
 * window) cannot move the socket to a private peer.
 */
export async function fetchWithValidatedRedirects(
  startUrl: string,
  options: {
    timeout?: number
    /** Same as `timeout` (the website resolver's name for it). */
    timeoutMs?: number
    maxBytes?: number
    headers?: Record<string, string>
    signal?: AbortSignal
    /** Optional: 'arraybuffer' returns the raw bytes (e.g. gzip sitemaps) instead of decoded text. */
    responseType?: 'arraybuffer'
  } = {},
): Promise<{
  response: AxiosResponse
  finalUrl: string
}> {
  let currentUrl = startUrl

  for (let redirects = 0; redirects <= MAX_REDIRECT_HOPS; redirects++) {
    // Re-validate every hop and pin the connection to the validated address.
    const destination = await checkDestination(currentUrl, {})
    if (!destination.ok) {
      const reason = destination.reason || 'blocked'
      if (BLOCK_REASONS.has(reason)) {
        throw blockedTargetError(`redirect to ${reason}`)
      }
      // Unreachable redirect target: let the caller's try/catch surface
      // reachable: false rather than a 400.
      throw new Error(`Unreachable redirect: ${reason}`)
    }
    if (isUnspecifiedAddress(destination.hostname)) {
      throw new Error(`${SSRF_BLOCKED_MESSAGE} (unspecified address 0.0.0.0/[::]) is not allowed`)
    }
    const pin = safeRequestConfig(destination)

    const response = await axios.get(currentUrl, {
      timeout: options.timeoutMs ?? options.timeout ?? REQUEST_TIMEOUT,
      ...(options.signal ? { signal: options.signal } : {}),
      maxContentLength: options.maxBytes ?? MAX_HTML_BYTES,
      headers: { ...(options.headers ?? SITE_PAGE_HEADERS) },
      validateStatus: (s) => s >= 200 && s < 400,
      ...(options.responseType ? { responseType: options.responseType } : {}),
      ...pin,
    })

    const location = redirectLocationOf(response)
    if (!location) {
      return { response, finalUrl: currentUrl }
    }
    if (redirects === MAX_REDIRECT_HOPS) {
      throw blockedTargetError('too many redirects')
    }

    let nextUrl: string
    try {
      nextUrl = new URL(location, currentUrl).toString()
    } catch {
      throw blockedTargetError('malformed redirect Location header')
    }
    // guardUrl re-validates the next hop up front and pins the next request.
    currentUrl = await guardUrl(nextUrl)
  }

  throw blockedTargetError('too many redirects')
}

export interface BusinessResearchResult {
  canonicalUrl: string
  finalUrl: string
  reachable: boolean
  statusCode?: number
  contentType?: string
  title?: string
  description?: string
  logoUrl?: string
  socialLinks: {
    facebook?: string
    instagram?: string
    linkedin?: string
    youtube?: string
    tiktok?: string
    x?: string
    pinterest?: string
  }
  jsonLd: Record<string, unknown>[]
  openGraph: Record<string, string>
  twitterCard: Record<string, string>
  contactInfo: {
    phones: string[]
    emails: string[]
    addresses: string[]
  }
  /**
   * Video-marketing evidence gathered from the fetched homepage. Always
   * present so the caller can distinguish "no video found on the pages we
   * scanned" from "we could not check". `hasPromoVideo` is never `false`:
   * the absence of a video signal on a homepage is reported as `'unknown'`,
   * because not finding a video on one page is not proof a business has no
   * videos.
   */
  videoMarketing: {
    hasPromoVideo: boolean | 'unknown'
    signals: string[]
  }
  /** Usable branding assets (logo + social/OG images) found on the page. */
  brandingAssets?: {
    logoUrl?: string
    imageUrls: string[]
  }
  /**
   * The site's brand palette (theme-color, CSS brand variables, most-used
   * colours). Absent when the page could not be scanned.
   */
  brandColors?: BrandColors
  /**
   * The homepage's readable content as Markdown (headings, paragraphs,
   * lists; navigation, footers, scripts and cookie banners removed), capped
   * at 8,000 characters. Clean input for AI copy generation.
   */
  pageMarkdown?: string
}

const SOCIAL_PATTERNS: Record<string, RegExp> = {
  facebook: /facebook\.com\/([A-Za-z0-9._-]+)/i,
  instagram: /instagram\.com\/([A-Za-z0-9._-]+)/i,
  linkedin: /linkedin\.com\/(company|school|in)\/([A-Za-z0-9._-]+)/i,
  youtube: /youtube\.com\/(channel|c|user)\/([A-Za-z0-9._-]+)/i,
  tiktok: /tiktok\.com\/@([A-Za-z0-9._-]+)/i,
  x: /(?:twitter\.com|x\.com)\/([A-Za-z0-9._-]+)/i,
  pinterest: /pinterest\.com\/([A-Za-z0-9._-]+)/i,
}

function extractSocialLinks(html: string, _baseUrl: string): BusinessResearchResult['socialLinks'] {
  const $ = cheerio.load(html)
  const links: BusinessResearchResult['socialLinks'] = {}

  $('a[href]').each((_i, elem) => {
    const href = $(elem).attr('href') || ''
    const lower = href.toLowerCase()
    for (const [platform, pattern] of Object.entries(SOCIAL_PATTERNS)) {
      if (lower.match(pattern)) {
        links[platform as keyof BusinessResearchResult['socialLinks']] = href
        break
      }
    }
  })

  return links
}

function extractJsonLd(html: string, _baseUrl: string): Record<string, unknown>[] {
  const $ = cheerio.load(html)
  const results: Record<string, unknown>[] = []
  $('script[type="application/ld+json"]').each((_i, elem) => {
    try {
      const parsed = JSON.parse($(elem).text() || '')
      if (Array.isArray(parsed)) {
        results.push(...parsed)
      } else {
        results.push(parsed)
      }
    } catch {
      // skip invalid JSON-LD
    }
  })
  return results
}

function extractOpenGraph(html: string, _baseUrl: string): Record<string, string> {
  const $ = cheerio.load(html)
  const result: Record<string, string> = {}
  $('meta[property^="og:"], meta[name^="og:"]').each((_i, elem) => {
    const property = $(elem).attr('property') || $(elem).attr('name') || ''
    const content = $(elem).attr('content') || ''
    if (property && content) {
      result[property.replace(/^og:/, '')] = content
    }
  })
  return result
}

function extractTwitterCard(html: string, _baseUrl: string): Record<string, string> {
  const $ = cheerio.load(html)
  const result: Record<string, string> = {}
  $('meta[name^="twitter:"], meta[property^="twitter:"]').each((_i, elem) => {
    const name = $(elem).attr('name') || $(elem).attr('property') || ''
    const content = $(elem).attr('content') || ''
    if (name && content) {
      result[name.replace(/^twitter:/, '')] = content
    }
  })
  return result
}

function extractContactInfo(html: string, _baseUrl: string): BusinessResearchResult['contactInfo'] {
  const $ = cheerio.load(html)
  const phones = new Set<string>()
  const emails = new Set<string>()
  const addresses = new Set<string>()

  // Extract from mailto links
  $('a[href^="mailto:"]').each((_i, elem) => {
    const email = $(elem).attr('href')?.replace(/^mailto:/, '')?.split('?')[0]
    if (email) emails.add(email.toLowerCase())
  })

  // Extract from tel links
  $('a[href^="tel:"]').each((_i, elem) => {
    const phone = $(elem).attr('href')?.replace(/^tel:/, '')
    if (phone) phones.add(phone)
  })

  // Extract emails from text
  const text = $('body').text() || ''
  const emailMatches = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g)
  if (emailMatches) {
    for (const email of emailMatches) {
      emails.add(email.toLowerCase())
    }
  }

  // Extract from JSON-LD
  const jsonLd = extractJsonLd(html, _baseUrl)
  for (const item of jsonLd) {
    if (item.telephone && typeof item.telephone === 'string') phones.add(item.telephone)
    if (item.email && typeof item.email === 'string') emails.add(item.email.toLowerCase())
    if (item.address && typeof item.address === 'object') {
      const addr = item.address as Record<string, string>
      const parts = [addr.streetAddress, addr.addressLocality, addr.addressRegion, addr.postalCode, addr.addressCountry].filter(Boolean)
      if (parts.length > 0) addresses.add(parts.join(', '))
    }
  }

  return {
    phones: Array.from(phones),
    emails: Array.from(emails),
    addresses: Array.from(addresses),
  }
}

/**
 * Small business sites frequently omit or mislabel `Content-Type`, so the
 * video scan sniffs the body when no type was declared. When a type IS
 * declared it is authoritative. The pre-existing title/description/logo
 * extraction keeps its stricter content-type gate so its behaviour is
 * unchanged.
 */
function looksLikeHtml(contentType: string | undefined, body: string): boolean {
  if (contentType) return contentType.includes('text/html')
  return /<\s*(!doctype\s+html|html|head|body|div|meta|iframe|video)\b/i.test(body.slice(0, 4096))
}

/**
 * Video-marketing detection on the already-fetched homepage HTML.
 *
 * No extra fetches and no paid APIs: only signals present on the page count.
 * Strong signals — a native `<video>` element, a `<source type="video/*">`,
 * an `.mp4`/`.webm` source URL, a YouTube (youtube.com/embed or
 * youtube-nocookie) or Vimeo (player.vimeo.com) iframe embed, a Wix
 * `wix-video` component, or an `og:video*` meta tag (including
 * `og:video:url` / `og:video:secure_url`) — flip `hasPromoVideo` to `true`.
 *
 * A plain link to a YouTube/Vimeo channel is only weak evidence: it is noted
 * in `signals` but never flips the verdict on its own, unless the link
 * itself points at an embed player.
 *
 * `hasPromoVideo` is deliberately never `false`: a homepage with no video
 * signal yields `'unknown'`, because the absence of evidence on one page is
 * not proof that a business has no videos.
 */
function detectVideoMarketing(html: string): BusinessResearchResult['videoMarketing'] {
  const $ = cheerio.load(html)
  const signals: string[] = []
  let strong = false

  const note = (message: string): void => {
    if (!signals.includes(message)) signals.push(message)
  }

  // Native <video> elements.
  const videoCount = $('video').length
  if (videoCount > 0) {
    strong = true
    note(`Native <video> element found (${videoCount})`)
  }

  // <source> elements: type="video/*" or a .mp4/.webm source URL.
  $('source').each((_i, elem) => {
    const type = ($(elem).attr('type') || '').toLowerCase()
    const src = $(elem).attr('src') || ''
    if (type.startsWith('video/')) {
      strong = true
      note(`<source type="${type}"> found${src ? ` (${src})` : ''}`)
      return
    }
    if (/\.mp4(\?|#|$)/i.test(src) || /\.webm(\?|#|$)/i.test(src)) {
      strong = true
      note(`Video file source found (${src})`)
    }
  })

  // Player iframe embeds (YouTube, YouTube-nocookie, Vimeo).
  $('iframe').each((_i, elem) => {
    const src = $(elem).attr('src') || $(elem).attr('data-src') || ''
    const lower = src.toLowerCase()
    if (!lower) return
    if (/youtube(-nocookie)?\.com\/embed\//.test(lower)) {
      strong = true
      note(`YouTube video embed found (${src})`)
    } else if (/player\.vimeo\.com\//.test(lower)) {
      strong = true
      note(`Vimeo video embed found (${src})`)
    }
  })

  // og:video / og:video:url / og:video:secure_url meta declarations.
  $('meta[property^="og:video"]').each((_i, elem) => {
    const property = $(elem).attr('property') || ''
    const content = $(elem).attr('content') || ''
    strong = true
    note(`${property} meta tag found${content ? ` (${content})` : ''}`)
  })

  // Wix video components (attribute or class name on any element).
  if (/wix-video/i.test(html)) {
    strong = true
    note('Wix video component (wix-video) found on the page')
  }

  // .mp4 / .webm source URLs in any src / srcset / data-src / href attribute.
  $('[src], [srcset], [data-src], [href]').each((_i, elem) => {
    const raw =
      $(elem).attr('src') || $(elem).attr('srcset') || $(elem).attr('data-src') || $(elem).attr('href') || ''
    const match = raw.match(/https?:\/\/[^\s"'<>]+\.(?:mp4|webm)(?:\?[^\s"'<>]*)?/i)
    if (match) {
      strong = true
      note(`Video file (.mp4/.webm) URL found (${match[0]})`)
    }
  })

  // Weak evidence: a plain link to a YouTube or Vimeo page (a channel link
  // is typical). It shows the business publishes videos there, but on its
  // own it is not an embed and must not flip `hasPromoVideo` to `true`.
  $('a[href]').each((_i, elem) => {
    const href = $(elem).attr('href') || ''
    const lower = href.toLowerCase()
    if (/youtube(-nocookie)?\.com\/embed\//.test(lower) || /player\.vimeo\.com\//.test(lower)) {
      strong = true
      note(`Video embed link found (${href})`)
      return
    }
    if (/(youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com)/.test(lower)) {
      note(`YouTube/Vimeo video link found on the page (${href})`)
    }
  })

  if (strong) return { hasPromoVideo: true, signals }

  // No strong signal on the scanned page. `hasPromoVideo` stays 'unknown'
  // (never false): not finding a video on the homepage does not prove the
  // business has no videos.
  return { hasPromoVideo: 'unknown', signals }
}

/**
 * The brand palette of the fetched homepage. The page's own signals
 * (theme-color, inline CSS) are read first; only when they name no brand
 * colour are up to two of the site's own stylesheets fetched, each through
 * the same SSRF-validated, pinned, redirect-checked path as the page itself.
 * A stylesheet that fails is skipped: colours are a nicety, never an error.
 */
async function detectBrandColors(html: string, pageUrl: string): Promise<BrandColors> {
  const inline = extractBrandColors(html)
  if (inline.primary && inline.accent) return inline

  const stylesheets: string[] = []
  for (const cssUrl of extractStylesheetUrls(html, pageUrl, MAX_STYLESHEETS)) {
    try {
      const safeUrl = await guardUrl(cssUrl)
      const { response } = await fetchWithValidatedRedirects(safeUrl, {
        timeout: STYLESHEET_TIMEOUT,
        maxBytes: MAX_STYLESHEET_BYTES,
        headers: SITE_STYLESHEET_HEADERS,
      })
      const contentType = String(response.headers['content-type'] || '')
      if (!/text\/css|text\/plain/i.test(contentType)) continue
      stylesheets.push(Buffer.isBuffer(response.data) ? response.data.toString('utf-8') : String(response.data))
    } catch {
      // Unreachable or refused stylesheet: keep what the page itself said.
    }
  }
  return stylesheets.length ? extractBrandColors(html, stylesheets) : inline
}

/**
 * Text taken from markup with a regex still carries HTML entities ("Beans &amp; Shops"). This returns what a
 * browser would show. Only the text is kept: tags are dropped and nothing is run.
 */
export function decodeHtmlText(raw: string): string {
  if (!raw || !raw.includes('&')) return raw
  return cheerio.load(raw, null, false).root().text()
}

/**
 * The same for a value captured from inside a quoted attribute (`content="..."`). Attributes follow different
 * rules from text: "?v=1&copy=1" must stay as written (a browser only decodes "&copy" without its semicolon in
 * text), while "&amp;" still becomes "&". The caller's regex never captures a quote, so wrapping is safe.
 */
export function decodeHtmlAttribute(raw: string): string {
  if (!raw || !raw.includes('&')) return raw
  return cheerio.load(`<meta content="${raw}">`)('meta').attr('content') ?? raw
}

export async function researchBusiness(websiteUrl: string): Promise<BusinessResearchResult> {
  // Normalise up front so an unreachable or blocked caller still gets a
  // well-formed `canonicalUrl` back (the public route's contract is to
  // report `reachable: false` with the normalised URL for unreachable
  // sites and a 400 for unsafe destinations).
  let normalized: string
  try {
    normalized = sanitizeUrl(websiteUrl)
  } catch (err) {
    throw blockedTargetError(reasonOf(err))
  }

  const result: BusinessResearchResult = {
    canonicalUrl: normalized,
    finalUrl: normalized,
    reachable: false,
    socialLinks: {},
    jsonLd: [],
    openGraph: {},
    twitterCard: {},
    contactInfo: { phones: [], emails: [], addresses: [] },
    // Start in the `unknown` state: an unreachable site or a non-HTML body
    // must never be reported as "this business has no videos".
    videoMarketing: { hasPromoVideo: 'unknown', signals: [] },
  }

  try {
    // SSRF validation: rejects unsafe targets with a BlockedTargetError
    // (→ HTTP 400 via the public route). Unreachable hosts raise a plain
    // Error which the catch below downgrades to `reachable: false`.
    const canonicalUrl = await guardUrl(normalized)

    const { response, finalUrl } = await fetchWithValidatedRedirects(canonicalUrl)

    // finalUrl is always the last URL this module validated and requested, so
    // it is never a value reported by the server/adapter.
    result.finalUrl = finalUrl
    result.reachable = true
    result.statusCode = response.status
    result.contentType = String(response.headers['content-type'] || '')

    const html = Buffer.isBuffer(response.data)
      ? response.data.toString('utf-8')
      : String(response.data)

    if (html && looksLikeHtml(result.contentType, html)) {
      // Title and description
      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i)
      if (titleMatch) result.title = decodeHtmlText(titleMatch[1]).trim()

      const metaDescMatch = html.match(/<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]+content=["']([^"']+)["']/i)
      if (metaDescMatch) result.description = decodeHtmlAttribute(metaDescMatch[1]).trim()

      // Logo from Open Graph or JSON-LD. A "&amp;" in an attribute value is part of the markup, not the URL.
      const ogImage = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
      if (ogImage) result.logoUrl = decodeHtmlAttribute(ogImage[1])

      if (!result.logoUrl) {
        const jsonLd = extractJsonLd(html, canonicalUrl)
        for (const item of jsonLd) {
          if (item.logo && typeof item.logo === 'string') {
            result.logoUrl = item.logo
            break
          }
          if (item.image && typeof item.image === 'string') {
            result.logoUrl = item.image
            break
          }
        }
      }

      result.socialLinks = extractSocialLinks(html, canonicalUrl)
      result.jsonLd = extractJsonLd(html, canonicalUrl)
      result.openGraph = extractOpenGraph(html, canonicalUrl)
      result.twitterCard = extractTwitterCard(html, canonicalUrl)
      result.contactInfo = extractContactInfo(html, canonicalUrl)
    }

    // Video-marketing signals and usable branding assets. Detection is pure
    // and runs only on the already-fetched homepage HTML: no extra fetches,
    // no paid APIs. A page with no video signal yields `hasPromoVideo:
    // 'unknown'` — never `false` — because the absence of an embed on one
    // page is not proof the business has no videos.
    if (html && looksLikeHtml(result.contentType, html)) {
      result.videoMarketing = detectVideoMarketing(html)
      const brandingAssets = detectBrandingAssets(html, finalUrl)
      result.brandingAssets = {
        logoUrl: brandingAssets.logoUrl,
        imageUrls: brandingAssets.imageUrls,
      }
      // Enrichment is best effort: a failure here must not turn a page that
      // was fetched into `reachable: false` via the outer catch.
      try {
        result.brandColors = await detectBrandColors(html, finalUrl)
      } catch {
        // no palette
      }
      try {
        const pageMarkdown = htmlToMarkdown(html)
        if (pageMarkdown) result.pageMarkdown = pageMarkdown
      } catch {
        // no page text
      }
    } else if (html) {
      // Reachable, but the body was not HTML, so no page could be scanned.
      result.videoMarketing = {
        hasPromoVideo: 'unknown',
        signals: ['Website content was not HTML, so the homepage could not be scanned for video.'],
      }
    }
  } catch (err) {
    // A blocked redirect target is a rejected request, not an upstream
    // failure — it must stay a throw so the route can answer 400.
    if (err instanceof BlockedTargetError) throw err

    result.reachable = false
    result.statusCode = err instanceof Error && 'response' in err && (err as any).response?.status
      ? (err as any).response.status
      : undefined
    // The fetch failed, so nothing was scanned: keep the `unknown` state
    // rather than implying the business has no videos.
    result.videoMarketing = {
      hasPromoVideo: 'unknown',
      signals: ['Website was not reachable, so the homepage could not be scanned for video.'],
    }
  }

  return result
}

export function enrichClientProfileFromResearch(
  profile: Partial<BusinessDiscoveryRecord>,
  research: BusinessResearchResult,
): Partial<BusinessDiscoveryRecord> {
  const enriched = { ...profile }

  // Use research data to fill gaps in the OSM record
  if (!enriched.website && research.finalUrl) {
    enriched.website = research.finalUrl
  }

  // Social links from website override/extend OSM data
  if (!enriched.facebook && research.socialLinks.facebook) enriched.facebook = research.socialLinks.facebook
  if (!enriched.instagram && research.socialLinks.instagram) enriched.instagram = research.socialLinks.instagram
  if (!enriched.linkedin && research.socialLinks.linkedin) enriched.linkedin = research.socialLinks.linkedin
  if (!enriched.youtube && research.socialLinks.youtube) enriched.youtube = research.socialLinks.youtube
  // TikTok links are reported in research.socialLinks.tiktok and are
  // intentionally not mapped onto the enriched profile. They were previously
  // written into `whatsapp`, which published a TikTok URL as a WhatsApp
  // contact.

  // Contact info from website
  if (!enriched.phone && research.contactInfo.phones.length > 0) {
    enriched.phone = research.contactInfo.phones[0]
  }
  if (!enriched.email && research.contactInfo.emails.length > 0) {
    enriched.email = research.contactInfo.emails[0]
  }

  // Re-score the video-marketing opportunity with the research evidence, so a
  // researched business reflects what its website actually shows instead of
  // the OSM-only estimate. When video presence could not be verified
  // ('unknown') the signal contributes 0 and stays marked unknown — an
  // unverified absence is never treated as "has no videos".
  if (research.videoMarketing) {
    const rescored = computeVideoOpportunityScore(
      enriched as BusinessDiscoveryRecord,
      { research: { hasPromoVideo: research.videoMarketing.hasPromoVideo } },
    )
    const prior = enriched.videoOpportunity ?? { hasPromoVideo: 'unknown' as const, signals: [] }
    enriched.videoOpportunity = {
      hasPromoVideo: research.videoMarketing.hasPromoVideo,
      signals: Array.from(new Set([...prior.signals, ...research.videoMarketing.signals, ...rescored.signals])),
    }
    enriched.videoOpportunityScore = rescored.score
    if (enriched.scoreBreakdown) {
      enriched.scoreBreakdown = {
        ...enriched.scoreBreakdown,
        videoOpportunity: rescored.score,
      }
    }
  }

  return enriched
}
