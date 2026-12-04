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
 * Paid use only: anyone may load the cheap health/config reads the studios show (OPEN_READS). Every other request
 * (agent runs, uploads, chat, sessions, media, deletes, and the backend's own address for the chat socket) needs a Clerk
 * session token (Authorization: Bearer) of a SmartVideo buyer; otherwise 401/403 { upgrade: true } and the browser opens
 * its upgrade screen. The check runs before the backend is looked up or woken, and the token is never forwarded.
 */
import { createEndpointResolver } from '../../../backend/services/serviceEndpoint.js';
import { createPaidAccessCheck } from './paidAccess.mjs';

const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host', 'content-length', 'cookie', 'authorization']);
const PREFIX = '/director-api';

// Errors raised before any request bytes reached the backend, so replaying the request cannot run it twice.
const CONNECT_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);
const neverConnected = (err) => CONNECT_CODES.has(err?.cause?.code) || CONNECT_CODES.has(err?.code);

// Reads that cost nothing and that a visitor's page makes to show the studio: the wake-up ping and the config check.
const OPEN_READS = new Set(['/health', '/config/check']);
export function isOpenRequest(method, path) {
  const m = String(method || 'GET').toUpperCase();
  if (m === 'OPTIONS') return true;
  return (m === 'GET' || m === 'HEAD') && OPEN_READS.has(path.replace(/\/+$/, '') || '/');
}

export function createDirectorProxy({ resolver, fetchImpl = globalThis.fetch, timeoutMs = 24_000, checkAccess = createPaidAccessCheck() } = {}) {
  return async function handle(req) {
    const url = new URL(req.url);
    const rest = url.pathname.startsWith(PREFIX) ? url.pathname.slice(PREFIX.length) || '/' : url.pathname;

    if (!isOpenRequest(req.method, rest)) {
      const access = await checkAccess(req);
      if (!access.ok) return Response.json(access.body, { status: access.status, headers: { 'Cache-Control': 'no-store' } });
    }

    let base;
    try { base = await resolver.get(); } catch { base = null; }
    if (!base) {
      return Response.json({ error: 'The Director service address is not registered yet.', starting: false }, { status: 503 });
    }
    // The browser opens the chat socket straight to the backend (a function cannot hold a websocket), so it asks for the address.
    if (rest === '/_endpoint') {
      return Response.json({ url: base }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const headers = new Headers();
    for (const [k, v] of req.headers) if (!HOP_BY_HOP.has(k.toLowerCase()) && !k.toLowerCase().startsWith('x-nf-')) headers.set(k, v);
    const hasBody = !['GET', 'HEAD'].includes(req.method);
    const init = { method: req.method, headers, body: hasBody ? await req.arrayBuffer() : undefined, redirect: 'manual' };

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
    handler = createDirectorProxy({ resolver });
  }
  return handler;
}
