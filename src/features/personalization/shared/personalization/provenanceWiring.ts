/**
 * Glue between the asset provenance model (assetProvenance.ts) and a project's preview settings: which credits belong to a
 * rendered video, what is carried when a project is duplicated or saved, and whether an imported asset may be used at all.
 * Pure functions, no network. Exposed for the host modal, the export path and the bulk manifest alike.
 */
import {
  creditsDescription, exportCredits, pruneProvenance, rekeyProvenance, usageVerdict, withProvenance,
  type AssetProvenance, type UsageVerdict,
} from './assetProvenance'
import type { PersonalizationPreviewSettings, PreviewInputProps } from './preview/types'

type WithProvenance = { assetProvenance?: Record<string, AssetProvenance> }

/** Every string held anywhere in the settings (other than the provenance map itself and the measured image hints), as a set. */
export function settingsStrings(settings: object | null | undefined): Set<string> {
  const out = new Set<string>()
  const skip = new Set(['assetProvenance', 'imageHints'])
  const walk = (v: unknown, depth: number): void => {
    if (depth > 8 || v == null) return
    if (typeof v === 'string') { if (v) out.add(v); return }
    if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1); return }
    if (typeof v === 'object') for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (!skip.has(k)) walk(x, depth + 1)
  }
  walk(settings, 0)
  return out
}

/** Keep only the provenance of URLs the settings (or `extraUsed`, e.g. the project's saved logo/product URLs) still use. */
export function pruneSettingsProvenance<T extends WithProvenance>(settings: T, extraUsed: Iterable<string> = []): T {
  if (!settings.assetProvenance) return settings
  const pruned = pruneProvenance(settings.assetProvenance, [...settingsStrings(settings), ...extraUsed])
  const { assetProvenance: _drop, ...rest } = settings
  void _drop
  return (pruned ? { ...rest, assetProvenance: pruned } : rest) as T
}

/**
 * Duplicating a project or re-saving its media under new URLs: each provenance record follows its asset to the new URL, then
 * records of assets the copy does not use are dropped (a removed asset must not leave a stale credit in the copy).
 */
export function duplicateSettingsProvenance<T extends WithProvenance>(settings: T, urlMap: Record<string, string>, extraUsed: Iterable<string> = []): T {
  if (!settings.assetProvenance) return settings
  const mapped = (u: string) => urlMap[u] ?? u
  const rekeyed = rekeyProvenance(settings.assetProvenance, urlMap)
  const used = [...settingsStrings(settings), ...extraUsed].map(mapped)
  const pruned = pruneProvenance(rekeyed, used)
  const { assetProvenance: _drop, ...rest } = settings
  void _drop
  return (pruned ? { ...rest, assetProvenance: pruned } : rest) as T
}

/** Move a record from the URL it was first stored under (a local blob) to the durable one. Returns the same object when there is none. */
export function moveProvenance<T extends WithProvenance>(settings: T, fromUrls: string[], toUrl: string): T {
  const map = settings.assetProvenance
  if (!map || !toUrl) return settings
  const from = fromUrls.find((u) => u && u !== toUrl && map[u])
  if (!from) return settings
  const next = rekeyProvenance(map, { [from]: toUrl }) as Record<string, AssetProvenance>
  return { ...settings, assetProvenance: next }
}

/** URLs a rendered video actually draws: everything in its settings plus the brand images, footage and audio. */
export function usedUrlsOfInput(input: Pick<PreviewInputProps, 'settings' | 'brand' | 'audioUrl' | 'videoUrl'>): string[] {
  const b = input.brand
  return [...settingsStrings(input.settings), b?.logoUrl, b?.productUrl, b?.serviceUrl, input.audioUrl, input.videoUrl].filter((u): u is string => typeof u === 'string' && u.length > 0)
}

/** The credits text for the MP4 description (empty string when no used asset needs a credit). */
export function creditsForInput(input: Pick<PreviewInputProps, 'settings' | 'brand' | 'audioUrl' | 'videoUrl'>): string {
  return creditsDescription(input.settings?.assetProvenance, usedUrlsOfInput(input))
}

export interface CreditManifestEntry {
  assetUrl: string
  provider: string
  assetId: string
  creator: string
  license: string
  licenseUrl?: string
  sourceUrl?: string
  creditLine: string
}

/** One structured row per used asset with provenance, for a bulk manifest (CSV/JSON). Stable order, no duplicates by URL. */
export function creditManifestForInput(input: Pick<PreviewInputProps, 'settings' | 'brand' | 'audioUrl' | 'videoUrl'>): CreditManifestEntry[] {
  const map = input.settings?.assetProvenance
  if (!map) return []
  const used = new Set(usedUrlsOfInput(input))
  return Object.entries(map)
    .filter(([url]) => used.has(url))
    .map(([assetUrl, p]) => ({ assetUrl, provider: p.provider, assetId: p.assetId, creator: p.creator, license: p.license, licenseUrl: p.licenseUrl, sourceUrl: p.sourceUrl, creditLine: p.creditLine }))
}

/** Same lines as `creditsForInput`, as an array (for a manifest column). */
export function creditLinesForInput(input: Pick<PreviewInputProps, 'settings' | 'brand' | 'audioUrl' | 'videoUrl'>): string[] {
  return exportCredits(input.settings?.assetProvenance, usedUrlsOfInput(input))
}

/**
 * Whether a used asset may go into an UNATTENDED render. Automated personalization accepts CC0 / public domain only, and nothing
 * whose licence forbids edits (all of personalization edits). Returns one message per refused asset; empty means fine.
 */
export function automatedUsageIssues(input: Pick<PreviewInputProps, 'settings' | 'brand' | 'audioUrl' | 'videoUrl'>): string[] {
  const map = input.settings?.assetProvenance
  if (!map) return []
  const used = new Set(usedUrlsOfInput(input))
  const out: string[] = []
  for (const [url, p] of Object.entries(map)) {
    if (!used.has(url)) continue
    const v = usageVerdict(p, { willEdit: true, automated: true })
    if (!v.allowed) out.push(`${p.provider} ${p.assetId} (${p.license}): ${v.reason}`)
  }
  return out
}

/** Throws the verdict's reason when the asset may not be used. The picker and the stock popup show the message. */
export function assertUsable(p: AssetProvenance, opts: { willEdit?: boolean; automated?: boolean } = {}): UsageVerdict {
  const v = usageVerdict(p, { willEdit: opts.willEdit ?? true, automated: opts.automated ?? false })
  if (!v.allowed) throw new Error(v.reason ?? 'This asset cannot be used here.')
  return v
}

/** Record an imported asset's provenance under its URL (never mutates). */
export function recordProvenance(settings: PersonalizationPreviewSettings, url: string, p: AssetProvenance | null | undefined): PersonalizationPreviewSettings {
  return withProvenance(settings, url, p)
}
