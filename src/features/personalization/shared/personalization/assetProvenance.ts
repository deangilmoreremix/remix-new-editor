/**
 * Where a stock asset came from and under what licence, carried with the asset from the picker through import, the saved
 * project and duplication. Pure functions, no network. Everything is optional-safe: projects saved before this existed
 * simply have no provenance and keep working.
 */
import { licenseFlags, type OpenverseItem } from './openverseMedia'

export interface AssetProvenance {
  provider: string
  assetId: string
  creator: string
  creatorUrl?: string
  sourceUrl?: string
  /** Openverse licence slug with version when known, e.g. "by 4.0", "cc0 1.0". */
  license: string
  licenseUrl?: string
  /** Ready-to-publish credit text; empty string when the licence needs none (CC0, public domain). */
  creditLine: string
  /** ISO timestamp of the import. */
  importedAt: string
}

const MAX = 600
const s = (v: unknown, max = MAX): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const httpUrl = (v: unknown): string | undefined => {
  const t = s(v, 2000)
  return /^https?:\/\//i.test(t) ? t : undefined
}

export function provenanceFromOpenverse(item: OpenverseItem, importedAt: string = new Date().toISOString()): AssetProvenance {
  const line = item.attributionRequired ? item.attribution : ''
  return {
    provider: `openverse:${item.provider}`,
    assetId: item.id,
    creator: item.credit,
    creatorUrl: item.creditUrl,
    sourceUrl: item.landingUrl,
    license: item.licenseVersion ? `${item.license} ${item.licenseVersion}` : item.license,
    licenseUrl: item.licenseUrl,
    creditLine: line,
    importedAt,
  }
}

/** Defensive read of one saved record. Returns null when it lacks the fields that make it meaningful. */
export function normalizeProvenance(raw: unknown): AssetProvenance | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const provider = s(r.provider)
  const assetId = s(r.assetId)
  const license = s(r.license)
  if (!provider || !assetId || !license) return null
  const t = Date.parse(s(r.importedAt))
  const out: AssetProvenance = {
    provider, assetId, license,
    creator: s(r.creator) || 'Unknown creator',
    creditLine: s(r.creditLine),
    importedAt: Number.isFinite(t) ? new Date(t).toISOString() : new Date(0).toISOString(),
  }
  const cu = httpUrl(r.creatorUrl); if (cu) out.creatorUrl = cu
  const su = httpUrl(r.sourceUrl); if (su) out.sourceUrl = su
  const lu = httpUrl(r.licenseUrl); if (lu) out.licenseUrl = lu
  return out
}

/** Provenance keyed by the asset's URL (the same key imageHints use). Bad entries are dropped, never thrown on. */
export function normalizeProvenanceMap(raw: unknown): Record<string, AssetProvenance> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const out: Record<string, AssetProvenance> = {}
  for (const [url, v] of Object.entries(raw as Record<string, unknown>)) {
    const p = normalizeProvenance(v)
    if (url && p) out[url] = p
  }
  return Object.keys(out).length ? out : undefined
}

/** Settings with one asset's provenance recorded under its URL. Never mutates. */
export function withProvenance<T extends { assetProvenance?: Record<string, AssetProvenance> }>(settings: T, url: string, p: AssetProvenance | null | undefined): T {
  if (!url || !p) return settings
  return { ...settings, assetProvenance: { ...(settings.assetProvenance ?? {}), [url]: p } }
}

/** Copy the saved provenance onto settings that went through a normalizer which does not know the field. */
export function restoreProvenance<T extends object>(normalized: T, raw: unknown): T & { assetProvenance?: Record<string, AssetProvenance> } {
  const map = normalizeProvenanceMap((raw as { assetProvenance?: unknown } | null | undefined)?.assetProvenance)
  return map ? { ...normalized, assetProvenance: map } : normalized
}

/** Duplicating a project or re-saving media under new URLs: carry each record to its new key (old keys kept when unmapped). */
export function rekeyProvenance(map: Record<string, AssetProvenance> | undefined, urlMap: Record<string, string>): Record<string, AssetProvenance> | undefined {
  if (!map) return undefined
  const out: Record<string, AssetProvenance> = {}
  for (const [url, p] of Object.entries(map)) out[urlMap[url] ?? url] = { ...p }
  return out
}

/** Keep only the provenance of URLs the project still uses (an asset that was removed must not leave a stale credit). */
export function pruneProvenance(map: Record<string, AssetProvenance> | undefined, usedUrls: Iterable<string>): Record<string, AssetProvenance> | undefined {
  if (!map) return undefined
  const used = new Set(usedUrls)
  const out = Object.fromEntries(Object.entries(map).filter(([u]) => used.has(u)))
  return Object.keys(out).length ? out : undefined
}

// ---- usage rules ----

const licenseSlug = (p: Pick<AssetProvenance, 'license'>): string => p.license.toLowerCase().split(/\s+/)[0]
export const isPublicDomain = (p: Pick<AssetProvenance, 'license'>): boolean => ['cc0', 'pdm'].includes(licenseSlug(p))
export const isShareAlike = (p: Pick<AssetProvenance, 'license'>): boolean => licenseSlug(p).split('-').includes('sa')

export interface UsageVerdict {
  allowed: boolean
  /** Blocking reason when not allowed. */
  reason?: string
  /** Non-blocking notes to show the user (share-alike, credit needed). */
  warnings: string[]
}

/**
 * Whether an asset may be used. `willEdit`: the workflow crops, overlays, recolours or mixes it (all of personalization does).
 * `automated`: bulk or unattended personalization, where nobody reviews each asset, so only CC0 / public domain is allowed.
 */
export function usageVerdict(p: AssetProvenance, opts: { willEdit: boolean; automated?: boolean }): UsageVerdict {
  const flags = licenseFlags(licenseSlug(p))
  const warnings: string[] = []
  if (!flags.commercialOk) return { allowed: false, reason: 'Licensed for non-commercial use only.', warnings }
  if (opts.willEdit && !flags.derivativesOk) return { allowed: false, reason: 'No-derivatives licence: it cannot be cropped, overlaid or edited.', warnings }
  if (opts.automated && !isPublicDomain(p)) return { allowed: false, reason: 'Automated personalization only uses CC0 / public-domain media. Pick it by hand to use it.', warnings }
  if (isShareAlike(p)) warnings.push('Share-alike licence: a video that adapts this work may need to be shared under the same licence. Check before publishing.')
  if (flags.attributionRequired) warnings.push('Credit is required and is saved with the project.')
  return { allowed: true, warnings }
}

/** Prefer public-domain assets when choosing automatically; stable otherwise. */
export function preferPublicDomain<T extends { provenance?: AssetProvenance | null }>(candidates: T[]): T[] {
  const rank = (c: T) => (c.provenance && isPublicDomain(c.provenance) ? 0 : 1)
  return candidates.map((c, i) => ({ c, i })).sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i).map((x) => x.c)
}

/** One credit text for an export or MP4 description: unique lines for assets still in use, in a stable order. */
export function exportCredits(map: Record<string, AssetProvenance> | undefined, usedUrls?: Iterable<string>): string[] {
  if (!map) return []
  const used = usedUrls ? new Set(usedUrls) : null
  const seen = new Set<string>()
  const out: string[] = []
  for (const [url, p] of Object.entries(map)) {
    if (used && !used.has(url)) continue
    if (!p.creditLine) continue
    const line = [p.creditLine, p.sourceUrl].filter(Boolean).join(' ')
    if (seen.has(line)) continue
    seen.add(line)
    out.push(line)
  }
  return out
}

export function creditsDescription(map: Record<string, AssetProvenance> | undefined, usedUrls?: Iterable<string>): string {
  const lines = exportCredits(map, usedUrls)
  return lines.length ? `Credits:\n${lines.join('\n')}` : ''
}
