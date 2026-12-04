// @vitest-environment node
// Front door of SmartVidDownloader on Netlify (netlify/edge-functions/vidbee-guard.js): nothing on Beam wakes without credentials.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const env = {};
const load = async () => { vi.resetModules(); return import('../../netlify/edge-functions/vidbee-guard.js'); };
const proxied = () => vi.fn(async () => new Response('from the gate', { status: 200 }));
const req = (path, init = {}) => new Request(`https://smartvid.app${path}`, init);

beforeEach(() => {
  for (const k of Object.keys(env)) delete env[k];
  vi.stubGlobal('Netlify', { env: { get: (k) => env[k] } });
});

describe('vidbee-guard edge function', () => {
  it('runs on the downloader paths only, the ones _redirects proxies to Beam', async () => {
    const { config } = await load();
    expect(config.path).toEqual(['/vidbee/*', '/api/vidbee/*']);
  });

  it('answers 401 itself, without proxying, when there is no session cookie and no sign-in token', async () => {
    const { default: handler } = await load();
    for (const [path, init] of [
      ['/vidbee/', {}],
      ['/vidbee/rpc/downloads/list', { method: 'POST' }],
      ['/vidbee/events', { headers: { cookie: 'other=1; vidbee_session=' } }],
      ['/api/vidbee/session', { method: 'POST', headers: { authorization: 'Bearer ' } }],
      ['/api/vidbee/session', { method: 'POST', headers: { authorization: 'Basic abc' } }],
    ]) {
      const next = proxied();
      const res = await handler(req(path, init), { next });
      expect(res.status, path).toBe(401);
      expect(next, path).not.toHaveBeenCalled();
    }
  });

  it('tells the app to reconnect (header for fetches, a small page for the iframe)', async () => {
    const { default: handler } = await load();
    const api = await handler(req('/vidbee/rpc/x', { method: 'POST' }), { next: proxied() });
    expect(api.headers.get('x-smartvid-reconnect')).toBe('1');
    expect(api.headers.get('content-type')).toMatch(/text\/plain/);
    const frame = await handler(req('/vidbee/?parent=https%3A%2F%2Fsmartvid.app', { headers: { 'sec-fetch-dest': 'iframe' } }), { next: proxied() });
    const html = await frame.text();
    expect(frame.headers.get('content-type')).toMatch(/text\/html/);
    expect(html).toContain('data-origin="https://smartvid.app"');
    const evil = await handler(req('/vidbee/?parent=javascript%3Aalert(1)', { headers: { 'sec-fetch-dest': 'iframe' } }), { next: proxied() });
    expect(await evil.text()).not.toContain('data-origin');
  });

  it('lets a request with the session cookie or a bearer token through to the _redirects proxy unchanged', async () => {
    const { default: handler } = await load();
    for (const [path, init] of [
      ['/vidbee/', { headers: { cookie: 'a=b; vidbee_session=abc.def' } }],
      ['/vidbee/events', { headers: { cookie: 'vidbee_session=v1' } }],
      ['/api/vidbee/session', { method: 'POST', headers: { authorization: 'Bearer eyJ.x.y' } }],
    ]) {
      const next = proxied();
      const res = await handler(req(path, init), { next });
      expect(next, path).toHaveBeenCalledWith();
      expect(await res.text()).toBe('from the gate');
    }
  });

  it('lets the session preflight through (it never carries credentials)', async () => {
    const { default: handler } = await load();
    const next = proxied();
    await handler(req('/api/vidbee/session', { method: 'OPTIONS' }), { next });
    expect(next).toHaveBeenCalled();
    const other = proxied();
    expect((await handler(req('/vidbee/rpc/x', { method: 'OPTIONS' }), { next: other })).status).toBe(401);
    expect(other).not.toHaveBeenCalled();
  });

  it('DOWNLOADER_DISABLED=1 switches everything off with 503 and X-SmartVid-Disabled, even with credentials', async () => {
    env.DOWNLOADER_DISABLED = '1';
    const { default: handler } = await load();
    const next = proxied();
    const session = await handler(req('/api/vidbee/session', { method: 'POST', headers: { authorization: 'Bearer t' } }), { next });
    expect(session.status).toBe(503);
    expect(session.headers.get('x-smartvid-disabled')).toBe('1');
    expect(await session.json()).toMatchObject({ disabled: true });
    const app = await handler(req('/vidbee/', { headers: { cookie: 'vidbee_session=v1' } }), { next });
    expect(app.status).toBe(503);
    expect(next).not.toHaveBeenCalled();
  });

  it('DOWNLOADER_DISABLED=1 answers a cross-origin session request so the app can read "switched off"', async () => {
    env.DOWNLOADER_DISABLED = '1';
    const { default: handler } = await load();
    const next = proxied();
    const origin = 'https://app.example.com';
    const pre = await handler(req('/api/vidbee/session', { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization' } }), { next });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-origin')).toBe(origin);
    expect(pre.headers.get('access-control-allow-credentials')).toBe('true');
    expect(pre.headers.get('access-control-allow-headers')).toBe('authorization');
    const post = await handler(req('/api/vidbee/session', { method: 'POST', headers: { origin, authorization: 'Bearer t' } }), { next });
    expect(post.status).toBe(503);
    expect(post.headers.get('access-control-allow-origin')).toBe(origin);
    expect(post.headers.get('access-control-expose-headers')).toBe('X-SmartVid-Disabled');
    expect(post.headers.get('x-smartvid-disabled')).toBe('1');
    // Only the session endpoint gets CORS; the app's own paths stay same-origin.
    const app = await handler(req('/vidbee/', { headers: { origin, cookie: 'vidbee_session=v1' } }), { next });
    expect(app.headers.get('access-control-allow-origin')).toBeNull();
    expect(next).not.toHaveBeenCalled();
  });

  it('any other value of DOWNLOADER_DISABLED leaves the downloader on', async () => {
    env.DOWNLOADER_DISABLED = '0';
    const { default: handler } = await load();
    const next = proxied();
    await handler(req('/vidbee/', { headers: { cookie: 'vidbee_session=v1' } }), { next });
    expect(next).toHaveBeenCalled();
  });
});
