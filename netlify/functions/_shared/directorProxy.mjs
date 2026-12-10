/**
 * Forwards /director-api/* to the Director backend on Beam.
 *
 * Beam gives director-backend a new address on every deploy, so the address is read at request time from
 * public.service_endpoints (see backend/services/serviceEndpoint.js) instead of a build-time DIRECTOR_API_URL, which
 * Netlify never substituted into the netlify.toml redirect (every call returned the site's 404).
 * DIRECTOR_API_URL, when set, still wins (a pinned address, or a local backend).
 *
 * A scaled-to-zero Beam service can take about a minute to start. While it does, this answers 503 {starting:true}
 * with Retry-After, so the browser can show a "starting" state and try again instead of failing. It says "starting"
 * only when a retry is safe: for GET/HEAD, or when the connection was never made. A POST that timed out may still be
 * running on the backend (agent runs are not idempotent), so that gets 504 {starting:false} and is never replayed.
 *
 * Paid use only. Every request that reaches the backend needs a Clerk session token (Authorization: Bearer) of a
 * SmartVideo buyer; otherwise 401/403 { upgrade: true } and the browser opens its upgrade screen. The check runs before
 * the backend is looked up or woken, and the Clerk token is never forwarded. Only then is the request signed for the
 * backend's gate (directorGate.mjs: the verified user id, a timestamp and an HMAC with DIRECTOR_GATE_SECRET); the backend
 * refuses anything unsigned and keeps each user's sessions apart by that user id.
 *
 * Never wakes Beam for a visitor: GET /health from anyone who is not a buyer, and every CORS preflight, are answered
 * here without touching the backend. A buyer's /health (the warm-up before an agent run) is forwarded.
 * The backend's own address (/_endpoint, once used for a browser socket) is no longer handed out: the gate needs a
 * signature a browser cannot make, so the address is useless to a browser and only invites traffic that wakes it.
 */
import { createEndpointResolver } from '../../../backend/services/serviceEndpoint.js';
import { createPaidAccessCheck } from './paidAccess.mjs';
import { GATE_HEADERS, signablePath, signDirectorRequest } from './directorGate.mjs';

const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host', 'content-length', 'cookie', 'authorization']);
const PREFIX = '/director-api';

// Errors raised before any request bytes reached the backend, so replaying the request cannot run it twice.
const CONNECT_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);
const neverConnected = (err) => CONNECT_CODES.has(err?.cause?.code) || CONNECT_CODES.has(err?.code);

const NO_STORE = { 'Cache-Control': 'no-store' };
const trimmed = (path) => path.replace(/\/+$/, '') || '/';

/** The liveness ping, answered here for anyone who is not a buyer so a visitor's page never wakes the backend. */
export function isHealthRead(method, path) {
  const m = String(method || 'GET').toUpperCase();
  return (m === 'GET' || m === 'HEAD') && trimmed(path) === '/health';
}
/** Kept for callers of the old name: nothing is open on the backend any more; /health is answered locally for visitors. */
export const isOpenRequest = (method, path) => String(method || '').toUpperCase() === 'OPTIONS' || isHealthRead(method, path);

export function createDirectorProxy({
  resolver, fetchImpl = globalThis.fetch, timeoutMs = 24_000, checkAccess = createPaidAccessCheck(),
  gateSecret = () => process.env.DIRECTOR_GATE_SECRET || '', now = Date.now,
} = {}) {
  return async function handle(req) {
    const url = new URL(req.url);
    const rest = url.pathname.startsWith(PREFIX) ? url.pathname.slice(PREFIX.length) || '/' : url.pathname;
    const method = String(req.method || 'GET').toUpperCase();

    // Same-origin pages send no preflight; a preflight here is a bot or a misconfigured client. Never forward it.
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...NO_STORE, Allow: 'GET, HEAD, POST, PUT, PATCH, DELETE' } });

    const access = await checkAccess(req);
    if (!access.ok) {
      if (isHealthRead(method, rest)) {
        return Response.json({ status: 'ok', backend: 'not contacted', reason: 'Director starts only for a buyer\'s request.' }, { headers: NO_STORE });
      }
      return Response.json(access.body, { status: access.status, headers: NO_STORE });
    }
    if (trimmed(rest) === '/_endpoint') {
      return Response.json({ error: 'GONE', message: 'Director has no browser socket; use the HTTP routes.' }, { status: 410, headers: NO_STORE });
    }

    let base;
    try { base = await resolver.get(); } catch { base = null; }
    if (!base) {
      return Response.json({ error: 'The Director service address is not registered yet.', starting: false }, { status: 503 });
    }

    // Sign the exact path the backend will see (its own path prefix, if the registered address has one, plus ours).
    const basePath = (() => { try { return new URL(base).pathname.replace(/\/+$/, ''); } catch { return ''; } })();
    const path = signablePath(`${basePath}${rest}`);
    if (path === null) return Response.json({ error: 'BAD_PATH', message: 'This address cannot be forwarded.' }, { status: 400, headers: NO_STORE });
    let gate;
    try {
      gate = signDirectorRequest({ secret: gateSecret(), method, path, userId: access.userId, now: now() });
    } catch (err) {
      console.error('[directorProxy] not forwarding:', err?.message || err);
      return Response.json({ error: 'DIRECTOR_GATE_NOT_CONFIGURED', message: 'Director is not available right now.', starting: false }, { status: 503, headers: NO_STORE });
    }

    const headers = new Headers();
    for (const [k, v] of req.headers) {
      const key = k.toLowerCase();
      if (!HOP_BY_HOP.has(key) && !key.startsWith('x-nf-') && !GATE_HEADERS.includes(key)) headers.set(k, v);
    }
    for (const [k, v] of Object.entries(gate)) headers.set(k, v);
    const hasBody = !['GET', 'HEAD'].includes(method);
    const init = { method, headers, body: hasBody ? await req.arrayBuffer() : undefined, redirect: 'manual' };

    const starting = () => Response.json(
      { error: 'The Director service is starting. Try again in a moment.', starting: true },
      { status: 503, headers: { 'Retry-After': '10', 'Cache-Control': 'no-store' } },
    );
    try {
      const res = await fetchImpl(`${base}${rest}${url.search}`, { ...init, signal: globalThis.AbortSignal.timeout(timeoutMs) });
      // Beam's own 502/503/504 while the container boots: safe to retry only a read.
      if (!hasBody && [502, 503, 504].includes(res.status)) return starting();
      const out = new Headers(res.headers);
      for (const h of ['content-encoding', 'content-length', 'transfer-encoding', 'connection']) out.delete(h);
      return new Response(res.body, { status: res.status, headers: out });
    } catch (err) {
      resolver.invalidate(); // the service may have been redeployed to a new address
      if (!hasBody || neverConnected(err)) return starting();
      return Response.json(
        { error: 'Director did not answer in time. The request may still be running, so it was not sent again.', starting: false },
        { status: 504, headers: { 'Cache-Control': 'no-store' } },
      );
    }
  };
}

let handler = null;
export function directorHandler(env = process.env) {
  if (!handler) {
    const resolver = createEndpointResolver({
      name: 'director-backend',
      pinned: env.DIRECTOR_API_URL || '',
      supabaseUrl: env.SUPABASE_URL || env.VITE_SUPABASE_URL || '',
      anonKey: env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '',
    });
    handler = createDirectorProxy({ resolver, gateSecret: () => env.DIRECTOR_GATE_SECRET || '' });
  }
  return handler;
}
