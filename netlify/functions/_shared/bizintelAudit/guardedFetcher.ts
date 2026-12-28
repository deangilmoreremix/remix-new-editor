/**
 * The audit's only door to the network: every URL (the first page, each redirect hop, robots.txt, sitemaps, each link
 * checked) goes through the shared SSRF guard (src/lib/networkSafety), is connected to the address that was validated
 * (DNS-rebinding safe), and is capped in time and size. Identifiable User-Agent. Never throws: failures come back as
 * { ok:false, error } so the crawl can carry on and return a partial report.
 */
import { checkDestination, createPinnedFetch, isRedirectStatus, MAX_REDIRECT_HOPS } from '../../_personalization/src/lib/networkSafety'

export const AUDIT_USER_AGENT = 'SmartVideoSiteAuditBot/1.0 (+https://smartvid.app; site audit requested by the site owner or a sales user)'
export const REQUEST_TIMEOUT_MS = 6_000

export interface FetchResult {
  ok: boolean
  status: number
  url: string
  contentType?: string
  text?: string
  error?: string
  restricted?: boolean
}
export type Fetcher = (url: string, opts?: { method?: 'GET' | 'HEAD'; maxBytes?: number }) => Promise<FetchResult>

export interface GuardDeps {
  checkDestination: typeof checkDestination
  createPinnedFetch: typeof createPinnedFetch
}

export function createGuardedFetcher(deps: Partial<GuardDeps> = {}, userAgent = AUDIT_USER_AGENT, timeoutMs = REQUEST_TIMEOUT_MS): Fetcher {
  const check = deps.checkDestination ?? checkDestination
  const pin = deps.createPinnedFetch ?? createPinnedFetch
  return async function guardedFetch(rawUrl: string, opts: { method?: 'GET' | 'HEAD'; maxBytes?: number } = {}): Promise<FetchResult> {
    const method = opts.method ?? 'GET'
    const maxBytes = opts.maxBytes ?? 1_500_000
    let current = rawUrl
    try {
      for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
        const dest = await check(current, undefined)
        if (!dest.ok) return { ok: false, status: 0, url: current, error: 'blocked' }
        const pinned = pin(dest) as unknown as (u: string, init?: Record<string, unknown>) => Promise<Response>
        const res: Response = await pinned(String(dest.url), {
          method,
          headers: { 'user-agent': userAgent, accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5', 'accept-language': 'en' },
          signal: AbortSignal.timeout(timeoutMs),
        })
        if (isRedirectStatus(res.status)) {
          const loc = res.headers.get('location')
          if (!loc) return { ok: false, status: res.status, url: current, error: 'redirect_without_location' }
          current = new URL(loc, String(dest.url)).toString()
          continue
        }
        const contentType = res.headers.get('content-type') || ''
        const wantsBody = method === 'GET' && /text|html|xml|json/i.test(contentType || 'text/html')
        let text: string | undefined
        if (wantsBody) {
          const buf = Buffer.from(await res.arrayBuffer())
          text = buf.subarray(0, maxBytes).toString('utf8')
        }
        return { ok: res.status >= 200 && res.status < 400, status: res.status, url: String(dest.url), contentType, text, restricted: res.status === 401 || res.status === 403 }
      }
      return { ok: false, status: 0, url: current, error: 'too_many_redirects' }
    } catch (e) {
      const name = e instanceof Error ? e.name : ''
      return { ok: false, status: 0, url: current, error: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'network_error' }
    }
  }
}
