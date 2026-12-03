/**
 * Gets the real bytes of a discovered image as a Blob, for background removal.
 *
 * Deliberately does not `fetch()` a `data:` URL: OpenHiggsBolt's production
 * CSP has no `data:` in connect-src, so that fetch is blocked there. Data URLs
 * are decoded directly instead. Remote website images are tried directly first
 * (works when the host sends CORS headers), then through the same-origin
 * download proxy, whose data-URL answer is decoded the same way.
 */

export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',')
  if (!dataUrl.startsWith('data:') || comma < 0) throw new Error('Not a data URL')
  const meta = dataUrl.slice(5, comma)
  const type = meta.split(';')[0] || 'application/octet-stream'
  const body = dataUrl.slice(comma + 1)
  if (!/;base64/i.test(meta)) return new Blob([decodeURIComponent(body)], { type })
  const binary = atob(body)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type })
}

const SIGNED_IN_PROXY = '/api/personalization/download-image'
const PUBLIC_PROXY = '/api/demo/download-image'
/** How long to remember that the signed-in route refused us, so a visitor who signs in meanwhile is retried. */
export const SIGNED_IN_REFUSAL_MEMORY_MS = 60_000
let signedInProxyRefusedAt: number | null = null
const signedInProxyRefused = () =>
  signedInProxyRefusedAt !== null && Date.now() - signedInProxyRefusedAt < SIGNED_IN_REFUSAL_MEMORY_MS
/** Test hook: forget that the signed-in route refused us. */
export function resetProxyChoiceForTests(): void {
  signedInProxyRefusedAt = null
}

/** Longest a direct (cross-origin) download may take, headers and body included. */
export const DIRECT_DOWNLOAD_TIMEOUT_MS = 15_000
/** Longest the same-origin proxy download may take. */
export const PROXY_DOWNLOAD_TIMEOUT_MS = 20_000

function abortError(): Error {
  return Object.assign(new Error('The image download was cancelled.'), { name: 'AbortError' })
}

/** An abort signal that fires on timeout or when the caller's signal aborts; `release()` clears the timer. */
function boundedSignal(parent: AbortSignal | undefined, ms: number): { signal: AbortSignal; release: () => void } {
  const controller = new AbortController()
  const onParentAbort = () => controller.abort()
  const timer = setTimeout(() => controller.abort(), ms)
  if (parent?.aborted) controller.abort()
  else parent?.addEventListener('abort', onParentAbort)
  return {
    signal: controller.signal,
    release: () => {
      clearTimeout(timer)
      parent?.removeEventListener('abort', onParentAbort)
    },
  }
}

/**
 * `signal` cancels the download (Cancel, a removed asset, a new business); the
 * direct attempt and the proxy attempt are each time-boxed, body included, so a
 * stalled host can never hold the caller (the cutout queue) indefinitely.
 */
export async function loadImageBlob(
  url: string,
  options: { signal?: AbortSignal; directTimeoutMs?: number; proxyTimeoutMs?: number; anonymous?: boolean } = {},
): Promise<Blob> {
  const { signal } = options
  if (signal?.aborted) throw abortError()
  if (url.startsWith('data:')) return dataUrlToBlob(url)

  const direct = boundedSignal(signal, options.directTimeoutMs ?? DIRECT_DOWNLOAD_TIMEOUT_MS)
  try {
    const res = await fetch(url, { signal: direct.signal })
    if (res.ok) return await res.blob() // the body read is covered by the same signal
  } catch {
    // A website image usually refuses a cross-origin fetch (or the page's CSP
    // does), or the host stalled: read it through the same-origin download
    // route instead, unless the caller cancelled.
  } finally {
    direct.release()
  }
  if (signal?.aborted) throw abortError()

  // Which same-origin download route to use. Signed-in users have the personalization route; a visitor
  // without a session gets 401 there and falls back to the public, rate-limited route. Once the signed-in
  // route has refused us (remembered for a minute, so a later sign-in is picked up), later images go straight to the public one.
  const endpoints =
    options.anonymous || signedInProxyRefused()
      ? [PUBLIC_PROXY]
      : [SIGNED_IN_PROXY, PUBLIC_PROXY]
  for (const endpoint of endpoints) {
    if (signal?.aborted) throw abortError()
    const proxy = boundedSignal(signal, options.proxyTimeoutMs ?? PROXY_DOWNLOAD_TIMEOUT_MS)
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ urls: [url] }),
        signal: proxy.signal,
      })
      if (endpoint === SIGNED_IN_PROXY && (res.status === 401 || res.status === 403)) {
        signedInProxyRefusedAt = Date.now()
        continue // try the public route
      }
      const data = await res.json().catch(() => ({}))
      const dataUrl = data?.results?.[0]?.ok ? data.results[0].dataUrl : null
      if (res.ok && typeof dataUrl === 'string') return dataUrlToBlob(dataUrl)
      // Only an auth refusal (handled above) may reach the public route: a 429, a 5xx or a failed
      // image from the signed-in route must not be routed around its own limits.
      if (endpoint === SIGNED_IN_PROXY) break
    } catch {
      if (endpoint === SIGNED_IN_PROXY) break
    } finally {
      proxy.release()
    }
  }
  if (signal?.aborted) throw abortError()
  throw new Error('The image could not be loaded.')
}

/** The public route takes at most this many URLs per call. */
export const PUBLIC_PROXY_MAX_URLS = 5
/** The signed-in route takes at most this many URLs per call. */
export const SIGNED_IN_PROXY_MAX_URLS = 20
/** Longest one batch request may take (the routes answer with what they have after about 20 s). */
export const BATCH_DOWNLOAD_TIMEOUT_MS = 45_000

export type DownloadedImage = { ok?: boolean; url?: string; dataUrl?: string }
export type DownloadBatchResult =
  | { ok: true; results: DownloadedImage[] }
  | { ok: false; status: number; error?: string }

/**
 * Downloads a batch of website images through the same-origin proxy, for the asset import.
 * Same route choice as `loadImageBlob`: signed-in visitors use the personalization route, and when
 * it answers 401/403 (a visitor without a session) the batch goes to the public, rate-limited route
 * in groups of {@link PUBLIC_PROXY_MAX_URLS}, so a signed-out visitor never sees "sign in" for a free step.
 * Any other failure (429, 5xx) is returned as is: it must not be routed around its own limits.
 * Every request is time-boxed ({@link BATCH_DOWNLOAD_TIMEOUT_MS}) and honours the caller's `signal`, so a stalled
 * download service can never leave the import waiting forever.
 */
export async function downloadImageBatch(
  urls: string[],
  options: { anonymous?: boolean; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<DownloadBatchResult> {
  const post = async (endpoint: string, chunk: string[]) => {
    if (options.signal?.aborted) throw abortError()
    const bounded = boundedSignal(options.signal, options.timeoutMs ?? BATCH_DOWNLOAD_TIMEOUT_MS)
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ urls: chunk }),
        signal: bounded.signal,
      })
      // A timeout or cancel can land while the body is still being read; that must surface, not become an empty answer.
      const data = await res.json().catch((error) => {
        if (bounded.signal.aborted || options.signal?.aborted) throw error
        return {}
      })
      return { res, data }
    } catch (error) {
      if (options.signal?.aborted) throw error
      if (bounded.signal.aborted) throw new Error('The image download timed out. Please try again.')
      throw error
    } finally {
      bounded.release()
    }
  }

  const errorOf = (res: Response, data: { error?: unknown }): DownloadBatchResult => ({
    ok: false,
    status: res.status,
    error: typeof data?.error === 'string' ? data.error : undefined,
  })

  if (!options.anonymous && !signedInProxyRefused()) {
    const results: DownloadedImage[] = []
    let refused = false
    for (let start = 0; start < urls.length; start += SIGNED_IN_PROXY_MAX_URLS) {
      const { res, data } = await post(SIGNED_IN_PROXY, urls.slice(start, start + SIGNED_IN_PROXY_MAX_URLS))
      if (res.status === 401 || res.status === 403) {
        signedInProxyRefusedAt = Date.now()
        refused = true
        break
      }
      if (!res.ok) return errorOf(res, data)
      if (Array.isArray(data?.results)) results.push(...data.results)
    }
    if (!refused) return { ok: true, results }
  }

  const results: DownloadedImage[] = []
  for (let start = 0; start < urls.length; start += PUBLIC_PROXY_MAX_URLS) {
    const { res, data } = await post(PUBLIC_PROXY, urls.slice(start, start + PUBLIC_PROXY_MAX_URLS))
    if (!res.ok) return errorOf(res, data)
    if (Array.isArray(data?.results)) results.push(...data.results)
  }
  return { ok: true, results }
}
