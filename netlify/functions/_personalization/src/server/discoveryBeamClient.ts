/**
 * Client for the Scrapling-powered Beam discovery worker.
 *
 * Calls the on-demand Beam service (`smartvideo-personalization-discovery`)
 * for Deep Discovery and Complete Business Profile. Quick discovery continues
 * to use the existing TypeScript engine unchanged.
 *
 * The Beam URL and shared secret are server-side only — never exposed to the
 * browser. All requests carry `x-internal-service-token` so the worker can
 * reject public invocation.
 */

import { createCorrelationId } from './personalizationLog'

const BEAM_URL = process.env.BEAM_DISCOVERY_URL || ''
const INTERNAL_SECRET = process.env.BEAM_DISCOVERY_SECRET || process.env.INTERNAL_FUNCTION_SECRET || ''

const REQUEST_TIMEOUT_MS = 30_000

export interface BeamDiscoveryRequest {
  website_url: string
  depth: 'quick' | 'deep' | 'complete_profile'
  max_pages?: number
  max_assets?: number
  categories?: string[]
  /** Only these parts of the business profile (empty or missing = all). */
  profile_sections?: string[]
  /** False when only profile facts were asked for. */
  include_assets?: boolean
  cache_reuse?: boolean
  job_id?: string
  include_sections?: string[]
  exclude_sections?: string[]
}

export interface BeamDiscoveryResponse {
  job_id: string
  status: string
  depth: string
  provider_used: string
  pages_crawled: number
  raw_candidates: number
  discovered_assets: Array<{
    id: string
    source_url: string
    preview_url: string
    category: string
    confidence?: number
    quality_score?: number
    relevance_score?: number
    source_page?: string
    alt_text?: string
    context_text?: string
    related_name?: string
    subtype?: string | null
    width?: number | null
    height?: number | null
    aspect_ratio?: number | null
    orientation?: string | null
    transparency_hint?: string | null
    reason?: string | null
    related_kind?: string
    extraction_method: string
    extracted_at: string
  }>
  business_profile?: any
  duration_ms: number
  cache_hit: boolean
  error?: string
  /** Additive; absent on a worker that has not been redeployed. */
  usage?: BeamJobUsage
  blocked_reason?: string | null
}

export interface BeamJobUsage {
  pages_crawled?: number
  bytes_fetched?: number
  duration_ms?: number
  pages_blocked?: number
}

export interface BeamJobStatus {
  job_id: string
  status: string
  progress?: number
  pages_discovered: number
  pages_completed: number
  /** True once the job holds results for the pages read so far, before it has finished. */
  partial_results?: boolean
  /** True when the job's progress is saved so an interrupted run can continue. */
  checkpoint_available?: boolean
  /** True when this request is reading another request's crawl of the same site. */
  shared_crawl?: boolean
  /** What this crawl has used so far: documents read, bytes, seconds and mode. Counts only; absent on a worker that predates it. */
  usage?: { pages_fetched: number; bytes_fetched: number; elapsed_seconds: number; mode: string } | null
  result?: BeamDiscoveryResponse
  error?: string
}

/**
 * True when a status call failed in transit. The worker's status JSON always carries an `error` key
 * (null for healthy jobs, a message for failed ones), so the key's presence says nothing: only a
 * response with no `job_id` is a transport failure.
 */
export function isBeamTransportError(b: BeamJobStatus | { error: string }): b is { error: string } {
  return !('job_id' in b)
}

/** True when the Beam worker is configured and reachable for configuration. */
export function isBeamConfigured(): boolean {
  return Boolean(BEAM_URL && INTERNAL_SECRET)
}

async function beamFetch(path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  const url = `${BEAM_URL.replace(/\/+$/, '')}${path}`
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    'x-internal-service-token': INTERNAL_SECRET,
  }
  return fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  } as RequestInit)
}

/** Start a discovery job on the Beam worker. Returns the job id. */
export async function startBeamDiscovery(
  req: BeamDiscoveryRequest,
  correlationId: string,
): Promise<{ jobId: string; error?: string }> {
  if (!isBeamConfigured()) {
    return { jobId: '', error: 'BEAM_NOT_CONFIGURED' }
  }

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    const response = await beamFetch('/discover', req, controller.signal)
    clearTimeout(timer)

    if (!response.ok) {
      return { jobId: '', error: `BEAM_${response.status}` }
    }

    const data = (await response.json()) as { job_id?: string; status?: string; error?: string }
    return { jobId: data.job_id || '', error: data.error }
  } catch (err) {
    return {
      jobId: '',
      error: `BEAM_UNREACHABLE: ${err instanceof Error ? err.message : 'unknown'}`,
    }
  }
}

/** Poll job status from the Beam worker. */
export async function getBeamJobStatus(
  jobId: string,
  correlationId: string,
): Promise<BeamJobStatus | { error: string }> {
  if (!isBeamConfigured()) {
    return { error: 'BEAM_NOT_CONFIGURED' }
  }

  try {
    const url = `${BEAM_URL.replace(/\/+$/, '')}/discover/status?job_id=${encodeURIComponent(jobId)}`
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'x-internal-service-token': INTERNAL_SECRET,
      },
      signal: controller.signal,
    } as RequestInit)
    clearTimeout(timer)

    if (!response.ok) {
      return { error: `BEAM_${response.status}` }
    }
    return (await response.json()) as BeamJobStatus
  } catch (err) {
    return {
      error: `BEAM_UNREACHABLE: ${err instanceof Error ? err.message : 'unknown'}`,
    }
  }
}

/** Cancel a Beam discovery job. */
export async function cancelBeamJob(jobId: string): Promise<boolean> {
  if (!isBeamConfigured()) return false
  try {
    const url = `${BEAM_URL.replace(/\/+$/, '')}/discover/cancel`
    // Bounded like the start and status calls: a worker that stopped answering must not hold the caller (the campaign drainer waits on this).
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    try {
      await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-service-token': INTERNAL_SECRET,
        },
        body: JSON.stringify({ job_id: jobId }),
        signal: controller.signal,
      } as RequestInit)
    } finally {
      clearTimeout(timer)
    }
    return true
  } catch {
    return false
  }
}
