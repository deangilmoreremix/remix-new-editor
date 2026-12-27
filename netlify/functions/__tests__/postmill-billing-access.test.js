/* global Request */
// @vitest-environment node
/**
 * Billing-only customers on the remix host (Slice I): the agent entitlement check now sees an active Clerk Billing subscription, server side,
 * keyed by the verified Clerk subject. Clerk is a FAKE fetch (no network, no key). Tokens are really signed.
 */
import { generateKeyPairSync } from 'node:crypto';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { createActorTokenMinter } from '../../../services/postmill/host-core/src/actorToken.ts';
import { createReplayGuard, verifyActorRequest } from '../_shared/postmillActorAuth.js';
import { billingAccess, checkServerPaidAccess } from '../_shared/billingPaidAccess.js';
import { createHandler as entitlementHandler } from '../postmill-agent-entitlement.js';

process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'https://example.supabase.co';
const ORIGIN = 'https://postmill.example.com';
const NOW = 1_800_000_000_000;
const k = generateKeyPairSync('ed25519');
const ENV = { POSTMILL_AGENT_ACTOR_PUBLIC_KEY: k.publicKey.export({ type: 'spki', format: 'pem' }), POSTMILL_AGENT_ACTOR_ORIGINS: ORIGIN };
const priv = k.privateKey.export({ type: 'pkcs8', format: 'pem' });
let n = 0;
const mint = (userId) => createActorTokenMinter({ privateKeyPem: priv, appId: 'smartvid', origin: ORIGIN, confirmCustomer: async () => true, now: () => NOW, randomId: () => `jti${++n}${'y'.repeat(10)}` })({ orgId: 'org1', userId });
const ev = (token) => ({ httpMethod: 'GET', headers: { authorization: `Bearer ${token}` } });

const item = (over = {}, features = [{ slug: 'smartvideo_full_access' }]) => ({ status: 'active', ended_at: null, plan: { slug: 'full', features }, ...over });
// A fake Clerk: users (legacy_access) and billing subscriptions, by user id. Records every call.
function clerk({ users = {}, subs = {}, billingStatus = {}, userStatus = {} } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), auth: init?.headers?.Authorization });
    const u = String(url);
    const id = decodeURIComponent(u.split('/users/')[1].split('/')[0]);
    if (u.endsWith('/billing/subscription')) {
      if (billingStatus[id]) return { ok: billingStatus[id] < 400, status: billingStatus[id], json: async () => ({}) };
      return subs[id] ? { ok: true, status: 200, json: async () => subs[id] } : { ok: false, status: 404, json: async () => ({}) };
    }
    if (userStatus[id]) return { ok: false, status: userStatus[id], json: async () => ({}) };
    return users[id] ? { ok: true, status: 200, json: async () => users[id] } : { ok: false, status: 404, json: async () => ({}) };
  };
  return { fetchImpl, calls };
}
const world = () => clerk({
  users: { user_legacy: { public_metadata: { legacy_access: true } }, user_billing: { public_metadata: {} }, user_free: { public_metadata: {} }, user_pastdue: { public_metadata: {} }, user_other: { public_metadata: {} }, user_nosub: { public_metadata: {} } },
  subs: {
    user_billing: { subscription_items: [item()] },
    user_pastdue: { subscription_items: [item({ status: 'past_due' })] },
    user_other: { subscription_items: [item({}, [{ slug: 'smartvideo_viral' }])] },
    user_free: { subscription_items: [] },
  },
});

beforeEach(() => { vi.stubEnv('CLERK_SECRET_KEY', 'sk_test_fake'); });
afterEach(() => { vi.unstubAllEnvs(); });

describe('billingAccess (Clerk Billing lookup)', () => {
  it('asks Clerk for exactly this user\'s subscription with this app\'s own secret, and grants an active plan with the feature', async () => {
    const c = world();
    expect(await billingAccess('user_billing', { fetchImpl: c.fetchImpl, now: () => NOW })).toEqual({ paid: true, checkFailed: false });
    expect(c.calls).toEqual([{ url: 'https://api.clerk.com/v1/users/user_billing/billing/subscription', auth: 'Bearer sk_test_fake' }]);
  });
  it('is not paid, and not a failure, for no subscription (404), an empty one, a past due one and another product\'s feature', async () => {
    const c = world();
    for (const id of ['user_nosub', 'user_free', 'user_pastdue', 'user_other']) expect(await billingAccess(id, { fetchImpl: c.fetchImpl, now: () => NOW }), id).toEqual({ paid: false, checkFailed: false });
  });
  it('a refused call, a server error, a timeout, an unreadable body and a missing key are NOT paid (a failed lookup is flagged, a missing key is not asked at all)', async () => {
    const c = clerk({ billingStatus: { user_a: 500, user_b: 403 } });
    expect(await billingAccess('user_a', { fetchImpl: c.fetchImpl })).toEqual({ paid: false, checkFailed: true });
    expect(await billingAccess('user_b', { fetchImpl: c.fetchImpl })).toEqual({ paid: false, checkFailed: true });
    expect(await billingAccess('user_c', { fetchImpl: async () => { throw new Error('timeout'); } })).toEqual({ paid: false, checkFailed: true });
    expect(await billingAccess('user_c', { fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new Error('not json'); } }) })).toEqual({ paid: false, checkFailed: true });
    expect(await billingAccess('user_c', { fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ unexpected: true }) }) })).toEqual({ paid: false, checkFailed: false });
    const none = clerk();
    expect(await billingAccess('user_c', { fetchImpl: none.fetchImpl, secret: '' })).toEqual({ paid: false, checkFailed: false });
    expect(none.calls).toHaveLength(0);
  });
  it('never looks up an id that is not a Clerk-shaped id (no path tricks, no email)', async () => {
    const c = world();
    for (const id of ['', 'a@b.co', '../x', 'user_1/../../x', 'a b', undefined, 5]) expect((await billingAccess(id, { fetchImpl: c.fetchImpl })).paid).toBe(false);
    expect(c.calls).toHaveLength(0);
  });
});

describe('checkServerPaidAccess (legacy access, then Billing)', () => {
  it('legacy access is paid without a Billing call; a Billing-only customer is paid; an unpaid one is not', async () => {
    const c = world();
    expect(await checkServerPaidAccess({ userId: 'user_legacy' }, { fetchImpl: c.fetchImpl, now: () => NOW })).toEqual({ paid: true, checkFailed: false });
    expect(c.calls.map((x) => x.url)).toEqual(['https://api.clerk.com/v1/users/user_legacy']);
    expect(await checkServerPaidAccess({ userId: 'user_billing' }, { fetchImpl: c.fetchImpl, now: () => NOW })).toEqual({ paid: true, checkFailed: false });
    expect(await checkServerPaidAccess({ userId: 'user_free' }, { fetchImpl: c.fetchImpl, now: () => NOW })).toEqual({ paid: false, checkFailed: false });
  });
  it('a claim in the arguments is never trusted: only Clerk answers', async () => {
    const c = world();
    expect((await checkServerPaidAccess({ userId: 'user_free', claims: { fea: 'u:smartvideo_full_access' } }, { fetchImpl: c.fetchImpl })).paid).toBe(false);
  });
  it('a failed lookup on either side with no positive answer is a failure (denied); a positive Billing answer wins over a failed legacy lookup', async () => {
    const down = clerk({ userStatus: { user_billing: 503 }, subs: { user_billing: { subscription_items: [item()] } } });
    expect(await checkServerPaidAccess({ userId: 'user_billing' }, { fetchImpl: down.fetchImpl, now: () => NOW })).toEqual({ paid: true, checkFailed: false });
    const billingDown = clerk({ users: { user_x: { public_metadata: {} } }, billingStatus: { user_x: 500 } });
    expect(await checkServerPaidAccess({ userId: 'user_x' }, { fetchImpl: billingDown.fetchImpl })).toEqual({ paid: false, checkFailed: true });
    const unknown = clerk();
    expect(await checkServerPaidAccess({ userId: 'user_ghost' }, { fetchImpl: unknown.fetchImpl })).toEqual({ paid: false, checkFailed: true });
  });
});

describe('the agent entitlement function, with the default (real) paid provider over a fake Clerk', () => {
  const deps = (fetchImpl) => ({ env: ENV, now: () => NOW, fetchImpl, replay: createReplayGuard({ now: () => NOW }) });
  it('200 for a Billing-only customer and a legacy customer; 403 for unpaid, past due and another product; 502 when Clerk cannot be asked', async () => {
    const c = world();
    const status = async (u, f = c.fetchImpl) => (await entitlementHandler(deps(f))(ev(await mint(u)))).statusCode;
    expect(await status('user_billing')).toBe(200);
    expect(await status('user_legacy')).toBe(200);
    expect(await status('user_free')).toBe(403);
    expect(await status('user_nosub')).toBe(403);
    expect(await status('user_pastdue')).toBe(403);
    expect(await status('user_other')).toBe(403);
    expect(await status('user_billing', clerk({ users: { user_billing: { public_metadata: {} } }, billingStatus: { user_billing: 500 } }).fetchImpl)).toBe(502);
    expect(await status('user_billing', async () => { throw new Error('network'); })).toBe(502);
  });
  it('the customer who is paid is the verified token subject: another customer\'s subscription is never consulted', async () => {
    const c = world();
    const v = await verifyActorRequest(`Bearer ${await mint('user_free')}`, deps(c.fetchImpl));
    expect(v).toMatchObject({ ok: false, status: 403 });
    expect(c.calls.every((x) => /\/users\/user_free(\/billing\/subscription)?$/.test(x.url))).toBe(true);
    const ok = await verifyActorRequest(`Bearer ${await mint('user_billing')}`, deps(c.fetchImpl));
    expect(ok).toEqual({ ok: true, userId: 'user_billing' });
  });
  it('this app\'s Clerk instance only: the Billing call carries this app\'s own secret, and no email is ever sent', async () => {
    const c = world();
    await entitlementHandler(deps(c.fetchImpl))(ev(await mint('user_billing')));
    expect(c.calls.every((x) => x.auth === 'Bearer sk_test_fake' && !/@|email/i.test(x.url))).toBe(true);
  });
});
