/**
 * Maps the Scrapling Beam worker's snake_case result onto the contract the
 * personalization modal already reads (`result.discoveredAssets`), and syncs a
 * Beam-backed job row. Shared by the base route GET and the /status route so
 * the client's existing polling works for deep discovery.
 */
import type { DiscoveredAsset, DiscoveredAssetCategory } from '../shared/personalization/types'
import type { BeamDiscoveryResponse, BeamJobUsage } from './discoveryBeamClient'

const CATEGORIES: ReadonlySet<string> = new Set<DiscoveredAssetCategory>([
  'person', 'logo', 'product', 'service', 'completed_work', 'storefront',
  'office', 'branded_vehicle', 'team', 'brand', 'irrelevant',
])

type BeamAsset = BeamDiscoveryResponse['discovered_assets'][number]

export function normalizeBeamAsset(a: BeamAsset): DiscoveredAsset | null {
  if (!a || typeof a.preview_url !== 'string' || !/^https?:\/\//i.test(a.preview_url)) return null
  const category = CATEGORIES.has(a.category) ? (a.category as DiscoveredAssetCategory) : 'irrelevant'
  return {
    id: a.id,
    sourceUrl: a.source_url || a.preview_url,
    previewUrl: a.preview_url,
    sourceType: 'WEBSITE',
    category,
    confidence: a.confidence,
    qualityScore: a.quality_score,
    relevanceScore: a.relevance_score,
    selected: false,
    recommended: false,
    rejected: category === 'irrelevant',
    assignedSection: null,
    autoAssigned: false,
    sourcePage: a.source_page,
    altText: a.alt_text,
    extractionMethod: a.extraction_method,
    extractedAt: a.extracted_at,
    relatedName: a.related_name,
    relatedKind: a.related_kind === 'product' || a.related_kind === 'service' || a.related_kind === 'team' ? a.related_kind : undefined,
    ...(typeof a.subtype === 'string' && a.subtype ? { subtype: a.subtype.slice(0, 40) } : {}),
    ...(Number.isFinite(a.width) && Number.isFinite(a.height) && (a.width as number) > 0 && (a.height as number) > 0 ? { width: a.width as number, height: a.height as number } : {}),
    ...(Number.isFinite(a.aspect_ratio) ? { aspectRatio: a.aspect_ratio as number } : {}),
    ...(a.orientation === 'landscape' || a.orientation === 'portrait' || a.orientation === 'square' ? { orientation: a.orientation } : {}),
    ...(a.transparency_hint === 'likely' || a.transparency_hint === 'possible' || a.transparency_hint === 'unlikely' ? { transparencyHint: a.transparency_hint } : {}),
    ...(typeof a.reason === 'string' && a.reason ? { reason: a.reason.slice(0, 240) } : {}),
  }
}

const count = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined)

/** Per-job metering in camelCase; undefined when the worker predates it (a missing key never becomes a fake zero). */
export function normalizeBeamUsage(u: BeamJobUsage | null | undefined): { pagesCrawled?: number; bytesFetched?: number; durationMs?: number; pagesBlocked?: number } | undefined {
  if (!u || typeof u !== 'object') return undefined
  const out = { pagesCrawled: count(u.pages_crawled), bytesFetched: count(u.bytes_fetched), durationMs: count(u.duration_ms), pagesBlocked: count(u.pages_blocked) }
  return Object.values(out).some((v) => v !== undefined) ? out : undefined
}

/** The worker's blocked reason as a short plain string (control characters removed); undefined when absent or not text. */
export function normalizeBlockedReason(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  // eslint-disable-next-line no-control-regex
  const t = v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 240)
  return t || undefined
}

/** Customer wording shown when the site blocks automated access. Never repeats the worker text. */
export const BLOCKED_SITE_MESSAGE = 'This website blocks automated access (for example with a security check or a sign-in page), so we could not read it. You can also type your business details in by hand.'

export function normalizeBeamResult(result: BeamDiscoveryResponse | undefined | null): Record<string, unknown> | null {
  if (!result) return null
  const assets = (Array.isArray(result.discovered_assets) ? result.discovered_assets : [])
    .map(normalizeBeamAsset)
    .filter((x): x is DiscoveredAsset => x !== null)
  return {
    ok: !result.error,
    providerUsed: 'scrapling_beam',
    depth: result.depth,
    pagesCrawled: result.pages_crawled,
    rawCandidates: result.raw_candidates,
    cacheHit: result.cache_hit,
    duration: result.duration_ms,
    businessProfile: result.business_profile ?? null,
    discoveredAssets: assets,
    count: assets.length,
    usage: normalizeBeamUsage(result.usage),
    blockedReason: normalizeBlockedReason(result.blocked_reason),
  }
}
