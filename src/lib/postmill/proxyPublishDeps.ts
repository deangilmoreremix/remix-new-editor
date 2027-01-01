/**
 * The submit / poll / thumbnail functions the existing publish orchestrator (`publishOne`) takes as `deps`, built on this app's
 * WORKING MuAPI route: the `muapi-proxy` edge function through `muapi.proxyJson` (the same calls socialPublishing.js makes).
 * The personalization client (`@ohb/lib/muapi`) calls relative `/api/v1/...` URLs that only the dev server proxies, so it is not used here.
 *
 * Failures keep what the orchestrator and MuAPI's engine need to tell "definitely not posted" from "may be live":
 *   - an HTTP error from the proxy carries `.status` (parsed from the proxy client's message), so a 4xx is a definite rejection and a 5xx is not;
 *   - a platform rejection while polling carries `.isRejected = true` (nothing went live, the post may be submitted again).
 */
type ProxyJson = (endpoint: string, opts: { method?: string; params?: Record<string, unknown>; generationType?: string }, signal?: AbortSignal) => Promise<any>

export const PUBLISH_PLATFORMS = ['youtube', 'instagram', 'tiktok', 'facebook', 'linkedin', 'pinterest', 'threads', 'x'] as const

/** The proxy client throws `Social API failed: 400 Bad Request - ...`; surface the status as `.status`. */
export function withHttpStatus(err: unknown): Error {
  const e = (err instanceof Error ? err : new Error(String(err))) as Error & { status?: number }
  const m = /Social API failed: (\d{3})/.exec(e.message)
  if (m && e.status === undefined) e.status = Number(m[1])
  return e
}

export interface ProxyDepsOptions {
  proxyJson: ProxyJson
  sleep?: (ms: number) => Promise<void>
  maxAttempts?: number
  intervalMs?: number
}

export function createProxyPublishDeps({ proxyJson, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), maxAttempts = 120, intervalMs = 2000 }: ProxyDepsOptions) {
  const submit = (endpoint: string) => async (_apiKey: string, payload: Record<string, any>) => {
    try {
      return await proxyJson(endpoint, { method: 'POST', params: payload, generationType: 'social' })
    } catch (err) {
      throw withHttpStatus(err)
    }
  }
  const publish = Object.fromEntries(PUBLISH_PLATFORMS.map((p) => [p, submit(`${p}-publish`)])) as Record<(typeof PUBLISH_PLATFORMS)[number], ReturnType<typeof submit>>

  const rejection = (data: any) => {
    const detail = typeof data.error === 'string' ? data.error : data.error?.message
    return Object.assign(new Error(detail || 'The platform rejected the post.'), { isRejected: true })
  }

  async function poll(_apiKey: string, requestId: string) {
    let lastError: unknown = null
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      await sleep(attempt === 1 ? Math.min(800, intervalMs) : intervalMs)
      let data: any
      try {
        data = (await proxyJson(`predictions/${requestId}/result`, { method: 'GET', generationType: 'poll' })) || {}
        lastError = null
      } catch (err) {
        const e = withHttpStatus(err) as Error & { status?: number }
        // `proxyJson` throws on any answer that carries an `error` field and attaches the parsed answer as `.data`. A prediction that ended
        // with status `failed` or `error` is final (MUAPI_INTEGRATION_GUIDE: "failed" with an `error` text): stop now and report that text.
        const failed = (e as { data?: any }).data
        if (failed && typeof failed === 'object' && ['failed', 'error'].includes(String(failed.status || '').toLowerCase())) throw rejection(failed)
        if (e.status && e.status !== 429 && e.status < 500) throw e
        lastError = e
        continue
      }
      const status = String(data.status || '').toLowerCase()
      if (status === 'completed' || status === 'succeeded' || status === 'success') return data
      if (status === 'failed' || status === 'error') throw rejection(data)
    }
    if (lastError) throw lastError
    throw new Error('Publishing is taking longer than expected. Check the platform before trying again.')
  }

  return {
    publish,
    poll,
    setYouTubeThumbnail: submit('youtube-set-thumbnail'),
  }
}
