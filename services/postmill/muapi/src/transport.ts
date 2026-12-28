/**
 * Wire contracts to SmartVideo's existing MuAPI access paths. These are the REAL clients' wire formats, not stubs:
 *
 *  - direct  : OpenHiggsBolt `src/lib/muapi.js`  -> POST {base}/api/v1/<endpoint>, GET {base}/api/v1/predictions/<id>/result,
 *              header `x-api-key`.
 *  - proxy   : remix `src/lib/muapi.js` (`submitOnly` / `checkStatus` / `proxyJson`) -> POST <muapi-proxy> with
 *              { endpoint, params, generationType, studioType } and header `x-api-key`; the edge function forwards to MuAPI.
 *
 * Tests inject a fake `MuapiTransport` (or a fake `fetch`) ONLY from test code. Nothing in `src/` fakes MuAPI.
 * No remote cancel endpoint exists in either client, so `supportsRemoteCancel` is false for both.
 */
import type { GenerationOperation } from './catalogTypes'

export class MuapiHttpError extends Error {
  readonly status: number
  readonly body: unknown
  constructor(status: number, message: string, body?: unknown) {
    super(message)
    this.name = 'MuapiHttpError'
    this.status = status
    this.body = body
  }
}

export class MuapiNetworkError extends Error {
  readonly kind: 'network' | 'timeout' | 'aborted' | 'protocol'
  constructor(kind: MuapiNetworkError['kind'], message: string) {
    super(message)
    this.name = 'MuapiNetworkError'
    this.kind = kind
  }
}

/** Raised BEFORE anything is sent (no key configured). Definitive: nothing reached MuAPI. */
export class MuapiAuthError extends Error {
  constructor() {
    super('MuAPI API key is not configured. Add your key in Settings.')
    this.name = 'MuapiAuthError'
  }
}

export interface CallOptions {
  signal?: AbortSignal
  /** What the call is for; the proxy transport maps it to the proxy's generationType. */
  purpose?: GenerationOperation | 'social'
}

export interface MuapiTransport {
  readonly name: string
  /** MuAPI has no documented cancel route in either client; transports that cannot cancel must say so. */
  readonly supportsRemoteCancel: boolean
  /** POST a generation or publish body to /api/v1/<endpoint>. Returns the parsed JSON reply. */
  submit(endpoint: string, payload: Record<string, unknown>, opts?: CallOptions): Promise<unknown>
  /** GET /api/v1/predictions/<requestId>/result. */
  getResult(requestId: string, opts?: CallOptions): Promise<unknown>
  /** GET /api/v1/<path> (e.g. `social/ext/accounts?external_user_id=...`). */
  getJson(path: string, opts?: CallOptions): Promise<unknown>
  cancel?(requestId: string, opts?: CallOptions): Promise<void>
}

type FetchLike = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{
  ok: boolean
  status: number
  statusText?: string
  text(): Promise<string>
}>

interface CommonConfig {
  getApiKey: () => string | null | undefined
  fetch?: FetchLike
  timeoutMs?: number
}

const redact = (s: string, key: string): string => (key ? s.split(key).join('[redacted]') : s)
const PROXY_TYPE: Record<string, { generationType: string; studioType: string }> = {
  'text-to-image': { generationType: 'image', studioType: 'image' },
  'image-to-image': { generationType: 'i2i', studioType: 'image' },
  'text-to-video': { generationType: 'video', studioType: 'video' },
  'image-to-video': { generationType: 'i2v', studioType: 'video' },
  social: { generationType: 'social', studioType: 'social' },
}

async function execute(
  cfg: CommonConfig,
  req: { url: string; method: 'GET' | 'POST'; body?: unknown },
  opts: CallOptions | undefined,
): Promise<unknown> {
  const key = (cfg.getApiKey() ?? '').trim()
  if (!key) throw new MuapiAuthError()
  const doFetch: FetchLike = cfg.fetch ?? ((globalThis as unknown as { fetch: FetchLike }).fetch)
  const ctl = new AbortController()
  const onAbort = () => ctl.abort()
  opts?.signal?.addEventListener('abort', onAbort, { once: true })
  if (opts?.signal?.aborted) ctl.abort()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    ctl.abort()
  }, cfg.timeoutMs ?? 30_000)
  let res: Awaited<ReturnType<FetchLike>>
  let text: string
  try {
    res = await doFetch(req.url, {
      method: req.method,
      headers: { 'Content-Type': 'application/json', 'x-api-key': key },
      body: req.body === undefined ? undefined : JSON.stringify(req.body),
      signal: ctl.signal,
    })
    text = await res.text()
  } catch (err) {
    if (timedOut) throw new MuapiNetworkError('timeout', 'The MuAPI request timed out.')
    if (opts?.signal?.aborted || (err as { name?: string })?.name === 'AbortError') throw new MuapiNetworkError('aborted', 'The MuAPI request was cancelled.')
    throw new MuapiNetworkError('network', redact(`MuAPI could not be reached: ${(err as Error)?.message ?? 'network error'}`, key))
  } finally {
    clearTimeout(timer)
    opts?.signal?.removeEventListener('abort', onAbort)
  }
  let parsed: unknown
  try {
    parsed = text ? JSON.parse(text) : {}
  } catch {
    parsed = undefined
  }
  if (!res.ok) {
    throw new MuapiHttpError(res.status, redact(`MuAPI request failed (${res.status})${text ? `: ${text.slice(0, 200)}` : ''}`, key), parsed)
  }
  if (parsed === undefined) throw new MuapiNetworkError('protocol', 'MuAPI replied with something that is not JSON.')
  return parsed
}

/** OpenHiggsBolt style: the app calls MuAPI's REST API directly (same origin in the browser, api.muapi.ai on the server). */
export function createDirectMuapiTransport(cfg: CommonConfig & { baseUrl?: string }): MuapiTransport {
  const base = (cfg.baseUrl ?? 'https://api.muapi.ai').replace(/\/+$/, '')
  return {
    name: 'direct',
    supportsRemoteCancel: false,
    submit: (endpoint, payload, opts) => execute(cfg, { url: `${base}/api/v1/${endpoint.replace(/^\/+/, '')}`, method: 'POST', body: payload }, opts),
    getResult: (id, opts) => execute(cfg, { url: `${base}/api/v1/predictions/${encodeURIComponent(id)}/result`, method: 'GET' }, opts),
    getJson: (path, opts) => execute(cfg, { url: `${base}/api/v1/${path.replace(/^\/+/, '')}`, method: 'GET' }, opts),
  }
}

/** remix style: every call goes through the `muapi-proxy` edge function, which forwards the user's own key to MuAPI. */
export function createProxyMuapiTransport(cfg: CommonConfig & { proxyUrl: string }): MuapiTransport {
  const post = (body: unknown, opts?: CallOptions) => execute(cfg, { url: cfg.proxyUrl, method: 'POST', body }, opts)
  return {
    name: 'proxy',
    supportsRemoteCancel: false,
    submit: (endpoint, payload, opts) => {
      const t = PROXY_TYPE[opts?.purpose ?? 'social'] ?? PROXY_TYPE.social
      return post({ endpoint: endpoint.replace(/^\/+/, ''), params: payload, ...t }, opts)
    },
    getResult: (id, opts) => post({ endpoint: `predictions/${id}/result`, params: {}, generationType: 'poll' }, opts),
    getJson: (path, opts) => post({ endpoint: path.replace(/^\/+/, ''), params: {}, generationType: 'list', studioType: 'social' }, opts),
  }
}

/**
 * Was a failed submit definitely NOT accepted by MuAPI (safe to retry once the cause is fixed), or is the outcome unknown
 * (the job may exist and be billed)? Only an HTTP error reply or a pre-send failure is definitive.
 */
export function classifySubmitFailure(err: unknown): 'rejected' | 'indeterminate' {
  if (err instanceof MuapiAuthError) return 'rejected'
  if (err instanceof MuapiHttpError) return err.status >= 400 && err.status < 500 && err.status !== 408 ? 'rejected' : 'indeterminate'
  return 'indeterminate'
}

// ---- result normalisation (mirrors the existing clients) -----------------------------------------------------------

export type RemoteState = 'completed' | 'failed' | 'pending'

const STATIC_OUTPUT_PATTERNS = ['/muapi/homepage/', '/muapi/demo/', '/muapi/sandbox/', '/webassets/videomodels/', '/webassets/', '/placeholder/', '/sample/', '/static/demo/']

export function remoteState(raw: unknown): { state: RemoteState; error?: string } {
  const body = unwrap(raw)
  const status = String((body as { status?: unknown })?.status ?? (raw as { status?: unknown })?.status ?? '').toLowerCase()
  if (status === 'completed' || status === 'succeeded' || status === 'success') return { state: 'completed' }
  if (status === 'failed' || status === 'error') {
    const e = (body as { error?: unknown })?.error ?? (raw as { error?: unknown })?.error
    return { state: 'failed', error: typeof e === 'string' ? e : (e as { message?: string } | undefined)?.message ?? 'The generation failed.' }
  }
  return { state: 'pending' }
}

function unwrap(raw: unknown): Record<string, unknown> {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return r.data && typeof r.data === 'object' ? (r.data as Record<string, unknown>) : r
}

export function extractRequestId(raw: unknown): string | undefined {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const body = unwrap(raw)
  const id = r.request_id ?? r.id ?? body.request_id ?? body.id
  return typeof id === 'string' && id ? id : typeof id === 'number' ? String(id) : undefined
}

/** All output URLs, in order (same shapes the existing clients read). */
export function extractOutputUrls(raw: unknown): string[] {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const body = unwrap(raw)
  const out: string[] = []
  const push = (v: unknown) => {
    if (typeof v === 'string' && /^https?:\/\//.test(v)) out.push(v)
    else if (v && typeof v === 'object' && typeof (v as { url?: unknown }).url === 'string') out.push((v as { url: string }).url)
  }
  for (const src of [r, body]) {
    for (const k of ['outputs', 'images']) if (Array.isArray(src[k])) (src[k] as unknown[]).forEach(push)
    if (typeof src.outputs === 'string') push(src.outputs)
    for (const k of ['url', 'video_url']) push(src[k])
    for (const k of ['output', 'video', 'image', 'audio']) push(src[k])
  }
  return [...new Set(out)]
}

/** The existing client rejects placeholder/demo results ("Output Integrity"); so do we. */
export function findStaticOutput(urls: string[]): string | undefined {
  return urls.find((u) => STATIC_OUTPUT_PATTERNS.some((p) => u.toLowerCase().includes(p)))
}
