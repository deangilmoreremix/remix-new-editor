/**
 * Domain health: POST /api/bizintel/domain-check  { domain }  ->  { ok, report } | { ok: false, error }
 *
 * Email-sending READINESS for a domain: SPF, DMARC, common DKIM selectors, MX, website certificate
 * (port 443 only) and public registration data. It reads published records only, sends no mail and
 * promises nothing about inbox placement. The same route exists in the Next app (go.smartvid.app).
 *
 * Abuse limits: a public DNS hostname only (no IPs, localhost or internal names), every resolved
 * address must be public before a TLS connection is opened, timeouts on every probe, and a rate limit
 * per signed-in user (Clerk bearer token) or, without one, per client IP, as the neighbouring
 * brand-kit and brand-scrape routes do. The platform limit below runs before the function.
 */
import { runDomainCheck, DomainCheckError, type DomainIo } from '../../src/lib/emailMarketing/domainCheck'
import { createNodeIo } from '../../src/lib/emailMarketing/domainCheckNode'
import { verifyClerkToken } from './_shared/clerkAuth.js'

type Config = {
  path: string | string[]
  rateLimit?: { windowLimit: number; windowSize: number; aggregateBy: Array<'ip' | 'domain'>; action?: 'rate_limit' | 'block' }
}

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

const WINDOW_MS = 60_000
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

export async function handle(req: Request, io: DomainIo, verify: (token: string) => Promise<{ userId?: string } | null | undefined> = verifyClerkToken): Promise<Response> {
  if (req.method !== 'POST') return json(405, { ok: false, error: 'Method not allowed' })
  let domain = ''
  try {
    const body = await req.json()
    domain = typeof body?.domain === 'string' ? body.domain : ''
  } catch {
    return json(400, { ok: false, error: 'Invalid JSON body' })
  }
  const bearer = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  let userId = ''
  if (bearer) { try { userId = (await verify(bearer))?.userId || '' } catch { userId = '' } }
  if (!userId) return json(401, { ok: false, code: 'UNAUTHENTICATED', error: 'Sign in to check a domain.' })
  if (rateLimited(`u:${userId}`, 10)) return json(429, { ok: false, error: 'Too many checks, try again in a minute' })
  try {
    return json(200, { ok: true, report: await runDomainCheck(domain, io) })
  } catch (e) {
    if (e instanceof DomainCheckError) return json(e.code === 'invalid-domain' ? 400 : 422, { ok: false, error: e.message })
    console.warn('[bizintel-domain-check] failed:', e instanceof Error ? e.message.split('\n')[0] : String(e))
    return json(502, { ok: false, error: 'Could not run the check' })
  }
}

export default (req: Request) => handle(req, createNodeIo())

export const config: Config = {
  path: '/api/bizintel/domain-check',
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
}
