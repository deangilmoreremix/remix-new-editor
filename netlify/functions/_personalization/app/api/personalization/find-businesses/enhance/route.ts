import { NextRequest, NextResponse } from '../../../../../shims/next-server'
import { getNicheMapping } from '../../../../../src/server/businessDiscovery/index'
import type { BusinessDiscoveryRecord } from '../../../../../src/server/businessDiscovery/index'
import {
  fetchMapsListings,
  mapsRowsToRecords,
  mapsSourceAvailable,
  mapsSourceEnabled,
  recordMapsOutcome,
} from '../../../../../src/server/businessDiscovery/googleMapsProvider'
import { clientIpFromHeaders } from '../../../../../src/server/clientIp'
import { createCorrelationId } from '../../../../../src/server/personalizationLog'
import { rateLimit, resolveRateLimitKey } from '../../../../../lib/rateLimit'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MAX_LOCATION_LENGTH = 200
const MAX_LIMIT = 15
const DEFAULT_LIMIT = 6
const CACHE_TTL_MS = 60 * 60 * 1000
const cache = new Map<string, { at: number; records: BusinessDiscoveryRecord[] }>()

export function __clearEnhanceCacheForTests(): void { cache.clear() }

function internalSecret(): string {
  return process.env.INTERNAL_FUNCTION_SECRET || process.env.PERSONALIZATION_DISCOVERY_SECRET || ''
}

function workerUrl(req: NextRequest): string | null {
  // On a Netlify host (a Deploy Preview or branch deploy) call THIS deploy's own worker: NEXT_PUBLIC_SITE_URL is the
  // production URL there, where the worker may not exist. Elsewhere use the configured site URL.
  const origin = req.nextUrl?.origin || ''
  const onNetlifyHost = /^https:\/\/[a-z0-9-]+\.netlify\.app$/i.test(origin)
  const configured = (process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/+$/, '')
  const base = onNetlifyHost ? origin : configured || origin
  return base ? `${base}/.netlify/functions/personalization-maps-businesses` : null
}

/**
 * Optional Google Maps enrichment for the business finder. Off unless ENABLE_MAPS_BUSINESS_SOURCE=true.
 * Never fails the finder: every non-success path answers 200 with an empty list so the OSM results stay as they are.
 */
export async function POST(req: NextRequest) {
  const correlationId = createCorrelationId(req)
  const started = Date.now()
  const empty = (extra: Record<string, unknown> = {}) =>
    NextResponse.json({ ok: true, enabled: mapsSourceEnabled(), businesses: [], count: 0, correlationId, ...extra }, { headers: { 'x-correlation-id': correlationId } })

  if (!mapsSourceEnabled()) return empty({ enabled: false })

  const key = `maps:${resolveRateLimitKey(undefined, clientIpFromHeaders(req.headers))}`
  const limited = rateLimit(key, { windowMs: 60_000, max: key === 'maps:anon' ? 30 : 3 })
  if (!limited.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Please wait before retrying.', code: 'RATE_LIMITED', correlationId },
      { status: 429, headers: { 'Retry-After': String(Math.ceil(limited.retryAfterMs / 1000)), 'x-correlation-id': correlationId } },
    )
  }

  const body = await req.json().catch(() => ({}))
  const niche = typeof body?.niche === 'string' ? body.niche.trim() : ''
  const location = typeof body?.location === 'string' ? body.location.trim() : ''
  const mapping = niche ? getNicheMapping(niche) : null
  if (!mapping || !location || location.length > MAX_LOCATION_LENGTH) {
    return NextResponse.json({ error: 'A supported niche and a location (max 200 characters) are required', code: 'VALIDATION_ERROR', correlationId }, { status: 400, headers: { 'x-correlation-id': correlationId } })
  }
  const rawLimit = typeof body?.limit === 'number' && Number.isFinite(body.limit) ? body.limit : DEFAULT_LIMIT
  const limit = Math.max(1, Math.min(Math.floor(rawLimit), MAX_LIMIT))

  const cacheKey = `${niche}|${location.toLowerCase()}|${limit}`
  const hit = cache.get(cacheKey)
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    return empty({ businesses: hit.records, count: hit.records.length, cached: true, providerUsed: 'GOOGLE_MAPS', durationMs: 0 })
  }

  if (!mapsSourceAvailable()) return empty({ unavailable: 'cooling-down' })

  const result = await fetchMapsListings(
    { keyword: mapping.label.split('/')[0].trim(), location, limit },
    {
      netlifyUrl: workerUrl(req),
      secret: internalSecret(),
      workerUrl: process.env.MAPS_WORKER_URL || undefined,
      workerSecret: process.env.MAPS_WORKER_SECRET || undefined,
    },
  )
  const records = mapsRowsToRecords(result.rows, mapping.label)
  recordMapsOutcome(records.length > 0 || (result.ok && !result.blocked))
  if (records.length) cache.set(cacheKey, { at: Date.now(), records })
  return empty({
    businesses: records,
    count: records.length,
    blocked: !!result.blocked,
    ...(records.length === 0 && result.error ? { reason: String(result.error).slice(0, 120) } : {}),
    providerUsed: 'GOOGLE_MAPS',
    durationMs: Date.now() - started,
  })
}
