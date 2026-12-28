/**
 * Audit a prospect's site: POST /api/bizintel/site-audit  { url, maxPages?, screenshots? }
 *   -> { ok: true, report, shots?, shotsNote? } | { ok: false, code, error }
 *
 * Reads up to `maxPages` (default 8, max 12) public pages of one site: robots.txt honoured, every request behind the SSRF
 * guard (private, link-local and metadata addresses refused, redirects re-validated, size and time capped), an identifiable
 * User-Agent, a per-user rate limit. A synchronous function has ~26 s, so the crawl keeps a budget and returns what it read
 * with `report.truncated`. A login wall answers 422 CONTENT_RESTRICTED. `screenshots: true` adds desktop (1440) and mobile
 * (390) captures with measured rectangles for client-side annotation. The same route exists in the Next app (go.smartvid.app).
 */
import { runSiteAudit } from '../../src/lib/bizintel/audit/runAudit.js'
import { createGuardedFetcher, type Fetcher } from './_shared/bizintelAudit/guardedFetcher'
import type { AuditShots } from './_shared/bizintelAudit/auditCapture'
import { verifyClerkToken } from './_shared/clerkAuth.js'

type Config = {
  path: string | string[]
  rateLimit?: { windowLimit: number; windowSize: number; aggregateBy: Array<'ip' | 'domain'>; action?: 'rate_limit' | 'block' }
}

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

const WINDOW_MS = 10 * 60_000
const hits = new Map<string, number[]>()

/** Per warm instance only (best effort); config.rateLimit is the shared limit. */
export function rateLimited(key: string, max: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS)
  if (recent.length >= max) { hits.set(key, recent); return true }
  recent.push(now)
  hits.set(key, recent)
  if (hits.size > 500) for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k)
  return false
}

export interface Deps {
  fetcher: Fetcher
  verify: (token: string) => Promise<{ userId?: string } | null>
  capture?: (url: string) => Promise<AuditShots>
  /** Test hook for the clock. */
  now?: () => number
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method !== 'POST') return json(405, { ok: false, error: 'Method not allowed' })
  const bearer = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  let userId = ''
  if (bearer) { try { userId = (await deps.verify(bearer))?.userId || '' } catch { userId = '' } }
  if (!userId) return json(401, { ok: false, code: 'UNAUTHENTICATED', error: 'Sign in to run a site audit.' })

  let body: { url?: unknown; maxPages?: unknown; screenshots?: unknown } = {}
  try { body = await req.json() } catch { return json(400, { ok: false, code: 'INVALID_URL', error: 'Invalid JSON body' }) }
  const url = typeof body.url === 'string' ? body.url.trim() : ''
  if (!url || url.length > 2048) return json(400, { ok: false, code: 'INVALID_URL', error: 'Enter a website address such as https://example.com.' })
  const withShots = body.screenshots === true
  if (rateLimited(`audit:${userId}`, withShots ? 6 : 12, deps.now?.())) return json(429, { ok: false, code: 'RATE_LIMITED', error: 'Too many audits just now. Wait a few minutes and try again.' })

  const target = /^https?:\/\//i.test(url) ? url : `https://${url}`
  const maxPages = Number.isFinite(Number(body.maxPages)) ? Number(body.maxPages) : undefined
  let shots: AuditShots | undefined
  let shotsNote = ''
  try {
    if (withShots) {
      if (!deps.capture) shotsNote = 'Screenshots are not available on this server; the HTML audit ran without them.'
      else {
        try { shots = await deps.capture(target) }
        catch (e) {
          if (e instanceof Error && e.name === 'BrowserSsrfError') return json(400, { ok: false, code: 'ADDRESS_NOT_ALLOWED', error: e.message })
          shotsNote = 'Screenshots could not be captured for this site; the HTML audit ran without them.'
        }
      }
    }
    // Netlify's synchronous limit is ~26 s: stay inside it (screenshots take ~10 s of it).
    const result = await runSiteAudit({ url: target, fetcher: deps.fetcher, maxPages, budgetMs: withShots ? 12_000 : 21_000, shots: shots ? { desktop: shots.desktop, mobile: shots.mobile, note: shots.note } : undefined, now: deps.now })
    if (!result.ok) return json(result.code === 'CONTENT_RESTRICTED' ? 422 : result.code === 'UNREACHABLE' ? 502 : 400, { ok: false, code: result.code, error: result.error })
    return json(200, { ok: true, report: result.report, shots: shots ? { desktop: shots.desktop, mobile: shots.mobile } : undefined, shotsNote: shotsNote || shots?.note || '' })
  } catch (e) {
    console.warn('[bizintel-site-audit] failed:', e instanceof Error ? e.message.split('\n')[0] : String(e))
    return json(502, { ok: false, code: 'AUDIT_FAILED', error: 'The audit could not be run.' })
  }
}

export default async function handler(req: Request): Promise<Response> {
  const capture = async (url: string) => {
    // Loaded on demand: the browser code is only needed when screenshots are asked for.
    const [{ captureAuditShots }, { isBrowserDiscoveryAvailable }] = await Promise.all([import('./_shared/bizintelAudit/auditCapture'), import('./_personalization/src/server/browserDiscovery')])
    if (!isBrowserDiscoveryAvailable()) throw new Error('browser unavailable')
    return captureAuditShots(url, { deadlineMs: 11_000 })
  }
  return handle(req, { fetcher: createGuardedFetcher(), verify: verifyClerkToken, capture })
}

export const config: Config = {
  path: '/api/bizintel/site-audit',
  rateLimit: { windowLimit: 12, windowSize: 60, aggregateBy: ['ip', 'domain'] },
}
