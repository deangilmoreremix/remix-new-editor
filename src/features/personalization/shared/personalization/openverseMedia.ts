/**
 * Openverse results -> the shape the stock pickers use, with the provenance Openverse requires kept attached.
 * Pure functions only (no network): the picker calls our own /api/openverse/picker proxy and passes the JSON here.
 */

import { parseRetryAfter } from './audioPickerModel'

export type OpenverseKind = 'images' | 'audio'

export type OpenverseItem = {
  id: string
  source: 'openverse'
  kind: OpenverseKind
  name: string
  /** Small preview image. */
  thumb: string
  /** The file itself (image) or the playable audio file. */
  src: string
  width?: number
  height?: number
  /** Audio length in seconds. */
  duration?: number
  filetype?: string
  credit: string
  creditUrl?: string
  /** Where the work lives at its original source. */
  landingUrl?: string
  /** Original catalogue (flickr, wikimedia, jamendo, freesound…). */
  provider: string
  license: string
  licenseVersion?: string
  licenseUrl?: string
  /** Ready-to-publish credit line from Openverse. */
  attribution: string
  /** False for NC licences: such media must not go into marketing or outreach videos. */
  commercialOk: boolean
  /** False for ND licences: such media must not be edited, cropped or overlaid. */
  derivativesOk: boolean
  /** cc0 and public-domain marks need no credit; everything else does. */
  attributionRequired: boolean
}

type Raw = Record<string, unknown>
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

/** Licence flags from Openverse's licence slug (by, by-sa, by-nc-nd, cc0, pdm, sampling+, nc-sampling+). */
export function licenseFlags(license: string): { commercialOk: boolean; derivativesOk: boolean; attributionRequired: boolean } {
  const parts = license.toLowerCase().split('-')
  const publicDomain = parts[0] === 'cc0' || parts[0] === 'pdm'
  return {
    commercialOk: !parts.includes('nc'),
    derivativesOk: !parts.includes('nd'),
    attributionRequired: !publicDomain,
  }
}

function base(raw: Raw, kind: OpenverseKind): OpenverseItem | null {
  const id = str(raw.id)
  const src = str(raw.url)
  if (!id || !/^https:\/\//i.test(src)) return null // plain http or missing: never import it
  const license = str(raw.license)
  const creator = str(raw.creator)
  const flags = licenseFlags(license)
  const title = str(raw.title) || (kind === 'audio' ? 'Audio' : 'Image')
  return {
    id,
    source: 'openverse',
    kind,
    name: title,
    thumb: str(raw.thumbnail) || (kind === 'images' ? src : ''),
    src,
    filetype: str(raw.filetype) || undefined,
    credit: creator || str(raw.source) || 'Unknown creator',
    creditUrl: str(raw.creator_url) || undefined,
    landingUrl: str(raw.foreign_landing_url) || undefined,
    provider: str(raw.provider) || str(raw.source) || 'openverse',
    license,
    licenseVersion: str(raw.license_version) || undefined,
    licenseUrl: str(raw.license_url) || undefined,
    attribution: str(raw.attribution) || (creator ? `"${title}" by ${creator}` : `"${title}"`),
    ...flags,
  }
}

export function normalizeOpenverseImage(raw: Raw): OpenverseItem | null {
  const item = base(raw, 'images')
  if (!item) return null
  return { ...item, width: num(raw.width), height: num(raw.height) }
}

export function normalizeOpenverseAudio(raw: Raw): OpenverseItem | null {
  const item = base(raw, 'audio')
  if (!item) return null
  const ms = num(raw.duration) // Openverse reports audio length in milliseconds
  return { ...item, duration: ms === undefined ? undefined : Math.round(ms / 100) / 10 }
}

export function normalizeOpenverseResults(kind: OpenverseKind, body: unknown): OpenverseItem[] {
  const results = (body as { results?: unknown })?.results
  if (!Array.isArray(results)) return []
  const fn = kind === 'images' ? normalizeOpenverseImage : normalizeOpenverseAudio
  return results.map((r) => fn(r as Raw)).filter((x): x is OpenverseItem => x !== null)
}

/** Whether an item may be placed in a SmartVideo output. Commercial use is always required here. */
export function usableInOutput(item: OpenverseItem, opts: { willEdit: boolean }): boolean {
  return item.commercialOk && (!opts.willEdit || item.derivativesOk)
}

/** The credit text to save with the project and show wherever the media appears. */
export function creditLine(item: OpenverseItem): string | null {
  return item.attributionRequired ? item.attribution : null
}

export type OpenverseSearchResult =
  | { ok: true; items: OpenverseItem[]; hasMore: boolean }
  | { ok: false; items: []; hasMore: false; error: string; rateLimited: boolean; /** Seconds to wait before the next call, from Retry-After (default 60). Only set when rateLimited. */ retryAfterSec?: number }

const PAGE_SIZE = 20

/** Search through our own proxy (anonymous unless the server holds a token). */
export async function searchOpenverse(
  kind: OpenverseKind,
  query: string,
  opts: { page?: number; signal?: AbortSignal; fetchImpl?: typeof fetch; params?: Record<string, string> } = {},
): Promise<OpenverseSearchResult> {
  const q = query.trim().slice(0, 100)
  if (!q) return { ok: true, items: [], hasMore: false }
  const url = new URL(`/api/openverse/picker/${kind}/search`, 'http://local')
  url.searchParams.set('q', q)
  url.searchParams.set('page', String(Math.max(1, opts.page ?? 1)))
  url.searchParams.set('page_size', String(PAGE_SIZE))
  for (const [k, v] of Object.entries(opts.params ?? {})) if (v) url.searchParams.set(k, v)
  try {
    const res = await (opts.fetchImpl ?? fetch)(`${url.pathname}${url.search}`, { signal: opts.signal })
    if (res.status === 429) {
      const retryAfterSec = parseRetryAfter(res.headers?.get?.('Retry-After'))
      return { ok: false, items: [], hasMore: false, error: `Openverse is busy right now. Try again in ${retryAfterSec <= 90 ? `${retryAfterSec} seconds` : 'a few minutes'}.`, rateLimited: true, retryAfterSec }
    }
    if (!res.ok) return { ok: false, items: [], hasMore: false, error: `Openverse search failed (${res.status})`, rateLimited: false }
    const body = await res.json()
    const items = normalizeOpenverseResults(kind, body)
    const pageCount = num((body as { page_count?: unknown }).page_count)
    return { ok: true, items, hasMore: pageCount !== undefined ? (opts.page ?? 1) < pageCount : items.length >= PAGE_SIZE }
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e
    return { ok: false, items: [], hasMore: false, error: 'Could not reach Openverse', rateLimited: false }
  }
}
