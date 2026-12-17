/**
 * Discovered business videos for the existing personalization roles. Pure and deterministic: it ranks and explains, it never downloads
 * anything and never picks for the customer. A video belongs to a product or service only when the worker found exactly one match, so
 * choosing Product B never yields Product A's demonstration. Only a plain https file can be imported; embedded (YouTube / Vimeo) and
 * streaming videos stay reference-only. Whether the site's owner allows reuse is the customer's to confirm, never assumed.
 */
import type { BeamBusinessProfile, ProfileVideo } from './beamProfileContent'

export type VideoPurpose = 'product_demo' | 'service_demo' | 'promotional' | 'facility' | 'testimonial' | 'other'
export type VideoKind = 'direct' | 'embed' | 'reference'

export interface DiscoveredVideo {
  id: string
  url: string
  kind: VideoKind
  provider?: string
  title: string
  description?: string
  posterUrl?: string
  durationSeconds?: number
  width?: number
  height?: number
  purpose: VideoPurpose
  product?: string
  service?: string
  sourceUrl: string
  method: string
  confidence: number
  /** A plain https media file the browser can fetch. Everything else is reference-only. */
  importEligible: boolean
  /** Why it is reference-only, or any other plain-language caution. */
  note?: string
}

const norm = (v: string | null | undefined): string => (v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const https = (u: string | null | undefined): string | undefined => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : undefined)
const num = (v: unknown, lo: number, hi: number): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined)
const PURPOSES = new Set<string>(['product_demo', 'service_demo', 'promotional', 'facility', 'testimonial', 'other'])
const DIRECT_EXT = /\.(mp4|webm|mov|m4v)$/i

function fromItem(v: ProfileVideo): DiscoveredVideo | null {
  if (!v || typeof v.url !== 'string' || !/^https?:\/\//i.test(v.url)) return null
  const kind: VideoKind = v.kind === 'direct' || v.kind === 'embed' ? v.kind : 'reference'
  // The server decides eligibility, but the client never trusts it for a non-https or non-file address.
  const eligible = kind === 'direct' && v.import_eligible === true && /^https:\/\//i.test(v.url)
  return {
    id: v.video_id || `vid_${norm(v.url).slice(0, 24)}`, url: v.url, kind, provider: v.provider ?? undefined,
    title: (v.title ?? '').trim() || titleFromUrl(v.url), description: v.description ?? undefined, posterUrl: https(v.poster_url),
    durationSeconds: num(v.duration_seconds, 0.1, 36000), width: num(v.width, 16, 8192), height: num(v.height, 16, 8192),
    purpose: PURPOSES.has(String(v.purpose)) ? (v.purpose as VideoPurpose) : 'other', product: v.product ?? undefined, service: v.service ?? undefined,
    sourceUrl: v.source_url, method: v.method ?? 'unknown', confidence: typeof v.confidence === 'number' ? v.confidence : 0.5,
    importEligible: eligible, note: v.note ?? (eligible ? undefined : 'Reference only.'),
  }
}

function titleFromUrl(u: string): string {
  try { const last = new URL(u).pathname.split('/').filter(Boolean).pop() ?? ''; return decodeURIComponent(last).replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim() || 'Video' } catch { return 'Video' }
}

/** The videos a profile carries, from the normalized list when the worker sent it, else from the older bare address lists (no attribution then). */
export function discoveredVideos(profile: BeamBusinessProfile | null | undefined): DiscoveredVideo[] {
  if (!profile) return []
  const out: DiscoveredVideo[] = []
  const seen = new Set<string>()
  const push = (v: DiscoveredVideo | null) => { if (v && !seen.has(v.url)) { seen.add(v.url); out.push(v) } }
  for (const it of profile.video_items ?? []) push(fromItem(it))
  const legacy: Array<{ url: string; product?: string; service?: string; source: string }> = []
  for (const u of profile.videos ?? []) legacy.push({ url: u, source: profile.about_source_url || profile.website || u })
  for (const p of profile.products ?? []) for (const u of p.video_urls ?? []) legacy.push({ url: u, product: p.name ?? undefined, source: p.source_url })
  for (const s of profile.services ?? []) for (const u of s.video_urls ?? []) legacy.push({ url: u, service: s.name ?? undefined, source: s.source_url })
  for (const l of legacy) {
    if (seen.has(l.url) || !/^https?:\/\//i.test(l.url)) continue
    const direct = DIRECT_EXT.test((() => { try { return new URL(l.url).pathname } catch { return '' } })()) && /^https:\/\//i.test(l.url)
    push({
      id: `vid_${norm(l.url).slice(0, 24)}`, url: l.url, kind: direct ? 'direct' : /youtube|vimeo/i.test(l.url) ? 'embed' : 'reference',
      title: titleFromUrl(l.url), purpose: l.product ? 'product_demo' : l.service ? 'service_demo' : 'other', product: l.product, service: l.service,
      sourceUrl: l.source, method: 'listed', confidence: 0.5, importEligible: direct, note: direct ? undefined : 'Reference only.',
    })
  }
  return out
}

export interface VideoSelection {
  /** The chosen item's own videos, best first. */
  own: DiscoveredVideo[]
  /** Business-wide footage that belongs to no product or service: shown as a clearly labelled alternative. */
  general: DiscoveredVideo[]
  /** The name of a chosen item that has no demonstration of its own; the specific demonstration is unavailable. */
  unavailableFor?: string
  /** What was chosen (product or service names), as matched to the profile. */
  chosen: string[]
}

const RANK: Record<VideoKind, number> = { direct: 0, embed: 1, reference: 2 }
const byUsefulness = (a: DiscoveredVideo, b: DiscoveredVideo) => RANK[a.kind] - RANK[b.kind] || b.confidence - a.confidence

/**
 * Videos for what the customer chose to feature (`productService` is the form's comma list). Another item's video is never offered for the
 * chosen one: footage attributed to a different product or service is left out entirely, and a chosen item with none says so.
 */
export function videosForSelection(videos: readonly DiscoveredVideo[], productService: string | undefined | null): VideoSelection {
  const chosen = (productService ?? '').split(',').map((n) => n.trim()).filter(Boolean)
  const keys = new Set(chosen.map(norm))
  const own = videos.filter((v) => keys.has(norm(v.product)) || keys.has(norm(v.service))).sort(byUsefulness)
  const general = videos.filter((v) => !v.product && !v.service).sort(byUsefulness)
  const unavailableFor = chosen.length > 0 && own.length === 0 ? chosen[0] : undefined
  return { own, general, unavailableFor, chosen }
}

/** `source`: the business published nothing usable, so the campaign's own source video is kept as it is (only said by a bulk plan, which knows the source video). */
export type VideoRecommendationStatus = 'selected_item' | 'general' | 'source' | 'missing'
export interface VideoRecommendation { status: VideoRecommendationStatus; video: DiscoveredVideo | null; reason: string }

/**
 * One suggested clip per business, from metadata only (nothing is downloaded). Order: the chosen item's own demonstration, then the
 * business's own promotional footage, then facility footage; with none usable the status says so plainly. Only importable files are
 * recommended for use; a reference-only video is named as a reference, never as footage to place.
 */
export function recommendVideo(profile: BeamBusinessProfile | null | undefined, productService: string | undefined | null): VideoRecommendation {
  const all = discoveredVideos(profile)
  if (all.length === 0) return { status: 'missing', video: null, reason: 'This business’s website published no videos.' }
  const sel = videosForSelection(all, productService)
  const usable = (v: DiscoveredVideo) => v.importEligible
  const own = sel.own.find(usable)
  if (own) return { status: 'selected_item', video: own, reason: `${own.product ?? own.service}’s own demonstration, published on ${hostOf(own.sourceUrl)}.` }
  const general = [...sel.general.filter((v) => v.purpose === 'promotional'), ...sel.general.filter((v) => v.purpose === 'facility'), ...sel.general.filter((v) => v.purpose === 'other')].find(usable)
  if (general) {
    const ref = sel.own[0]
    const lead = sel.unavailableFor
      ? `No demonstration of ${sel.unavailableFor} was published. `
      : ref ? `${ref.product ?? ref.service}’s own video can’t be imported (${ref.note ?? 'reference only'}). ` : ''
    return { status: 'general', video: general, reason: `${lead}Business footage instead: ${general.title}.` }
  }
  const refOnly = sel.own[0] ?? sel.general[0]
  return { status: 'missing', video: null, reason: refOnly ? `The videos found are reference-only (${refOnly.note ?? 'cannot be imported'}).` : 'No importable video was found.' }
}

function hostOf(u: string): string { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return 'the website' } }

/** The few facts that make footage fit a 9:16 / 16:9 / 1:1 layout, from the published size (or null when the page published none). */
export function videoAspect(v: Pick<DiscoveredVideo, 'width' | 'height'>): number | null {
  return v.width && v.height ? v.width / v.height : null
}

/** A plain statement of how well published footage suits a target aspect (width / height). Never claims more than the page published. */
export function videoFit(v: Pick<DiscoveredVideo, 'width' | 'height'>, targetAspect: number): { fits: boolean | null; text: string } {
  const a = videoAspect(v)
  if (a == null) return { fits: null, text: 'Size not published; checked when previewed.' }
  const ratio = a / targetAspect
  if (ratio > 0.9 && ratio < 1.1) return { fits: true, text: 'Matches the video’s shape.' }
  return { fits: false, text: ratio > 1 ? 'Wider than the video: the sides would be cropped.' : 'Taller than the video: the top and bottom would be cropped.' }
}

/**
 * The customer's approval of one discovered video for the "source footage" role. It is a reference, not the media: an imported file lives
 * only in this browser tab, so after a reload the approval remains and the footage can be brought in again with one click. Saved with the
 * rest of the preview state, which is how it reaches the project and other devices.
 */
export interface ApprovedFootage {
  videoId: string
  /** The media address that was approved. */
  url: string
  title: string
  purpose: VideoPurpose
  product?: string
  service?: string
  /** The page that published it. */
  sourceUrl: string
  /** The customer confirmed they have the right to use this video. Required for an approval to exist. */
  rightsConfirmed: true
  approvedAt: string
  durationSeconds?: number
  width?: number
  height?: number
}

export function approvalFor(v: DiscoveredVideo, probe?: { durationSeconds?: number; width?: number; height?: number }, now: Date = new Date()): ApprovedFootage {
  return {
    videoId: v.id, url: v.url, title: v.title, purpose: v.purpose, product: v.product, service: v.service, sourceUrl: v.sourceUrl,
    rightsConfirmed: true, approvedAt: now.toISOString(),
    durationSeconds: probe?.durationSeconds ?? v.durationSeconds, width: probe?.width ?? v.width, height: probe?.height ?? v.height,
  }
}

/** Only a well-formed approval of an https file, with the rights confirmation, survives a load. */
export function sanitizeApprovedFootage(input: unknown): ApprovedFootage | null {
  if (!input || typeof input !== 'object') return null
  const a = input as Record<string, unknown>
  if (a.rightsConfirmed !== true || typeof a.url !== 'string' || !/^https:\/\//i.test(a.url) || typeof a.videoId !== 'string' || typeof a.sourceUrl !== 'string') return null
  const text = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined)
  const purpose = typeof a.purpose === 'string' && PURPOSES.has(a.purpose) ? (a.purpose as VideoPurpose) : 'other'
  return {
    videoId: a.videoId.slice(0, 64), url: a.url, title: text(a.title, 160) ?? 'Video', purpose, product: text(a.product, 120), service: text(a.service, 120),
    sourceUrl: a.sourceUrl, rightsConfirmed: true, approvedAt: text(a.approvedAt, 40) ?? new Date(0).toISOString(),
    durationSeconds: num(a.durationSeconds, 0.1, 36000), width: num(a.width, 16, 8192), height: num(a.height, 16, 8192),
  }
}
