/**
 * Public intel for a competitor or brand: POST /api/bizintel/public-intel
 *   { competitorUrl?, ownUrl?, competitorBlueskyHandle?, ownBlueskyHandle?, gdeltQuery?, ownText? }
 *   -> { ok: true, reports, ... } | { ok: false, error }
 *
 * Reads Open Graph tags and RSS/Atom/JSON feeds from the page (robots.txt honoured), public Bluesky data from the
 * unauthenticated AppView, and the GDELT DOC 2.0 news index. Every request goes through the SSRF guard (private, link-local
 * and metadata addresses refused, redirects re-validated, connections pinned), is capped in time and size, carries an
 * identifiable User-Agent, is cached for 10 to 15 minutes and is rate-limited per host and per client. Private analytics
 * (Instagram, TikTok, Meta insights) are not available and the output says so. The same route exists in the Next app.
 */
import { createGuardedTextFetcher, createRobotsLookup, type NetSafety } from '../../src/lib/bizintel/content/guardedText'
import { createMemoryCache, HostLimiter, type PublicIntelDeps } from '../../src/lib/bizintel/content/publicIntelCore'
import { handlePublicIntel } from '../../src/lib/bizintel/content/publicIntelHandler'
import { verifyClerkToken } from './_shared/clerkAuth.js'
import * as net from './_personalization/src/lib/networkSafety'
import { robotsFromResponse } from './_personalization/src/server/businessEnrichment/robots'

type Config = {
  path: string | string[]
  rateLimit?: { windowLimit: number; windowSize: number; aggregateBy: Array<'ip' | 'domain'>; action?: 'rate_limit' | 'block' }
}

export const USER_AGENT = 'SmartVideoPublicIntelBot/1.0 (+https://smartvid.app; reads public pages for a user-requested report)'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

// Warm-instance state: cache, per-host limiter and GDELT spacing survive between calls on the same instance.
const fetchText = createGuardedTextFetcher(net as unknown as NetSafety, USER_AGENT)
const shared = {
  cache: createMemoryCache(),
  hostLimiter: new HostLimiter(Date.now),
  gdeltClock: { lastCallAt: 0 },
  robots: createRobotsLookup(fetchText, robotsFromResponse, 'SmartVideoPublicIntelBot'),
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json(405, { ok: false, error: 'Method not allowed' })
  const bearer = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  let userId = ''
  if (bearer) { try { userId = (await verifyClerkToken(bearer))?.userId || '' } catch { userId = '' } }
  if (!userId) return json(401, { ok: false, code: 'UNAUTHENTICATED', error: 'Sign in to run a competitor and social report.' })
  let body: unknown
  try { body = await req.json() } catch { return json(400, { ok: false, error: 'Invalid JSON body' }) }
  const client = `user:${userId}`
  const deps: PublicIntelDeps = { fetchText, robots: shared.robots, now: Date.now, sleep: (ms) => new Promise((r) => setTimeout(r, ms)), cache: shared.cache, hostLimiter: shared.hostLimiter, gdeltClock: shared.gdeltClock }
  try {
    const out = await handlePublicIntel(body, client, deps)
    return json(out.status, out.body)
  } catch (e) {
    console.warn('[bizintel-public-intel] failed:', e instanceof Error ? e.message.split('\n')[0] : String(e))
    return json(502, { ok: false, error: 'The public sources could not be read.' })
  }
}

// A synchronous function has about 26 s, and a run makes several outbound reads: limit callers at the platform too.
export const config: Config = {
  path: '/api/bizintel/public-intel',
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
}
