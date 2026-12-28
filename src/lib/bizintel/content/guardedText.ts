/**
 * The public-intel endpoint's only door to the network. The SSRF guard (networkSafety) and the robots parser live in a
 * different place in each app, so they are passed in; this file is the same in both repos.
 *
 * Every URL, and every redirect hop, is checked by the guard and then fetched on the address it validated (so a name
 * cannot be re-pointed at a private address between the check and the connection). Time and size are capped, the
 * User-Agent names the bot, and a failure comes back as a result, never an exception.
 */
import type { FetchedText, RobotsLike } from './publicIntelCore'

export interface NetSafety {
  checkDestination(url: string, options?: unknown): Promise<{ ok: boolean; url?: string; reason?: string } & Record<string, unknown>>
  createPinnedFetch(destination: any): (url: string, init: RequestInit) => Promise<Response>
  isRedirectStatus(status: number): boolean
  MAX_REDIRECT_HOPS: number
}

export const INTEL_TIMEOUT_MS = 7_000

export function createGuardedTextFetcher(net: NetSafety, userAgent: string, timeoutMs = INTEL_TIMEOUT_MS) {
  return async function fetchText(rawUrl: string, opts: { maxBytes: number; accept: string }): Promise<FetchedText> {
    let current = rawUrl
    try {
      for (let hop = 0; hop <= net.MAX_REDIRECT_HOPS; hop += 1) {
        const dest = await net.checkDestination(current)
        if (!dest.ok || !dest.url) return { status: null, contentType: '', body: '', finalUrl: current }
        const res = await net.createPinnedFetch(dest)(dest.url, { method: 'GET', headers: { 'user-agent': userAgent, accept: opts.accept, 'accept-language': 'en' }, signal: AbortSignal.timeout(timeoutMs) })
        if (net.isRedirectStatus(res.status)) {
          const loc = res.headers.get('location')
          if (!loc) return { status: res.status, contentType: '', body: '', finalUrl: current }
          current = new URL(loc, dest.url).toString()
          continue
        }
        const contentType = res.headers.get('content-type') || ''
        const declared = Number(res.headers.get('content-length') || 0)
        if (declared > opts.maxBytes * 4) return { status: res.status, contentType, body: '', finalUrl: dest.url }
        const reader = res.body?.getReader()
        const chunks: Uint8Array[] = []
        let got = 0
        if (reader) {
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            chunks.push(value)
            got += value.byteLength
            if (got >= opts.maxBytes) { await reader.cancel().catch(() => {}); break }
          }
        }
        const all = new Uint8Array(Math.min(got, opts.maxBytes))
        let at = 0
        for (const c of chunks) { const part = c.subarray(0, all.length - at); all.set(part, at); at += part.length; if (at >= all.length) break }
        const body = new TextDecoder('utf-8').decode(all)
        return { status: res.status, contentType, body, finalUrl: dest.url }
      }
      return { status: null, contentType: '', body: '', finalUrl: current }
    } catch {
      return { status: null, contentType: '', body: '', finalUrl: current }
    }
  }
}

/** robots.txt for an origin, fetched through the same guard and kept for a few minutes. */
export function createRobotsLookup(
  fetchText: (url: string, opts: { maxBytes: number; accept: string }) => Promise<FetchedText>,
  robotsFromResponse: (status: number | null, body: string, userAgent?: string) => RobotsLike,
  userAgentToken: string,
  now: () => number = Date.now,
) {
  const memo = new Map<string, { at: number; rules: RobotsLike }>()
  return async function robots(origin: string): Promise<RobotsLike> {
    const hit = memo.get(origin)
    if (hit && now() - hit.at < 5 * 60_000) return hit.rules
    const r = await fetchText(`${origin}/robots.txt`, { maxBytes: 100_000, accept: 'text/plain,*/*;q=0.1' })
    const rules = robotsFromResponse(r.status, r.body, userAgentToken)
    if (memo.size > 200) memo.clear()
    memo.set(origin, { at: now(), rules })
    return rules
  }
}
