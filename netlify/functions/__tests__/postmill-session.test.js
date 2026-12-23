import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import { createHandler, hasPostmillAccess, postmillOrigin, serviceIsUp, DEFAULT_HOST_APP, HEALTH_PATH } from '../postmill-session.js';
// Contract check: what this function signs must be accepted by the Postmill identity broker, and nothing else.
import { verifyHandoffJwt } from '../../../services/postmill/broker/src/tokens.mjs';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const other = generateKeyPairSync('ed25519');
const PRIV = privateKey.export({ type: 'pkcs8', format: 'pem' });
const hostApps = { [DEFAULT_HOST_APP]: { publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }) } };
const user = (over = {}) => ({ first_name: 'Pat', last_name: 'Lee', image_url: 'https://img/x.png', primary_email_address_id: 'e1', email_addresses: [{ id: 'e1', email_address: 'Pat@Example.com', verification: { status: 'verified' } }], public_metadata: {}, ...over });
const clerk = (u) => async () => ({ ok: true, json: async () => u });
const ev = (auth) => ({ httpMethod: 'POST', auth });
const up = async () => ({ ok: true });
const entitled = { userId: 'u', claims: { fea: 'u:smartvideo_full_access' } };

describe('postmill-session', () => {
  const env = { ...process.env };
  beforeEach(() => { process.env.CLERK_SECRET_KEY = 'sk'; process.env.POSTMILL_SSO_PRIVATE_KEY = PRIV; process.env.POSTMILL_URL = 'https://social.example'; delete process.env.POSTMILL_HOST_APP; });
  afterEach(() => { process.env = { ...env }; });

  it('rejects anonymous and non-POST callers', async () => {
    const h = createHandler({ fetchImpl: clerk(user()) });
    expect((await h(ev({}))).statusCode).toBe(401);
    expect((await h({ httpMethod: 'GET', auth: { userId: 'u' } })).statusCode).toBe(405);
  });

  it('503 when not configured (no key, or a non-https origin in production)', async () => {
    delete process.env.POSTMILL_SSO_PRIVATE_KEY;
    expect((await createHandler({ fetchImpl: clerk(user()) })(ev({ userId: 'u', claims: { fea: 'u:smartvideo_full_access' } }))).statusCode).toBe(503);
    process.env.POSTMILL_SSO_PRIVATE_KEY = PRIV; process.env.POSTMILL_URL = 'http://social.example';
    expect((await createHandler({ fetchImpl: clerk(user()) })(ev({ userId: 'u', claims: { fea: 'u:smartvideo_full_access' } }))).statusCode).toBe(503);
  });

  it('only customers who already have full access get in; unverified email is refused', async () => {
    expect(hasPostmillAccess({ fea: 'u:smartvideo_full_access,o:x' }, user())).toBe(true);
    expect(hasPostmillAccess({}, user({ public_metadata: { legacy_access: true } }))).toBe(true);
    expect(hasPostmillAccess({ fea: 'u:something_else' }, user())).toBe(false);
    const h = createHandler({ fetchImpl: clerk(user()) });
    expect((await h(ev({ userId: 'u', claims: {} }))).statusCode).toBe(403);
    const unverified = user({ email_addresses: [{ id: 'e1', email_address: 'p@x.com', verification: { status: 'unverified' } }] });
    const r = await createHandler({ fetchImpl: clerk(unverified) })(ev({ userId: 'u', claims: { fea: 'u:smartvideo_full_access' } }));
    expect(r.statusCode).toBe(403);
    expect(JSON.parse(r.body).error).toBe('email_not_verified');
  });

  it('502 (no details leaked) when Clerk lookup fails', async () => {
    const h = createHandler({ fetchImpl: async () => ({ ok: false, status: 500 }) });
    const r = await h(ev({ userId: 'u', claims: { fea: 'u:smartvideo_full_access' } }));
    expect(r.statusCode).toBe(502);
    expect(r.body).not.toContain('sk');
  });

  it('returns a 60-second handoff URL the broker accepts, signed by this app only', async () => {
    const now = 1_800_000_000_000;
    const r = await createHandler({ fetchImpl: clerk(user()), probeImpl: up, now: () => now })(ev({ userId: 'user_9', claims: { fea: 'u:smartvideo_full_access', org_id: 'org_1' } }));
    expect(r.statusCode).toBe(200);
    const url = new URL(JSON.parse(r.body).url);
    expect(url.origin + url.pathname).toBe('https://social.example/sso/handoff');
    const token = url.searchParams.get('token');
    const v = verifyHandoffJwt(token, hostApps, { now: now / 1000 + 5 });
    expect(v.ok).toBe(true);
    expect(v.claims).toMatchObject({ iss: DEFAULT_HOST_APP, aud: 'postmill', sub: 'user_9', email: 'pat@example.com', name: 'Pat Lee', org: 'org_1', ent: ['social'] });
    expect(v.claims.exp - v.claims.iat).toBe(60);
    expect(verifyHandoffJwt(token, hostApps, { now: now / 1000 + 120 }).reason).toBe('expired');
    // a broker that only knows a different key (the other app's) rejects it
    const otherApps = { [DEFAULT_HOST_APP]: { publicKeyPem: other.publicKey.export({ type: 'spki', format: 'pem' }) } };
    expect(verifyHandoffJwt(token, otherApps, { now: now / 1000 + 5 }).reason).toBe('bad-signature');
  });

  it('postmillOrigin accepts https and local http outside production only', () => {
    expect(postmillOrigin({ POSTMILL_URL: 'https://a.example/x' })).toBe('https://a.example');
    expect(postmillOrigin({ POSTMILL_URL: 'http://localhost:4200' })).toBe('http://localhost:4200');
    expect(postmillOrigin({ POSTMILL_URL: 'http://localhost:4200', CONTEXT: 'production' })).toBeNull();
    expect(postmillOrigin({ POSTMILL_URL: 'ftp://x' })).toBeNull();
  });

  it('wakes a sleeping service first: 202 starting, no token issued, and the probe is a plain GET of the health path on the configured origin', async () => {
    const calls = [];
    const down = async (url, init) => { calls.push({ url, method: init?.method }); return { ok: false, status: 502 }; };
    const r = await createHandler({ fetchImpl: clerk(user()), probeImpl: down })(ev(entitled));
    expect(r.statusCode).toBe(202);
    expect(JSON.parse(r.body)).toEqual({ status: 'starting', retry_after: 3 });
    expect(r.body).not.toContain('token');
    expect(calls).toEqual([{ url: `https://social.example${HEALTH_PATH}`, method: undefined }]);
    const thrown = await createHandler({ fetchImpl: clerk(user()), probeImpl: async () => { throw new Error('connect ECONNREFUSED'); } })(ev(entitled));
    expect(thrown.statusCode).toBe(202);
  });

  it('only entitled, verified customers can wake the service', async () => {
    let probed = 0;
    const probe = async () => { probed += 1; return { ok: false }; };
    expect((await createHandler({ fetchImpl: clerk(user()), probeImpl: probe })(ev({ userId: 'u', claims: {} }))).statusCode).toBe(403);
    const unverified = user({ email_addresses: [{ id: 'e1', email_address: 'p@x.com', verification: { status: 'unverified' } }] });
    expect((await createHandler({ fetchImpl: clerk(unverified), probeImpl: probe })(ev(entitled))).statusCode).toBe(403);
    expect((await createHandler({ fetchImpl: clerk(user()), probeImpl: probe })({ httpMethod: 'POST', auth: {} })).statusCode).toBe(401);
    expect(probed).toBe(0);
  });

  it('POSTMILL_WAKE_PROBE=off skips the health check', async () => {
    process.env.POSTMILL_WAKE_PROBE = 'off';
    let probed = 0;
    const r = await createHandler({ fetchImpl: clerk(user()), probeImpl: async () => { probed += 1; return { ok: false }; } })(ev(entitled));
    expect(r.statusCode).toBe(200);
    expect(probed).toBe(0);
  });

  it('serviceIsUp gives up after its timeout instead of hanging the function', async () => {
    const hang = (_url, init) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted'))));
    const t0 = Date.now();
    expect(await serviceIsUp('https://social.example', hang, 40)).toBe(false);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(await serviceIsUp('https://social.example', up, 40)).toBe(true);
  });
});
