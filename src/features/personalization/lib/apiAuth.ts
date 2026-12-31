/**
 * Attach the caller's identity to the ported personalization API calls.
 *
 * OpenHiggsBolt ran on Next.js, where Clerk's session cookie reached its API
 * routes automatically, so its client code calls `fetch('/api/personalization/…')`
 * with no auth header. remix serves those routes from a Netlify Function
 * (netlify/functions/personalization-api.mts) that verifies a Clerk session
 * bearer token. This wraps `window.fetch` once, and only for these route
 * prefixes, to add:
 *   - `Authorization: Bearer <Clerk session token>` when signed in
 *   - `x-openai-key` with the user's own OpenAI key from Settings, which the
 *     image analyze/edit routes prefer over the deployment key
 */
import { apiKeyManager } from '../../../lib/apiKeyManager.js'

const PREFIXES = [
  '/api/personalization/',
  '/api/demo/discover',
  '/api/demo/download-image',
  '/api/video/record',
  '/api/proxy/openai-enhance',
  // Social Publish thumbnails (OpenAI Images): needs the signed-in user and their own OpenAI key.
  '/api/proxy/thumbnail-generate',
  // OpenHiggsBolt's MuAPI proxy and upload route (generation + uploads).
  '/api/api/v1/',
  '/api/v1/upload_file',
  // Motion Director (director chat + page capture).
  '/api/motion-studio/',
  '/api/outreach/',
]
const OPENAI_KEY_ROUTES = [
  '/api/personalization/image-analyze',
  '/api/personalization/image-edit',
  '/api/personalization/image-smart-edit',
  '/api/proxy/openai-enhance',
  '/api/proxy/thumbnail-generate',
  // The Motion Director's AI director runs on the user's own OpenAI key.
  '/api/motion-studio/director',
]

let installed = false

function pathOf(input: RequestInfo | URL): string | null {
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const url = new URL(raw, window.location.origin)
    if (url.origin !== window.location.origin) return null
    return url.pathname
  } catch {
    return null
  }
}

type ClerkLike = { loaded?: boolean; session?: { getToken?: () => Promise<string | null> } | null }

/** How long a request may wait for Clerk to finish loading before it goes out unauthenticated. */
export const CLERK_READY_TIMEOUT_MS = 5000
const CLERK_POLL_MS = 50
let clerkWaitGaveUp = false

/**
 * Resolves once Clerk has loaded (so `session` is settled), or null if it never shows up in time.
 * Without this, a call made during page start-up saw `window.Clerk` missing or still loading, sent no
 * Authorization header, got a 401, and only succeeded on a later retry. Waiting is bounded and happens at
 * most once per page: if Clerk is absent (signed-out shell) later calls do not wait again.
 */
async function clerkReady(signal?: AbortSignal | null): Promise<ClerkLike | null> {
  const get = () => (window as unknown as { Clerk?: ClerkLike }).Clerk
  const isReady = (c: ClerkLike | undefined): c is ClerkLike => !!c && c.loaded !== false
  if (isReady(get())) return get() as ClerkLike
  if (clerkWaitGaveUp) return null
  const deadline = Date.now() + CLERK_READY_TIMEOUT_MS
  while (Date.now() < deadline) {
    if (signal?.aborted) return null
    await new Promise((r) => setTimeout(r, CLERK_POLL_MS))
    if (isReady(get())) return get() as ClerkLike
  }
  clerkWaitGaveUp = true
  return null
}

async function clerkToken(signal?: AbortSignal | null): Promise<string | null> {
  try {
    const clerk = await clerkReady(signal)
    return (await clerk?.session?.getToken?.()) || null
  } catch {
    return null
  }
}

/** Test hook: forget that a previous wait timed out. */
export function resetClerkWaitForTests(): void {
  clerkWaitGaveUp = false
}

export function installPersonalizationApiAuth(): void {
  if (installed || typeof window === 'undefined' || typeof window.fetch !== 'function') return
  installed = true
  const nativeFetch = window.fetch.bind(window)

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = pathOf(input)
    if (!path || !PREFIXES.some((prefix) => path.startsWith(prefix))) return nativeFetch(input, init)

    const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined))
    if (!headers.has('authorization')) {
      const token = await clerkToken(init?.signal ?? (input instanceof Request ? input.signal : null))
      if (token) headers.set('authorization', `Bearer ${token}`)
    }
    if (OPENAI_KEY_ROUTES.some((route) => path.startsWith(route)) && !headers.has('x-openai-key')) {
      try {
        const key = apiKeyManager.getOpenAIKey()
        if (key) headers.set('x-openai-key', key)
      } catch {
        /* no key configured — the server falls back to its own */
      }
    }
    if (input instanceof Request) return nativeFetch(new Request(input, { ...init, headers }))
    return nativeFetch(input, { ...init, headers })
  }
}
