/**
 * Media download adapter: the app-side door to the shared opengrab-worker (services/opengrab-worker).
 *
 * Browsers call these routes with their normal sign-in. The route checks the user (the `auth` middleware), then calls the
 * worker server-to-server with this app's secret and the user's id, so the worker can keep each user's jobs private.
 * Neither the worker's address nor its secret ever reaches the browser, and the browser cannot pick the user id.
 *
 * Off by default: MEDIA_DOWNLOADER=opengrab turns it on (VidBee stays the downloader otherwise).
 *   MEDIA_WORKER_URL     optional: pin the worker's address. Leave it unset to use the address the deploy script registered
 *                        in public.service_endpoints (needs SUPABASE_URL and SUPABASE_ANON_KEY, which the backend already has)
 *   MEDIA_WORKER_SECRET  this app's secret (the worker's WORKER_APP_SECRETS entry for "remix")
 *   MEDIA_APP_ID         app id the worker knows this app by (default "remix")
 */
import express from 'express';
import rateLimit from 'express-rate-limit';
import { createEndpointResolver } from './serviceEndpoint.js';

const APP_ID_DEFAULT = 'remix';
const JOB_ID = /^[0-9a-fA-F-]{8,64}$/;
const QUALITIES = new Set(['best', '1080p', '720p', '480p', 'audio']);

export const isEnabled = (env = process.env) => (env.MEDIA_DOWNLOADER || '').toLowerCase() === 'opengrab';

const num = (v) => (v === undefined || v === null || v === '' ? undefined : Number(v));

/** Whitelist and type-check what is forwarded: nothing else from the request body reaches the worker. */
export function cleanJobBody(body = {}) {
  const out = { url: String(body.url ?? '').trim() };
  if (!out.url) return { error: 'url_required' };
  out.quality = body.quality === undefined ? 'best' : String(body.quality);
  if (!QUALITIES.has(out.quality)) return { error: 'quality_invalid' };
  for (const k of ['clip_start', 'clip_end']) {
    const n = num(body[k]);
    if (n !== undefined) {
      if (!Number.isFinite(n) || n < 0) return { error: 'clip_invalid_range' };
      out[k] = n;
    }
  }
  out.subs = body.subs === true;
  out.thumb = body.thumb === true;
  return { body: out };
}

export function createMediaDownloadRouter({
  auth, env = process.env, fetchImpl = globalThis.fetch, limiter = true,
  resolver = createEndpointResolver({
    name: 'opengrab-worker', pinned: env.MEDIA_WORKER_URL, supabaseUrl: env.SUPABASE_URL, anonKey: env.SUPABASE_ANON_KEY, fetchImpl,
  }),
} = {}) {
  const router = express.Router();
  const appId = env.MEDIA_APP_ID || APP_ID_DEFAULT;

  const byUser = (req) => req.user?.id || req.ip;
  const lim = (windowMs, max) => (limiter
    ? rateLimit({ windowMs, max, keyGenerator: byUser, standardHeaders: true, legacyHeaders: false, message: { error: 'rate_limited' } })
    : (_req, _res, next) => next());

  /** Call the worker for this user. Returns {status, json}. Network problems become 503 with a stable code. */
  const callWorker = async (req, method, path, { body, timeoutMs = 20000 } = {}) => {
    if (!env.MEDIA_WORKER_SECRET) return { status: 503, json: { error: 'worker_not_configured' } };
    let base = await resolver.get();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (!base) return { status: 503, json: { error: 'worker_not_configured' } };
      try {
        const res = await fetchImpl(`${base}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${env.MEDIA_WORKER_SECRET}`,
            'X-App-Id': appId,
            'X-User-Id': String(req.user.id),
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: globalThis.AbortSignal.timeout(timeoutMs),
        });
        if (res.status === 204) return { status: 204, json: null };
        const json = await res.json().catch(() => ({ error: 'bad_worker_response' }));
        // The worker only answers with stable error codes; anything else from a 5xx is not passed on.
        if (res.status >= 500 && res.status !== 503 && res.status !== 504) return { status: 502, json: { error: 'worker_error' } };
        return { status: res.status, json };
      } catch {
        // Unreachable: the worker may have been redeployed to a new address. Look it up again, and retry once if it moved.
        resolver.invalidate();
        const next = await resolver.get();
        if (!next || next === base) break;
        base = next;
      }
    }
    return { status: 503, json: { error: 'worker_unavailable' } };
  };
  const send = (res, { status, json }) => (status === 204 ? res.status(204).end() : res.status(status).json(json));

  // Feature gate: when off, these routes do not exist (404), so nothing changes while VidBee is the downloader.
  router.use((req, res, next) => (isEnabled(env) ? next() : res.status(404).json({ error: 'media_downloader_disabled' })));
  router.use(auth);

  router.get('/config', (_req, res) => res.json({ enabled: true, qualities: [...QUALITIES], notice: 'permission_required' }));

  router.post('/analyze', lim(60_000, 20), async (req, res) => {
    const url = String(req.body?.url ?? '').trim();
    if (!url) return res.status(400).json({ error: 'url_required' });
    send(res, await callWorker(req, 'POST', '/v1/analyze', { body: { url }, timeoutMs: 90_000 }));
  });

  router.post('/jobs', lim(60_000, 10), async (req, res) => {
    const { body, error } = cleanJobBody(req.body);
    if (error) return res.status(400).json({ error });
    send(res, await callWorker(req, 'POST', '/v1/jobs', { body, timeoutMs: 90_000 }));
  });

  router.get('/jobs', async (req, res) => {
    const limit = Math.max(1, Math.min(Number(req.query.limit) || 50, 100));
    send(res, await callWorker(req, 'GET', `/v1/jobs?limit=${limit}`));
  });

  const withId = (handler) => (req, res) => {
    if (!JOB_ID.test(req.params.id)) return res.status(404).json({ error: 'not_found' });
    return handler(req, res);
  };
  router.get('/jobs/:id', withId(async (req, res) => send(res, await callWorker(req, 'GET', `/v1/jobs/${req.params.id}`))));
  router.post('/jobs/:id/cancel', withId(async (req, res) => send(res, await callWorker(req, 'POST', `/v1/jobs/${req.params.id}/cancel`))));
  router.get('/jobs/:id/download-url', withId(async (req, res) => send(res, await callWorker(req, 'GET', `/v1/jobs/${req.params.id}/download-url`))));
  router.delete('/jobs/:id', withId(async (req, res) => send(res, await callWorker(req, 'DELETE', `/v1/jobs/${req.params.id}`))));

  return router;
}
