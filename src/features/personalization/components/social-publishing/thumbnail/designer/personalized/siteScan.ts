/**
 * The deeper website read for "Find pictures": the same research scan Video Outreach runs (`/api/personalization/discover-assets`,
 * depth "deep"), turned into what the designer needs: pictures that say where they came from and how good a match they are,
 * plus the business facts the scan read (headline, offer, location, a public review and brand colours), each with its page.
 *
 * Nothing is invented. A fact the scan did not read is simply missing, an offer is always shown as "from the website, check it
 * is current", and a review is never used until the person confirms they may use it.
 */
// @ts-expect-error plain JS module
import { createResearchClient, resultToProfile } from '../../../../../../../lib/outreach/research/client.js'
import type { AssetRole } from './assetPrefs'
import type { FoundPicture, PictureKind } from './websiteDiscovery'

export type ScanDepth = 'quick' | 'deep'

export const DEPTH_INFO: Record<ScanDepth, { label: string; blurb: string }> = {
  quick: { label: 'Quick', blurb: 'Reads the website and lists its logos and pictures. Fast.' },
  deep: { label: 'Deep', blurb: 'Reads many more pages through the research service and also finds the headline, offer, location and brand colours. Takes a few minutes.' },
}

export interface ScannedPicture extends FoundPicture {
  /** Where the picture was found (the page), or '' when the quick search did not record it. */
  sourcePage: string
  /** The scan's own label ("Product picture", "Storefront"…), or '' for the quick search. */
  label: string
  /** How the scan read it (for example "html"), or ''. */
  method: string
  /** 0 to 1: how well the scan thinks it matches. Absent when the scan did not say. */
  score?: number
  altText?: string
  /** The role the picture most likely has, used to suggest where it goes. Always a suggestion. */
  suggestedRole: AssetRole | null
}

export interface ScanFact { text: string; sourceUrl: string; method: string }
export interface BusinessFacts {
  headline?: ScanFact
  offer?: ScanFact
  location?: ScanFact
  testimonial?: ScanFact & { attribution?: string }
  /** Brand colours as #rrggbb, the page's own, best first. */
  colors: string[]
}
export interface ScanResult { website: string; depth: ScanDepth; pictures: ScannedPicture[]; facts: BusinessFacts; degraded: string; pagesCrawled: number }

const CATEGORY_ROLE: Record<string, AssetRole> = {
  logo: 'logo', product: 'product', service: 'service', completed_work: 'service', storefront: 'storefront',
  team: 'team', person: 'team', office: 'photo', brand: 'photo', branded_vehicle: 'photo',
}
const CATEGORY_KIND: Record<string, PictureKind> = { logo: 'logo', product: 'product', service: 'product', completed_work: 'product', storefront: 'reference', office: 'reference', brand: 'reference', branded_vehicle: 'reference', team: 'other', person: 'other' }
const LABELS: Record<string, string> = {
  logo: 'Logo', product: 'Product picture', service: 'Service picture', completed_work: 'Service picture (completed work)', storefront: 'Storefront', office: 'Office',
  brand: 'Brand picture', person: 'Person', team: 'Team', branded_vehicle: 'Branded vehicle',
}

/** The roles a picture of this kind most likely has, from the quick search's four buckets. */
export const ROLE_FOR_KIND: Record<PictureKind, AssetRole | null> = { logo: 'logo', product: 'product', reference: null, other: null }

const https = (u: unknown): string => { try { const x = new URL(String(u)); return x.protocol === 'https:' || x.protocol === 'http:' ? x.toString() : '' } catch { return '' } }
const text = (v: unknown, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

interface Sourced<T> { value: T; sourceUrl: string; method: string }
const first = <T,>(list: unknown): Sourced<T> | null => (Array.isArray(list) && list[0] && typeof list[0] === 'object' ? (list[0] as Sourced<T>) : null)

/** A scan profile -> the pictures worth offering, best match first. Unsafe addresses and unlabelled pictures are dropped. */
export function picturesFromProfile(profile: any): ScannedPicture[] {
  const seen = new Set<string>()
  const out: ScannedPicture[] = []
  const add = (p: ScannedPicture) => { if (p.url && !seen.has(p.url)) { seen.add(p.url); out.push(p) } }
  for (const a of Array.isArray(profile?.assets) ? profile.assets : []) {
    const url = https(a?.url)
    const category = String(a?.category || '')
    if (!url || !CATEGORY_ROLE[category]) continue
    const parts = [a.relevanceScore, a.qualityScore].filter((n: unknown) => Number.isFinite(n)) as number[]
    const score = parts.length ? Math.max(0, Math.min(1, parts.reduce((x, y) => x + y, 0) / parts.length)) : undefined
    add({ url, kind: a.isSiteLogo ? 'logo' : CATEGORY_KIND[category], sourcePage: https(a.sourceUrl), label: LABELS[category] ?? 'Picture', method: text(a.method, 40), ...(score !== undefined ? { score } : {}), altText: text(a.altText, 160), suggestedRole: a.isSiteLogo ? 'logo' : CATEGORY_ROLE[category] })
  }
  // Logo files named by the page's brand block come after the ones the scan scored, and only when not already listed.
  for (const f of Array.isArray(profile?.brand?.logos) ? profile.brand.logos : []) {
    const url = https(f?.value?.url)
    if (url) add({ url, kind: 'logo', sourcePage: https(f.sourceUrl), label: 'Logo', method: text(f.method, 40), suggestedRole: 'logo' })
  }
  return out.sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
}

const fact = (f: Sourced<unknown> | null, value: string): ScanFact | undefined => (f && value ? { text: value, sourceUrl: https(f.sourceUrl), method: text(f.method, 40) } : undefined)

/** A scan profile -> the facts the designer can offer. Every fact keeps the page it came from. */
export function factsFromProfile(profile: any): BusinessFacts {
  const messaging = (Array.isArray(profile?.brand?.messaging) ? profile.brand.messaging : []) as Array<Sourced<{ kind: string; text: string }>>
  const pick = (kind: string) => messaging.find((m) => m?.value?.kind === kind)
  const head = pick('headline') ?? pick('slogan') ?? pick('messaging')
  const loc = first<{ address?: string; name?: string }>(profile?.locations)
  const offer = first<{ title?: string }>(profile?.offers)
  const quote = first<{ quote?: string; attribution?: string }>(profile?.testimonials)
  const colors = (Array.isArray(profile?.brand?.colors) ? profile.brand.colors : []).map((c: Sourced<string>) => String(c?.value || '')).filter((c: string) => /^#[0-9a-f]{6}$/i.test(c))
  const testimonial = fact(quote, text(quote?.value?.quote, 240))
  return {
    ...(fact(head, text(head?.value?.text, 120)) ? { headline: fact(head, text(head?.value?.text, 120)) } : {}),
    ...(fact(offer, text(offer?.value?.title, 120)) ? { offer: fact(offer, text(offer?.value?.title, 120)) } : {}),
    ...(fact(loc, cityOf(loc?.value?.address || loc?.value?.name || '')) ? { location: fact(loc, cityOf(loc?.value?.address || loc?.value?.name || '')) } : {}),
    ...(testimonial ? { testimonial: { ...testimonial, ...(text(quote?.value?.attribution, 80) ? { attribution: text(quote?.value?.attribution, 80) } : {}) } } : {}),
    colors: [...new Set<string>(colors.map((c: string) => c.toLowerCase()))].slice(0, 6),
  }
}

/** "12 Main St, Austin, TX 78701" -> "Austin, TX". Falls back to the text itself, trimmed, so nothing is made up. */
export function cityOf(address: string): string {
  const raw = text(address, 160)
  if (!raw) return ''
  const parts = raw.split(',').map((p) => p.trim()).filter(Boolean)
  if (parts.length >= 3) {
    const state = parts[parts.length - 1].replace(/\s*\d{4,6}(-\d{4})?\s*$/, '').trim()
    return state ? `${parts[parts.length - 2]}, ${state}` : parts[parts.length - 2]
  }
  return parts.length === 2 ? parts[1].replace(/\s*\d{4,6}(-\d{4})?\s*$/, '').trim() || parts[0] : parts[0]
}

export class ScanError extends Error { constructor(message: string) { super(message); this.name = 'ScanError' } }

export interface ScanDeps { client?: ReturnType<typeof createResearchClient> }

/** Runs the deep scan and waits for it. Rejects with a ScanError whose message is fit to show. */
export async function deepScanSite(website: string, options: { signal?: AbortSignal; onStatus?: (message: string) => void } & ScanDeps = {}): Promise<ScanResult> {
  const client = options.client ?? createResearchClient()
  const site = https(/^[a-z][a-z0-9+.-]*:\/\//i.test(website.trim()) ? website.trim() : `https://${website.trim()}`)
  if (!site || !site.includes('.')) throw new ScanError('Enter the business website, like nairdental.com.')
  options.onStatus?.('Starting the deep read…')
  const started = await client.start({ website: site, depth: 'deep', signal: options.signal })
  if (!started.ok) throw new ScanError(started.error === 'cancelled' ? 'Search cancelled.' : `The deep read could not start: ${started.error}.`)
  let body: unknown
  if (started.immediate) body = started.immediate
  else {
    const done = await client.follow(started.jobId, { signal: options.signal, onUpdate: (u: { status: string; pagesCrawled: number }) => options.onStatus?.(u.pagesCrawled ? `Reading the website… ${u.pagesCrawled} pages` : 'Reading the website…') })
    if (done.state === 'cancelled') throw new ScanError('Search cancelled.')
    if (done.state === 'resumable') throw new ScanError('The deep read is taking longer than expected. Try again in a few minutes.')
    if (done.state === 'failed') throw new ScanError(`The deep read stopped: ${text(done.error, 140) || 'it did not finish'}.`)
    body = done.body
  }
  const { profile, degraded } = resultToProfile(body, { website: site, depth: 'deep' })
  return { website: site, depth: 'deep', pictures: picturesFromProfile(profile), facts: factsFromProfile(profile), degraded: degraded || '', pagesCrawled: Number(profile?.coverage?.pagesCrawled) || 0 }
}

/** The quick search's pictures in the same shape as the deep one, so both are listed and chosen the same way. */
export function fromQuick(list: FoundPicture[], website: string): ScannedPicture[] {
  return list.map((p) => ({ ...p, sourcePage: https(/^[a-z][a-z0-9+.-]*:\/\//i.test(website) ? website : `https://${website}`), label: '', method: '', suggestedRole: ROLE_FOR_KIND[p.kind] }))
}

/**
 * One suggestion per empty slot: the best matching picture that has not been used yet and was not rejected.
 * A picture that already has an approved role is offered for that role first. Returns slot -> picture.
 */
export function recommendAssets(pictures: ScannedPicture[], opts: { filled: ReadonlySet<string>; rejected: ReadonlySet<string>; roles: Record<string, AssetRole>; slotRoles: Record<string, AssetRole> }): Record<string, { picture: ScannedPicture; reason: string }> {
  const out: Record<string, { picture: ScannedPicture; reason: string }> = {}
  const taken = new Set<string>()
  const usable = pictures.filter((p) => !opts.rejected.has(p.url))
  for (const [slot, role] of Object.entries(opts.slotRoles)) {
    if (opts.filled.has(slot)) continue
    const approved = usable.find((p) => opts.roles[p.url] === role && !taken.has(p.url))
    const likely = approved ?? usable.filter((p) => p.suggestedRole === role && !taken.has(p.url)).sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0]
    if (!likely) continue
    taken.add(likely.url)
    out[slot] = { picture: likely, reason: approved ? 'You approved it for this earlier' : likely.label ? `Found as: ${likely.label}${likely.score !== undefined ? ` (${Math.round(likely.score * 100)}% match)` : ''}` : 'Looks like it belongs here' }
  }
  return out
}

/** The longest quote the thumbnail's headline can hold without being cut. */
export const MAX_QUOTE = 90

/**
 * A review made short enough for a headline without changing what it says: the whole review when it fits, else the first
 * complete sentence that fits. Returns '' when no complete sentence fits, so a review is never cut in the middle.
 */
export function fitQuote(quote: string, max = MAX_QUOTE): string {
  const t = text(quote, 400)
  if (!t) return ''
  if (Array.from(t).length <= max) return t
  const sentences = t.match(/[^.!?]+[.!?]+(?=\s|$)/g) ?? []
  const first = (sentences[0] ?? '').trim()
  return first && Array.from(first).length <= max ? first : ''
}
