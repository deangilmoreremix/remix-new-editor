/**
 * MediaPipe's engine sends a small usage-log request (a protobuf POST, no picture) to Google's logging host while it runs.
 * Nothing in this app needs it, so it is answered here with an empty reply and never leaves the browser. Safe to call many times.
 * Only that one logging host is affected: model, runtime and every other request go through untouched.
 */
const LOG_HOST = 'odml.pa.googleapis.com'
let installed = false

const hostOf = (input: RequestInfo | URL): string => {
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    return new URL(raw, globalThis.location?.href ?? 'http://localhost').hostname
  } catch {
    return ''
  }
}

export function blockMediaPipeTelemetry(): void {
  if (installed || typeof globalThis.fetch !== 'function') return
  installed = true
  const real = globalThis.fetch.bind(globalThis)
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
    hostOf(input) === LOG_HOST ? Promise.resolve(new Response(null, { status: 204 })) : real(input, init)) as typeof fetch
}
