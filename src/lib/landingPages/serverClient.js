/**
 * Browser side of the video-pages server function (netlify/functions/landing-pages-server.js).
 *
 * One rule runs through every caller: the function is preferred, and the old path is used ONLY when the function could not be
 * reached at all. "Reached" means it answered with its own JSON envelope ({ ok: boolean, ... }). A rejection it sends
 * (publish gate, rate limit, bad input) is an answer and is never retried through the older path.
 */
export const PAGES_SERVER_URL = '/.netlify/functions/landing-pages-server';

// A status that means "no function here" (not deployed, cold failure at the edge, not configured), not "the function said no".
const UNREACHABLE_STATUS = new Set([404, 502, 503, 504]);

/** The signed-in owner's session token from the existing Clerk client, or null. Never throws. */
export async function clerkToken() {
  try { return (await globalThis.window?.Clerk?.session?.getToken?.()) || null; } catch { return null; }
}

/**
 * POST one action. Resolves { reachable: false } when the function did not answer, else { reachable: true, ok, status, body }.
 * Never rejects.
 */
export async function callPagesServer(payload, { fetchImpl, serverUrl = PAGES_SERVER_URL, token = null, keepalive = false } = {}) {
  const doFetch = fetchImpl || globalThis.fetch;
  if (typeof doFetch !== 'function') return { reachable: false };
  try {
    const res = await doFetch(serverUrl, {
      method: 'POST',
      keepalive,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(payload),
    });
    if (!res || UNREACHABLE_STATUS.has(res.status)) return { reachable: false };
    const body = await res.json().catch(() => null);
    if (!body || typeof body !== 'object' || typeof body.ok !== 'boolean') return { reachable: false };
    return { reachable: true, ok: body.ok && res.status < 400, status: res.status, body };
  } catch {
    return { reachable: false };
  }
}

/** The function's own error as an Error the existing toasts can show (message), with code / status / issues for callers that want them. */
export function serverError(result, fallback = 'Could not complete that') {
  const e = result?.body?.error || {};
  const err = new Error(String(e.message || fallback));
  err.code = e.code || 'SERVER_ERROR';
  err.status = result?.status || 500;
  if (Array.isArray(e.issues)) err.issues = e.issues;
  if (typeof e.version === 'string') err.version = e.version;
  return err;
}
