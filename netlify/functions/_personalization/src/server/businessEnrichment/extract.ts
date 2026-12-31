/**
 * Contact, social and structured-data extraction from one fetched page.
 * Reads only what is literally on the page (or decodable from it) — never guesses. Each value is
 * returned with its source URL, method and a confidence that reflects how reliable the method is.
 */
import * as cheerio from 'cheerio'
import type { Evidence, SocialNetwork } from './types'

export interface PageExtraction {
  emails: Evidence[]
  phones: Evidence[]
  addresses: Evidence[]
  contactNames: Evidence[]
  socials: Partial<Record<SocialNetwork, Evidence>>
  jsonLd: Array<Record<string, unknown>>
  openGraph: Record<string, string>
}

// A local part may start with "_", "+", "-" or "%" (matched before) but never with ".", and never in the middle of a longer token.
// An address is only taken when it stands alone: no address character right before it and no letter, digit, "_" or "-" right after the TLD.
// Without that the greedy TLD swallowed a neighbouring word ("contact iana@iana.org" + "postal" read as contactiana@iana.orgpostal).
// An apostrophe right before it is a quote mark ('info@acme.com') unless it follows a name character (O'brien@...).
const EMAIL_RE = /(?<![\p{L}\p{N}_.%+-]|[\p{L}\p{N}_.%+-]')[a-z0-9_+%-][a-z0-9._%+'-]{0,63}@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,24}(?![\p{L}\p{N}_@-])/giu
const JUNK_EMAIL = /(@(example|domain|email|test|yourdomain|sentry|wixpress|sentry-next)\.|\.(png|jpe?g|gif|webp|svg|css|js)$|^(user|name|you|your|email|test)@|u003e)/i
const PHONE_RE = /(?:\+?1[\s.\-]?)?\(?(?<![\d])\b[2-9]\d{2}\)?[\s.\-]?\d{3}[\s.\-]?\d{4}(?!\d)\b/g

// Element boundaries are marked with invisible separators (not whitespace, letters or digits), so no pattern here ever matches across one:
// OPEN (U+2063) where an element starts, CLOSE (U+2064) where it ends. An address or phone is only taken when it is one contiguous run of
// characters inside a single text unit; nothing is ever re-joined across markup (a missed address is acceptable, a wrong one is not).
const OPEN = '\u2063'
const CLOSE = '\u2064'
const MARKERS = /[\u2063\u2064]/
// Inline formatting that never separates fields: <a>john.<b>smith</b>@acme.com</a> is still one address. Every other element is a boundary.
const INLINE_FORMATTING = new Set('b strong em i u s small mark code abbr sup sub font del ins cite q kbd samp var tt big bdi bdo wbr time data'.split(' '))

/** A match that touches a boundary is only trusted when the boundary is the end of the match's own element. If the text goes on across a
 *  boundary that opens or closes a CHILD element ("sales@acme.co" + <span>m</span>, "john." + <span>smith</span>), the address could be longer
 *  or start earlier than what is written here, so it is refused. The match's own element edge ("<span>iana@iana.org</span>", or the address
 *  being the last thing in its paragraph) is always fine: the neighbouring words are separate fields.
 *  An address may also continue with a "." (before or after markup) and a further label: "sales@acme.com" + <span>.au</span>, "acme.com." +
 *  <span>au</span> and "acme.com" + <span>.</span> + <span>au</span> all refuse (deliberate misses: the address could be longer than written).
 *  `open`/`unmatched` describe markers INSIDE the match (decoded "[at]"/"[dot]" forms can span elements): `open` elements opened inside it and
 *  not closed, `unmatched` elements closed inside it that opened before it. Their edges are inside the match, not the match's own element edge. */
function standsAlone(text: string, start: number, end: number, edge: EdgeRule = EMAIL_EDGE, open = 0, unmatched = 0): boolean {
  let depth = open, i = end, crossed = false
  if (edge.spaced) { let k = i; while (text[k] === ' ') k++; if (MARKERS.test(text[k] ?? '')) i = k }
  // true when the markers end on the match's own closing edge
  const walk = (): boolean => {
    while (MARKERS.test(text[i] ?? '')) {
      if (text[i] === OPEN) { depth++; crossed = true }
      else if (depth === 0) return true
      else { depth--; crossed = true }
      i++
    }
    return false
  }
  if (walk()) return leftStandsAlone(text, start, edge, unmatched)
  if (crossed && edge.right.test(text.slice(i, i + 2))) return false
  if (edge.dot && text[i] === '.') {
    i++
    if (!walk() && crossed && /^[\p{L}\p{N}]/u.test(text[i] ?? '')) return false
  }
  return leftStandsAlone(text, start, edge, unmatched)
}
function leftStandsAlone(text: string, start: number, edge: EdgeRule, unmatched = 0): boolean {
  let depth = unmatched, i = start - 1, ownEdge = false
  if (edge.spaced) { let k = i; while (text[k] === ' ') k-- ; if (k >= 0 && MARKERS.test(text[k])) i = k }
  while (i >= 0 && MARKERS.test(text[i])) {
    if (text[i] === CLOSE) depth++
    else if (depth === 0) ownEdge = true
    else depth--
    i--
  }
  if (ownEdge) {
    // The match is the whole start of its own element. A phone is still refused when the previous element ends with the start of the same number
    // ("+44" | "2079460123", "0044" | "2079460123", "(" | "212 555 0100"): publishing it would drop the country code or the opening digits.
    // The base branch read "0044" + "2079460123" as one 14-digit run and found no number.
    if (!edge.ownLeft) return true
    return !edge.ownLeft.test(text.slice(Math.max(0, i - 8), i + 1).replace(/[\u2063\u2064]/g, ''))
  }
  return i === start - 1 || !edge.left.test(text[i] ?? '')
}
/** What may not touch a match across a CHILD element edge: `right` is tested on the two characters after it, `left` on the one before it.
 *  `dot` (addresses only): a "." after the match, with markup before or after it, followed by a letter or digit is a continuation.
 *  `spaced` (phones only) looks past spaces to a boundary marker, so "<span> 212 ...</span>" is judged like "<span>212 ...</span>". `ownLeft` (phones only) is tested on the text before the match's own element when that element starts right at the match. */
interface EdgeRule { right: RegExp; left: RegExp; ownLeft?: RegExp; spaced?: boolean; dot?: boolean }
const EMAIL_EDGE: EdgeRule = { right: /^(?:[\p{L}\p{N}_@-]|\.[\p{L}\p{N}])/u, left: /[\p{L}\p{N}._%+-]/u, dot: true }
const PHONE_EDGE: EdgeRule = { right: /^[\d)-]/, left: /[\p{L}\d+(.-]/u, ownLeft: /(?:\+\s?\d{0,4}|[(+-]|(?<![\d])00\s?\d{1,4})\s?$/, spaced: true }
/** A phone written in plain text right after an international prefix ("+44 2079460123", "00 44 2079460123") is the national part of a
 *  non-North-American number: refused rather than published without its country code. Country code 1 ("001 212 555 0100") is the one that
 *  is still read, as before. */
const INTL_PREFIX = /(?:\+|(?<![\d])00)\s?(?!1\s?$)\d{1,4}\s?$/

/** Markers inside a decoded match: elements opened and not closed inside it, elements closed inside it that opened before it, and whether every
 *  piece between the "[at]"/"[dot]" tokens (the local part and each label) sits inside one element, with markers only around the tokens. */
function spanShape(span: string): { open: number; unmatched: number; intact: boolean } {
  let open = 0, unmatched = 0
  for (const ch of span) { if (ch === OPEN) open++; else if (ch === CLOSE) { if (open) open--; else unmatched++ } }
  const TOKEN = /[\s\u2063\u2064]*[\[\(\{][\s\u2063\u2064]*(?:at|dot)[\s\u2063\u2064]*[\]\)\}][\s\u2063\u2064]*/gi
  return { open, unmatched, intact: span.split(TOKEN).every((piece) => !MARKERS.test(piece)) }
}

const GENERIC_TLDS = new Set(`com org net edu gov mil int info biz name pro mobi asia tel travel jobs museum coop aero cat xxx app dev io ai co me tv cc ws fm ly gl sh ac ag gg im is it
 online site store shop tech website space club live life world today news blog email cloud digital studio design agency media network systems solutions services company group team works zone city center plus ltd inc llc
 academy accountants art bar bio bike beer cafe care cards cash catering chat clinic coach codes college community computer consulting contact cool dental dating deals directory discount doctor energy engineering events exchange expert
 fitness florist food foundation fund furniture gallery games gifts global gmbh guide guru health help holdings home hospital house institute insure international investments kitchen land lawyer legal lighting limited love management
 market marketing media money movie navy ngo one ong organic page partners parts party photo photography photos pics pictures pizza place plumbing press productions properties pub realty recipes rent rentals repair report restaurant
 review reviews rocks school science security social software solar sport style support surf tax taxi technology tips tools tours town toys trade training tube university vacations ventures vet video villas vision voyage wiki wine work
 yoga church faith catholic bank insurance finance financial capital credit loans mortgage law attorney dentist realestate homes properties apartments golf tennis fish farm garden auto cars car bike tires fashion jewelry boutique salon spa beauty hair
 music band radio film theater theatre gay lgbt kids baby family mom dad wedding events tickets flights hotel hotels cruises education comcast commbank compare comsec netbank netflix intuit`.split(/\s+/))
// The two-letter country codes (ISO 3166, plus uk and eu).
const CC_TLDS = new Set(`ac ad ae af ag ai al am ao aq ar as at au aw ax az ba bb bd be bf bg bh bi bj bm bn bo br bs bt bw by bz ca cd cf cg ch ci ck cl cm cn co cr cu cv cw cx cy cz de dj dk dm do dz ec ee eg er es et eu fi fj fk fm fo fr ga gd ge gf gg gh gi gl gm gn gp gq gr gs gt gu gw gy hk hm hn hr ht hu id ie il im in io iq ir is it je jm jo jp ke kg kh ki km kn kp kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md me mg mh mk ml mm mn mo mp mq mr ms mt mu mv mw mx my mz na nc ne nf ng ni nl no np nr nu nz om pa pe pf pg ph pk pl pm pn pr ps pt pw py qa re ro rs ru rw sa sb sc sd se sg sh si sk sl sm sn so sr ss st su sv sx sy sz tc td tf tg th tj tk tl tm tn to tr tt tv tw tz ua ug uk us uy uz va vc ve vg vi vn vu wf ws ye yt za zm zw`.split(/\s+/))
// A top-level domain that is not on either list is kept only if it is not just a known core TLD with letters stuck on the end
// ("orgpostal", "comcontact"): that is two words run together, not a registered TLD.
const CORE_TLD_PREFIX = /^(com|org|net|edu|gov|mil|int|info|biz)[a-z]+$/

export function isRealTld(tld: string): boolean {
  const t = tld.toLowerCase()
  if (!/^[a-z]{2,24}$/.test(t)) return false
  if (t.length === 2) return CC_TLDS.has(t)
  if (GENERIC_TLDS.has(t)) return true
  return !CORE_TLD_PREFIX.test(t)
}

/** True for one plain address as written on a page: bounded local part, dotted domain and a real top-level domain. */
export function isValidEmail(raw: string): boolean {
  const e = raw.trim()
  const at = e.indexOf('@')
  if (at < 1 || at !== e.lastIndexOf('@')) return false
  const local = e.slice(0, at), domain = e.slice(at + 1)
  if (local.length > 64 || !/^[a-z0-9._%+'-]+$/i.test(local) || /^\.|\.$|\.\./.test(local)) return false
  const labels = domain.split('.')
  if (labels.length < 2 || labels.some((l) => !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/i.test(l))) return false
  return isRealTld(labels[labels.length - 1])
}

export function decodeCloudflareEmail(hex: string): string | null {
  if (!/^[0-9a-f]{6,}$/i.test(hex) || hex.length % 2) return null
  const key = parseInt(hex.slice(0, 2), 16)
  let out = ''
  for (let i = 2; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key)
  return out
}

/** "name [at] site [dot] com", "name(at)site(dot)com" → "name@site.com". Brackets/parens required, and the domain must be spelled with [dot]
 *  too: "name [at] example.com" is left alone, because nothing on the page says where the name ends and the sentence goes on. */
export function decodeTextObfuscation(text: string): string[] {
  return decodeMatches(text).map((m) => m.address)
}

/** The decoded addresses with the span of text each came from, so the caller can check where the match sits in the real page. */
function decodeMatches(text: string): Array<{ address: string; index: number; end: number }> {
  // Takes plain text in which every element boundary has already been turned into a space (see extractFromHtml): the bracketed forms are
  // explicit, so reading "sales <span>[at]</span> acme <span>[dot]</span> org" as one address is safe.
  // Labels before a [dot] may be written with literal dots too ("support.acme [dot] com", "a.b.c [dot] org"); every label must be non-empty and
  // the whole address is checked label by label in isValidEmail (no leading or trailing hyphen, real top-level domain).
  // Labels after the last [dot] are ordinary domain labels (letters, digits, hyphens) and may be written out ("acme [dot] com.au",
  // "support [dot] my-company.com", "acme [dot] 365.com"): all are kept, the last one must be a real top-level domain (isValidEmail),
  // and a match that stops short of a ".label" is refused.
  // Same start rule as EMAIL_RE: the whole local part is kept ("_sales [at] ..." is "_sales@..."), and a token that cannot be taken whole is refused.
  const OBF = /(?<![\p{L}\p{N}_.%+-]|[\p{L}\p{N}_.%+-]')([a-z0-9_+%-][a-z0-9._%+'-]{0,63})\s*[\[\(\{]\s*at\s*[\]\)\}]\s*((?:[a-z0-9-]+(?:\.[a-z0-9-]+)*\s*[\[\(\{]\s*dot\s*[\]\)\}]\s*)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*)(?![\p{L}\p{N}_-]|\.[\p{L}\p{N}])/giu
  const out: Array<{ address: string; index: number; end: number }> = []
  for (const m of text.matchAll(OBF)) {
    const addr = `${m[1]}@${m[2].replace(/\s*[\[\(\{]\s*dot\s*[\]\)\}]\s*/gi, '.')}`
    if (isValidEmail(addr)) out.push({ address: addr, index: m.index, end: m.index + m[0].length })
  }
  return out
}

// Trimmed after the prefix and query are removed, so "mailto: info@acme.com" and "mailto:info@acme.com" are one address, validated and stored alike.
const normEmail = (e: string) => e.trim().toLowerCase().replace(/^mailto:/i, '').split('?')[0].trim()
export const normPhone = (p: string): string => {
  const d = p.replace(/\D/g, '')
  return d.length === 11 && d.startsWith('1') ? d.slice(1) : d
}
const validPhone = (digits: string) => digits.length === 10 || (digits.length >= 11 && digits.length <= 15)

const SOCIAL_HOSTS: Array<[SocialNetwork, RegExp]> = [
  ['facebook', /(^|\.)facebook\.com$|(^|\.)fb\.com$/], ['instagram', /(^|\.)instagram\.com$/],
  ['linkedin', /(^|\.)linkedin\.com$/], ['youtube', /(^|\.)youtube\.com$|(^|\.)youtu\.be$/],
  ['tiktok', /(^|\.)tiktok\.com$/], ['x', /(^|\.)twitter\.com$|(^|\.)x\.com$/], ['pinterest', /(^|\.)pinterest\.[a-z.]+$/],
]
const SHARE_PATH = /(\/(sharer|share|intent|dialog|plugins|tr|login|signup|hashtag|explore|watch|embed|policy|help|about|legal)(\/|\.php|$)|[?&]u=)/i

export function classifySocialUrl(raw: string): { network: SocialNetwork; url: string } | null {
  let u: URL
  try { u = new URL(raw) } catch { return null }
  if (!/^https?:$/.test(u.protocol)) return null
  for (const [network, re] of SOCIAL_HOSTS) {
    if (!re.test(u.hostname.toLowerCase())) continue
    if (SHARE_PATH.test(u.pathname + u.search)) return null
    const segs = u.pathname.split('/').filter(Boolean)
    if (!segs.length) return null // bare homepage is not a business profile
    u.hash = ''
    // The query string is dropped (tracking noise) except where it IS the identity: facebook.com/profile.php?id=…
    const id = /\/profile\.php$/i.test(u.pathname) ? u.searchParams.get('id') : null
    const keep = id && /^\d{5,30}$/.test(id) ? `?id=${id}` : ''
    return { network, url: `${u.protocol}//${u.hostname.replace(/^m\./, 'www.')}${u.pathname.replace(/\/$/, '')}${keep}` }
  }
  return null
}

function flattenJsonLd(node: unknown, out: Array<Record<string, unknown>>) {
  if (Array.isArray(node)) return node.forEach((n) => flattenJsonLd(n, out))
  if (node && typeof node === 'object') {
    const o = node as Record<string, unknown>
    out.push(o)
    if (o['@graph']) flattenJsonLd(o['@graph'], out)
  }
}

const typeOf = (o: Record<string, unknown>): string[] => ([] as unknown[]).concat(o['@type'] ?? []).map(String)
const asArray = <T,>(v: T | T[] | undefined | null): T[] => (v == null ? [] : Array.isArray(v) ? v : [v])

function addressString(a: unknown): string | null {
  if (typeof a === 'string') return a.trim() || null
  if (a && typeof a === 'object') {
    const o = a as Record<string, unknown>
    const parts = [o.streetAddress, o.addressLocality, o.addressRegion, o.postalCode].filter((x) => typeof x === 'string' && x).map(String)
    return parts.length >= 2 ? parts.join(', ') : null
  }
  return null
}

export function extractFromHtml(html: string, pageUrl: string): PageExtraction {
  const $ = cheerio.load(html)
  const emails = new Map<string, Evidence>(), phones = new Map<string, Evidence>()
  const addresses = new Map<string, Evidence>(), names = new Map<string, Evidence>()
  const socials: PageExtraction['socials'] = {}
  const put = <T,>(map: Map<string, Evidence<T>>, key: string, ev: Evidence<T>) => {
    const cur = map.get(key); if (!cur || ev.confidence > cur.confidence) map.set(key, ev)
  }
  const addEmail = (raw: string, method: Evidence['method'], confidence: number) => {
    const e = normEmail(raw)
    if (!isValidEmail(e) || JUNK_EMAIL.test(e)) return
    put(emails, e, { value: e, sourceUrl: pageUrl, confidence, method })
  }
  const addPhone = (raw: string, method: Evidence['method'], confidence: number) => {
    const d = normPhone(raw)
    if (!validPhone(d)) return
    put(phones, d, { value: raw.replace(/^tel:/i, '').trim(), sourceUrl: pageUrl, confidence, method })
  }
  const addSocial = (raw: string, method: Evidence['method'], confidence: number) => {
    const c = classifySocialUrl(raw)
    if (!c) return
    const cur = socials[c.network]
    if (!cur || confidence > cur.confidence) socials[c.network] = { value: c.url, sourceUrl: pageUrl, confidence, method }
  }

  // JSON-LD
  const jsonLd: Array<Record<string, unknown>> = []
  $('script[type="application/ld+json"]').each((_, el) => {
    try { flattenJsonLd(JSON.parse($(el).contents().text()), jsonLd) } catch { /* malformed block: skip */ }
  })
  for (const node of jsonLd) {
    const types = typeOf(node)
    // schema.org has hundreds of LocalBusiness subtypes (Plumber, Electrician, RoofingContractor, ...).
    // Rather than enumerate them, accept any node that carries business-contact fields, minus types
    // that describe something else (people, content, events, products).
    const notBusiness = types.some((t) => /^(Person|Product|Event|Article|BlogPosting|NewsArticle|WebSite|WebPage|BreadcrumbList|ImageObject|VideoObject|Review|Offer|FAQPage|ListItem|SearchAction)$/i.test(t))
    const isOrg = !notBusiness && (
      types.some((t) => /Organization|Business|Store|Restaurant|Service|Professional|Dentist|Physician|Attorney|Repair|Salon|Gym|Hotel|Plumber|Electrician|Contractor|Clinic|Spa/i.test(t))
      || ['telephone', 'email', 'address'].some((k) => node[k] != null))
    if (isOrg) {
      for (const e of asArray(node.email as string)) if (typeof e === 'string') addEmail(e, 'json-ld', 0.9)
      for (const t of asArray(node.telephone as string)) if (typeof t === 'string') addPhone(t, 'json-ld', 0.9)
      for (const a of asArray(node.address)) { const s = addressString(a); if (s) put(addresses, s.toLowerCase(), { value: s, sourceUrl: pageUrl, confidence: 0.9, method: 'json-ld' }) }
      for (const s of asArray(node.sameAs as string)) if (typeof s === 'string') addSocial(s, 'sameAs', 0.9)
      for (const key of ['founder', 'employee', 'member', 'contactPoint']) for (const p of asArray(node[key] as any)) {
        if (p && typeof p === 'object' && typeof (p as any).name === 'string' && (typeOf(p as any).includes('Person') || key !== 'contactPoint')) {
          const nm = String((p as any).name).trim()
          if (nm) put(names, nm.toLowerCase(), { value: nm, sourceUrl: pageUrl, confidence: 0.85, method: 'json-ld' })
        }
        if (key === 'contactPoint' && p && typeof p === 'object') {
          const cp = p as Record<string, unknown>
          if (typeof cp.email === 'string') addEmail(cp.email, 'json-ld', 0.9)
          if (typeof cp.telephone === 'string') addPhone(cp.telephone, 'json-ld', 0.9)
        }
      }
    }
    if (types.includes('Person') && typeof node.name === 'string' && typeof node.jobTitle === 'string') {
      put(names, node.name.toLowerCase(), { value: node.name, sourceUrl: pageUrl, confidence: 0.75, method: 'json-ld' })
    }
  }

  // Microdata
  $('[itemscope]').each((_, el) => {
    const $el = $(el), type = ($el.attr('itemtype') ?? '')
    if (/PostalAddress/i.test(type)) {
      const parts = ['streetAddress', 'addressLocality', 'addressRegion', 'postalCode'].map((p) => $el.find(`[itemprop="${p}"]`).first().text().trim()).filter(Boolean)
      if (parts.length >= 2) put(addresses, parts.join(', ').toLowerCase(), { value: parts.join(', '), sourceUrl: pageUrl, confidence: 0.8, method: 'microdata' })
    }
    $el.find('[itemprop="telephone"]').each((__, t) => addPhone($(t).attr('content') ?? $(t).text(), 'microdata', 0.8))
    $el.find('[itemprop="email"]').each((__, t) => addEmail($(t).attr('content') ?? $(t).text(), 'microdata', 0.8))
  })

  // Anchors: mailto / tel / social
  $('a[href]').each((_, a) => {
    const href = ($(a).attr('href') ?? '').trim()
    if (/^mailto:/i.test(href)) addEmail(href, 'mailto', 0.95)
    else if (/^tel:/i.test(href)) addPhone(decodeURIComponent(href), 'tel', 0.95)
    else if (/^https?:|^\/\//i.test(href)) {
      const inChrome = $(a).closest('footer, header, nav, [class*="social"], [class*="footer"]').length > 0
      addSocial(href.startsWith('//') ? `https:${href}` : href, 'footer-link', inChrome ? 0.85 : 0.7)
    }
  })

  // Cloudflare-protected emails
  $('[data-cfemail]').each((_, el) => { const d = decodeCloudflareEmail($(el).attr('data-cfemail') ?? ''); if (d) addEmail(d, 'obfuscated-decoded', 0.8) })
  $('a[href*="/cdn-cgi/l/email-protection#"]').each((_, el) => {
    const d = decodeCloudflareEmail(($(el).attr('href') ?? '').split('#')[1] ?? ''); if (d) addEmail(d, 'obfuscated-decoded', 0.8)
  })

  // Visible text (scripts/styles removed). Footer / address / contact blocks rank higher.
  $('script, style, noscript, template').remove()
  // cheerio's text() joins neighbouring elements with nothing between them, which ran "contact", an address and "postal" into one word.
  // Every element except inline formatting (b, strong, em ...) gets a marker at both ends, and <br> is an end plus a start.
  $('*').each((_, el) => {
    if (INLINE_FORMATTING.has((el as { tagName?: string }).tagName?.toLowerCase() ?? '')) return
    $(el).prepend(OPEN).append(CLOSE)
  })
  $('br').replaceWith(CLOSE + OPEN)
  const marked = ($root: ReturnType<typeof $>) => $root.text().replace(/\s+/g, ' ')
  const fullText = marked($('body').length ? $('body') : $.root())
  const ctxText = marked($('footer, address, [class*="contact"], [id*="contact"], [class*="footer"]'))
  // Decoding "[at]" / "[dot]" reads a second view with every boundary as a single space, so markup around the tokens does not matter.
  // `origin` maps a position in that view back to the marked text, where the match must still stand alone ("[dot] co" + <span>m</span> is refused).
  const origin: number[] = []
  let plainText = ''
  for (let i = 0; i < fullText.length; i++) {
    const ch = MARKERS.test(fullText[i]) ? ' ' : fullText[i]
    if (ch === ' ' && plainText.endsWith(' ')) continue
    origin.push(i); plainText += ch
  }
  origin.push(fullText.length)
  for (const m of fullText.matchAll(EMAIL_RE)) {
    if (standsAlone(fullText, m.index, m.index + m[0].length)) addEmail(m[0], 'page-text', ctxText.includes(m[0]) ? 0.8 : 0.65)
  }
  for (const m of decodeMatches(plainText)) {
    const from = origin[m.index], to = origin[m.end], shape = spanShape(fullText.slice(from, to))
    if (shape.intact && standsAlone(fullText, from, to, EMAIL_EDGE, shape.open, shape.unmatched)) addEmail(m.address, 'obfuscated-decoded', 0.7)
  }
  for (const m of fullText.matchAll(PHONE_RE)) {
    if (INTL_PREFIX.test(fullText.slice(Math.max(0, m.index - 8), m.index))) continue
    if (standsAlone(fullText, m.index, m.index + m[0].length, PHONE_EDGE)) addPhone(m[0], 'page-text', ctxText.includes(m[0]) ? 0.7 : 0.55)
  }
  $('address').each((_, el) => {
    const t = $(el).text().replace(/[\u2063\u2064]/g, ' ').replace(/\s+/g, ' ').trim()
    if (/\d{1,6}\s+\S+.*\b[A-Z]{2}\b\s*\d{5}/.test(t)) put(addresses, t.toLowerCase(), { value: t, sourceUrl: pageUrl, confidence: 0.7, method: 'page-text' })
  })

  // OpenGraph (site-level facts only; used for corroboration, never as contact data)
  const openGraph: Record<string, string> = {}
  $('meta[property^="og:"]').each((_, m) => { const k = $(m).attr('property'); const v = $(m).attr('content'); if (k && v) openGraph[k] = v })

  return { emails: [...emails.values()], phones: [...phones.values()], addresses: [...addresses.values()], contactNames: [...names.values()], socials, jsonLd, openGraph }
}

/** Merge evidence across pages: same value → keep the best, +0.05 per extra distinct source page (cap .99). */
export function mergeEvidence(lists: Evidence[][], key: (v: string) => string = (v) => v.toLowerCase()): Evidence[] {
  const by = new Map<string, { best: Evidence; sources: Set<string> }>()
  for (const ev of lists.flat()) {
    const k = key(ev.value)
    const cur = by.get(k)
    if (!cur) by.set(k, { best: ev, sources: new Set([ev.sourceUrl]) })
    else { cur.sources.add(ev.sourceUrl); if (ev.confidence > cur.best.confidence) cur.best = ev }
  }
  return [...by.values()]
    .map(({ best, sources }) => ({ ...best, confidence: Math.min(0.99, Math.round((best.confidence + 0.05 * (sources.size - 1)) * 100) / 100) }))
    .sort((a, b) => b.confidence - a.confidence)
}
