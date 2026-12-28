/**
 * Services that charge for each call. Used to check that a session which was meant to run free (local voices, local timing, local
 * translation, in-browser render) did not contact one. Only the address is ever kept; never a request body or the text of a script.
 * A service is recognised by the server it is called on, or by the app's own route that forwards to it. The name of a file the app
 * itself serves (a source module called muapi.js, say) is not a call.
 */
export const PAID_SERVICES: ReadonlyArray<{ name: string; host?: RegExp; path?: RegExp }> = [
  { name: 'OpenAI', host: /(^|\.)openai\.com$/i, path: /openai-enhance/i },
  { name: 'MiniMax', host: /minimax/i, path: /\/minimax/i },
  { name: 'ElevenLabs', host: /elevenlabs/i },
  { name: 'MuAPI', host: /(^|\.)api\.muapi\.ai$/i, path: /muapi-proxy/i },
  { name: 'The app\'s paid generation routes', path: /\/api\/agent-audio|\/api\/api\/v1\/|\/api\/v1\/upload_file|personalization\/(image-edit|image-smart-edit|image-analyze|recast)/i },
]

export interface PaidCall { service: string; count: number; /** Example address, without its query string. */ example: string }
export interface PaidReport { calls: PaidCall[]; inspected: number; /** False when the browser had already dropped older entries, so the list may be incomplete. */ complete: boolean }

function parts(raw: string, ownHost: string | undefined): { host: string; path: string; own: boolean } | null {
  try {
    const u = new URL(raw, 'http://app.invalid')
    const own = u.hostname === 'app.invalid' || (!!ownHost && u.host === ownHost)
    return { host: u.hostname, path: u.pathname, own }
  } catch { return null }
}

/**
 * Groups the paid-service requests among `urls`. Query strings and fragments are dropped before anything is kept. `ownHost` is the
 * host the app is served from (location.host): on it, only the app's forwarding routes count, never a file name.
 */
export function findPaidCalls(urls: readonly string[], ownHost?: string): PaidCall[] {
  const by = new Map<string, PaidCall>()
  for (const raw of urls) {
    const p = parts(raw, ownHost)
    if (!p) continue
    const isFile = /\.(m?[jt]sx?|json|css|svg|png|jpe?g|webp|gif|ico|woff2?|ttf|mp4|webm|wasm)$/i.test(p.path)
    const hit = isFile ? undefined : PAID_SERVICES.find((s) => (!p.own && s.host?.test(p.host)) || s.path?.test(p.path))
    if (!hit) continue
    const url = raw.split(/[?#]/)[0]
    const prev = by.get(hit.name)
    if (prev) prev.count++
    else by.set(hit.name, { service: hit.name, count: 1, example: url.length > 90 ? `${url.slice(0, 87)}...` : url })
  }
  return [...by.values()]
}
