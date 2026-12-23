// @vitest-environment node
// SmartChat sign-in and the gate in front of the editor: only a listed, signed-in person gets through.
import http from 'node:http';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHandler } from '../smartchat-session.mjs';
import { createGateway } from '../../../apps/video-agent-studio/gateway/gateway.mjs';
import { signToken } from '../../../apps/video-agent-studio/gateway/ssoToken.mjs';

const secret = 's'.repeat(40);
const env = { SMARTCHAT_SSO_SECRET: secret, SMARTCHAT_ALLOWED_USERS: 'user_ok', VITE_VIDEO_AGENT_STUDIO_URL: 'https://chat.example.test/' };
const post = (headers = { authorization: 'Bearer t' }) => new Request('https://x.test/', { method: 'POST', headers });
const as = (userId) => async () => ({ userId });

describe('smartchat-session', () => {
  it('refuses the signed-out, the unlisted, and everyone when the list is empty', async () => {
    expect((await createHandler({ env, verify: as('user_ok') })(post({}))).status).toBe(401);
    expect((await createHandler({ env, verify: as('user_other') })(post())).status).toBe(403);
    expect((await createHandler({ env: { ...env, SMARTCHAT_ALLOWED_USERS: '' }, verify: as('user_ok') })(post())).status).toBe(403);
  });
  it('says not_configured without a secret', async () => {
    const res = await createHandler({ env: { ...env, SMARTCHAT_SSO_SECRET: '' }, verify: as('user_ok') })(post());
    expect(res.status).toBe(503);
  });
  it('returns the editor exchange address for a listed person', async () => {
    const res = await createHandler({ env, verify: as('user_ok') })(post());
    expect((await res.json()).url).toMatch(/^https:\/\/chat\.example\.test\/_gate\/exchange\?token=/);
  });
});

describe('smartchat gateway', () => {
  let editor, gate, port;
  const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));
  const call = (path, { method = 'GET', headers = {} } = {}) => new Promise((resolve, reject) => {
    http.request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject).end();
  });
  const upgrade = (headers) => new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/ws', headers: { connection: 'Upgrade', upgrade: 'websocket', ...headers } });
    req.on('upgrade', (res, socket) => { socket.destroy(); resolve(res.statusCode); });
    req.on('response', (res) => { res.resume(); resolve(res.statusCode); });
    req.end();
  });
  const freshToken = () => signToken({ sub: 'user_ok', iat: 0, exp: Math.floor(Date.now() / 1000) + 60, jti: 'once' }, secret);

  beforeAll(async () => {
    editor = http.createServer((req, res) => { res.end(JSON.stringify({ cookie: req.headers.cookie ?? null, host: req.headers.host })); });
    editor.on('upgrade', (req, socket) => socket.end('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n'));
    gate = createGateway({ secret, upstreamPort: await listen(editor), hostOrigins: ['https://smartvid.app'] });
    port = await listen(gate);
  });
  afterAll(() => { gate.close(); editor.close(); });

  it('lets nothing through without a session', async () => {
    expect((await call('/')).status).toBe(401);
    expect((await call('/api/external-agent/bootstrap')).status).toBe(401);
    expect((await call('/', { headers: { cookie: `sc_session=${freshToken()}` } })).status).toBe(401);
    expect(await upgrade({})).toBe(401);
  });

  it('trades a token once for a cookie, then forwards requests and sockets', async () => {
    const path = `/_gate/exchange?token=${freshToken()}`;
    const first = await call(path);
    expect(first.status).toBe(302);
    const set = first.headers['set-cookie'][0];
    expect(set).toMatch(/HttpOnly; Secure; SameSite=None; Partitioned/);
    expect((await call(path)).status).toBe(401);

    const cookie = set.split(';')[0];
    const res = await call('/', { headers: { cookie: `${cookie}; other=1`, host: 'chat.example.test' } });
    expect(JSON.parse(res.body)).toEqual({ cookie: 'other=1', host: 'chat.example.test' });
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'self' https://smartvid.app");
    expect((await call('/', { method: 'POST', headers: { cookie, origin: 'https://evil.test' } })).status).toBe(403);
    expect(await upgrade({ cookie })).toBe(101);
    expect(await upgrade({ cookie, origin: 'https://evil.test' })).toBe(401);
  });

  it('refuses everything when the secret is missing', async () => {
    const closed = createGateway({ secret: '' });
    const p = await listen(closed);
    const status = await new Promise((r) => http.get(`http://127.0.0.1:${p}/`, (res) => { res.resume(); r(res.statusCode); }));
    expect(status).toBe(503);
    closed.close();
  });
});
