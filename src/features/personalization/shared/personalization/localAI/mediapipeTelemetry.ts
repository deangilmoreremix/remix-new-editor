/**
 * MediaPipe's engine sends a small usage-log request (a protobuf POST, no picture) to Google's logging host while it runs.
 * Nothing in this app needs it, so it is answered here with an empty reply and never leaves the browser. Safe to call many times.
 * Only that one logging host is affected: model, runtime and every other request go through untouched.
 */
const LOG_HOST = 'odml.pa.googleapis.com'

const hostOf = (input: RequestInfo | URL): string => {
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    return new URL(raw, globalThis.location?.href ?? 'http://localhost').hostname
  } catch {
    return ''
  }
}

const MARK = '__smartvideoTelemetryBlock'

/** Re-checks on every call, so a `fetch` replaced later by the host app is wrapped again. A frozen `fetch` is left alone rather than breaking MediaPipe. */
export function blockMediaPipeTelemetry(): void {
  const current = globalThis.fetch as (typeof fetch & { [MARK]?: boolean }) | undefined
  if (typeof current !== 'function' || current[MARK]) return
  const real = current.bind(globalThis)
  const wrapped = ((input: RequestInfo | URL, init?: RequestInit) =>
    hostOf(input) === LOG_HOST ? Promise.resolve(new Response(null, { status: 204 })) : real(input, init)) as typeof fetch & { [MARK]?: boolean }
  wrapped[MARK] = true
  try { globalThis.fetch = wrapped } catch { /* fetch cannot be replaced here: the request is simply not blocked */ }
}
