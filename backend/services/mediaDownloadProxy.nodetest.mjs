import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { cleanJobBody, createMediaDownloadRouter, isEnabled } from './mediaDownloadProxy.js';
import { createEndpointResolver } from './serviceEndpoint.js';

// A stand-in worker: records every request and answers from a table.
const calls = [];
let reply = () => ({ status: 200, json: { ok: true } });
const worker = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    calls.push({ method: req.method, url: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : null });
    const { status, json } = reply(req);
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(json === null ? '' : JSON.stringify(json));
  });
});

// Test auth: a signed-in user is whoever the x-test-user header names; none means 401.
const fakeAuth = (req, res, next) => {
  const id = req.headers['x-test-user'];
  if (!id) return res.status(401).json({ error: 'Unauthorized' });
  req.user = { id, email: `${id}@test` };
  return next();
};

const serve = (app) => new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
const appWith = (env, opts = {}) => {
  const app = express();
  app.use(express.json());
  app.use('/api/media-download', createMediaDownloadRouter({ auth: fakeAuth, env, limiter: false, ...opts }));
  return app;
};
const call = (port, path, { method = 'GET', user = 'alice', body, headers = {} } = {}) => fetch(`http://127.0.0.1:${port}/api/media-download${path}`, {
  method,
  headers: { ...(user ? { 'x-test-user': user } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
  body: body ? JSON.stringify(body) : undefined,
});

let workerPort; let on; let off; let onPort; let offPort;
const ENV = () => ({ MEDIA_DOWNLOADER: 'opengrab', MEDIA_WORKER_URL: `http://127.0.0.1:${workerPort}`, MEDIA_WORKER_SECRET: 'sekret' });

before(async () => {
  await new Promise((r) => worker.listen(0, r));
  workerPort = worker.address().port;
  on = await serve(appWith(ENV())); onPort = on.address().port;
  off = await serve(appWith({ ...ENV(), MEDIA_DOWNLOADER: '' })); offPort = off.address().port;
});
after(() => { worker.close(); on.close(); off.close(); });

describe('feature flag', () => {
  it('is off unless MEDIA_DOWNLOADER=opengrab', () => {
    assert.equal(isEnabled({}), false);
    assert.equal(isEnabled({ MEDIA_DOWNLOADER: 'vidbee' }), false);
    assert.equal(isEnabled({ MEDIA_DOWNLOADER: 'OpenGrab' }), true);
  });
  it('answers 404 for everyone, signed in or not, and never calls the worker', async () => {
    calls.length = 0;
    for (const user of ['alice', null]) assert.equal((await call(offPort, '/config', { user })).status, 404);
    assert.equal((await call(offPort, '/analyze', { method: 'POST', body: { url: 'https://vimeo.com/1' } })).status, 404);
    assert.equal(calls.length, 0);
  });
});

describe('authentication and identity', () => {
  it('rejects anonymous calls without touching the worker', async () => {
    calls.length = 0;
    assert.equal((await call(onPort, '/jobs', { user: null })).status, 401);
    assert.equal((await call(onPort, '/analyze', { method: 'POST', user: null, body: { url: 'x' } })).status, 401);
    assert.equal(calls.length, 0);
  });
  it('sends the worker the app secret and the verified user id, ignoring ids supplied by the browser', async () => {
    calls.length = 0;
    await call(onPort, '/jobs', { headers: { 'x-user-id': 'mallory', 'x-app-id': 'ohb', authorization: 'Bearer stolen' } });
    const h = calls[0].headers;
    assert.equal(h.authorization, 'Bearer sekret');
    assert.equal(h['x-user-id'], 'alice');
    assert.equal(h['x-app-id'], 'remix');
    assert.equal(calls[0].url, '/v1/jobs?limit=50');
  });
});

describe('request validation', () => {
  it('forwards only whitelisted job fields', async () => {
    calls.length = 0;
    const r = await call(onPort, '/jobs', { method: 'POST', body: {
      url: 'https://vimeo.com/1', quality: '720p', clip_start: 5, clip_end: '65', subs: true,
      cookies: 'session=abc', format: '--exec rm -rf /', headers: { Host: 'evil' }, incognito_dir: '/etc', user_id: 'bob',
    } });
    assert.equal(r.status, 200);
    assert.deepEqual(calls[0].body, { url: 'https://vimeo.com/1', quality: '720p', clip_start: 5, clip_end: 65, subs: true, thumb: false });
  });
  it('rejects bad input before calling the worker', async () => {
    calls.length = 0;
    const bad = [{}, { url: 'https://a.b', quality: '4k' }, { url: 'https://a.b', clip_start: -1, clip_end: 5 }, { url: 'https://a.b', clip_start: 'abc', clip_end: 5 }];
    for (const body of bad) assert.equal((await call(onPort, '/jobs', { method: 'POST', body })).status, 400);
    assert.equal((await call(onPort, '/analyze', { method: 'POST', body: {} })).status, 400);
    assert.equal(calls.length, 0);
  });
  it('rejects job ids that are not ids, without calling the worker', async () => {
    calls.length = 0;
    for (const id of ['..%2F..%2Fetc', 'x', 'a'.repeat(80), '1;rm']) assert.equal((await call(onPort, `/jobs/${id}`)).status, 404);
    assert.equal(calls.length, 0);
  });
  it('cleanJobBody defaults', () => {
    assert.deepEqual(cleanJobBody({ url: ' https://a.b ' }).body, { url: 'https://a.b', quality: 'best', subs: false, thumb: false });
  });
});

describe('worker responses', () => {
  const id = '3eb57a16-12bf-4ebc-9e8b-aaf47def6f2a';
  it('passes worker status and stable error codes through', async () => {
    reply = () => ({ status: 429, json: { error: 'user_job_limit' } });
    const r = await call(onPort, '/jobs', { method: 'POST', body: { url: 'https://a.b' } });
    assert.equal(r.status, 429);
    assert.deepEqual(await r.json(), { error: 'user_job_limit' });
  });
  it('maps 204 (delete), and routes cancel/download-url/delete to the right worker paths', async () => {
    calls.length = 0;
    reply = () => ({ status: 204, json: null });
    assert.equal((await call(onPort, `/jobs/${id}`, { method: 'DELETE' })).status, 204);
    reply = () => ({ status: 200, json: { url: 'https://signed', expires_in: 900 } });
    assert.equal((await (await call(onPort, `/jobs/${id}/download-url`)).json()).expires_in, 900);
    await call(onPort, `/jobs/${id}/cancel`, { method: 'POST' });
    assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), [`DELETE /v1/jobs/${id}`, `GET /v1/jobs/${id}/download-url`, `POST /v1/jobs/${id}/cancel`]);
  });
  it('hides worker crashes behind a stable code', async () => {
    reply = () => ({ status: 500, json: { error: 'secret internal stack trace' } });
    const r = await call(onPort, '/jobs');
    assert.equal(r.status, 502);
    assert.deepEqual(await r.json(), { error: 'worker_error' });
  });
  it('reports an unreachable or unconfigured worker as 503', async () => {
    const dead = await serve(appWith({ ...ENV(), MEDIA_WORKER_URL: 'http://127.0.0.1:1' }));
    const r = await call(dead.address().port, '/jobs');
    assert.equal(r.status, 503);
    assert.deepEqual(await r.json(), { error: 'worker_unavailable' });
    dead.close();
    const none = await serve(appWith({ MEDIA_DOWNLOADER: 'opengrab' }));
    assert.deepEqual(await (await call(none.address().port, '/jobs')).json(), { error: 'worker_not_configured' });
    none.close();
  });
});

describe('rate limiting', () => {
  it('limits job creation per user', async () => {
    reply = () => ({ status: 200, json: { ok: true } });
    const limited = await serve(appWith(ENV(), { limiter: true }));
    const port = limited.address().port;
    const codes = [];
    for (let i = 0; i < 12; i += 1) codes.push((await call(port, '/jobs', { method: 'POST', body: { url: 'https://a.b' } })).status);
    assert.equal(codes.filter((c) => c === 429).length, 2);
    assert.equal((await call(port, '/jobs', { method: 'POST', user: 'bob', body: { url: 'https://a.b' } })).status, 200); // another user is unaffected
    limited.close();
  });
});

describe('worker address from the registry', () => {
  const NEW = 'https://bbbb1111-2222-3333-4444-555566667777-8000.app.beam.cloud';
  it('uses the registered address when none is pinned, and follows a redeploy without a restart', async () => {
    let registered = `http://127.0.0.1:${workerPort}`; // a registry row would be https; the router test seam below allows the local worker
    const resolver = { get: async () => registered, invalidate: () => {} };
    const app = appWith({ MEDIA_DOWNLOADER: 'opengrab', MEDIA_WORKER_SECRET: 'sekret' }, { resolver });
    const s = await serve(app);
    calls.length = 0; reply = () => ({ status: 200, json: { ok: true } });
    assert.equal((await call(s.address().port, '/jobs')).status, 200);
    assert.equal(calls.length, 1);
    registered = null;
    assert.deepEqual(await (await call(s.address().port, '/jobs')).json(), { error: 'worker_not_configured' });
    s.close();
  });

  it('looks the address up again after a connection failure and retries once if it moved', async () => {
    const dead = 'http://127.0.0.1:1';
    const live = `http://127.0.0.1:${workerPort}`;
    let current = dead;
    let invalidated = 0;
    const resolver = { get: async () => current, invalidate: () => { invalidated += 1; current = live; } };
    const s = await serve(appWith({ MEDIA_DOWNLOADER: 'opengrab', MEDIA_WORKER_SECRET: 'sekret' }, { resolver }));
    calls.length = 0; reply = () => ({ status: 200, json: { ok: true } });
    const r = await call(s.address().port, '/jobs');
    assert.equal(r.status, 200);
    assert.equal(invalidated, 1);
    assert.equal(calls.length, 1);
    s.close();
  });

  it('reports the worker unavailable (and does not loop) when the address did not change', async () => {
    let looked = 0;
    const resolver = { get: async () => { looked += 1; return 'http://127.0.0.1:1'; }, invalidate: () => {} };
    const s = await serve(appWith({ MEDIA_DOWNLOADER: 'opengrab', MEDIA_WORKER_SECRET: 'sekret' }, { resolver }));
    const r = await call(s.address().port, '/jobs');
    assert.deepEqual(await r.json(), { error: 'worker_unavailable' });
    assert.ok(looked <= 3);
    s.close();
  });

  it('builds a registry resolver from the backend environment by default', async () => {
    let asked = null;
    const fetchImpl = async (url, init) => {
      if (String(url).includes('/rest/v1/service_endpoints')) { asked = { url, init }; return { ok: true, json: async () => [{ url: NEW }] }; }
      return { status: 200, json: async () => ({ ok: true }) };
    };
    const app = appWith({ MEDIA_DOWNLOADER: 'opengrab', MEDIA_WORKER_SECRET: 'sekret', SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon' }, { fetchImpl });
    const s = await serve(app);
    assert.equal((await call(s.address().port, '/jobs')).status, 200);
    assert.match(asked.url, /name=eq\.opengrab-worker/);
    s.close();
  });
});
