import { describe, it, expect, beforeEach } from 'vitest';
import { handle, cleanKey } from '../user-api-keys.js';

const ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-test',
  SCHEDULER_KEY_SECRET: Buffer.alloc(32, 7).toString('base64'),
};
const KEY = 'sk-test-1234567890abcdef';

// In-memory stand-in for the one table the function uses (upsert on clerk_user_id + provider, eq filters, DELETE).
function fakeTable() {
  const rows = [];
  const fetchImpl = async (url, init = {}) => {
    const [path, query = ''] = String(url).split('/rest/v1/')[1].split('?');
    const res = (status, data) => ({ ok: status < 300, status, text: async () => (data === undefined ? '' : JSON.stringify(data)) });
    if (path !== 'account_api_keys') return res(404);
    const params = new URLSearchParams(query);
    const hit = (r) => [...params].every(([k, v]) => !['clerk_user_id', 'provider'].includes(k) || r[k] === v.replace(/^eq\./, ''));
    const method = init.method || 'GET';
    if (method === 'POST') {
      const b = JSON.parse(init.body);
      const i = rows.findIndex((r) => r.clerk_user_id === b.clerk_user_id && r.provider === b.provider);
      if (i >= 0) rows[i] = { ...rows[i], ...b }; else rows.push({ ...b });
      return res(201);
    }
    if (method === 'DELETE') { for (let i = rows.length - 1; i >= 0; i--) if (hit(rows[i])) rows.splice(i, 1); return res(200); }
    return res(200, rows.filter(hit).map(({ provider, key_ciphertext }) => ({ provider, key_ciphertext })));
  };
  return { rows, fetchImpl };
}

const call = (db, method, userId, { body, query, env = ENV } = {}) => handle(
  { httpMethod: method, auth: userId ? { userId } : undefined, body: body === undefined ? undefined : JSON.stringify(body), queryStringParameters: query },
  { env, fetchImpl: db.fetchImpl },
);
const parse = (r) => JSON.parse(r.body);

describe('user-api-keys', () => {
  let db;
  beforeEach(() => { db = fakeTable(); });

  it('refuses a request with no verified user', async () => {
    expect((await call(db, 'GET', null)).statusCode).toBe(401);
    expect((await call(db, 'PUT', null, { body: { provider: 'muapi', key: KEY } })).statusCode).toBe(401);
    expect((await call(db, 'DELETE', null)).statusCode).toBe(401);
  });

  it('saves a key, reads it back for the same account, and stores only ciphertext', async () => {
    expect((await call(db, 'PUT', 'user_a', { body: { provider: 'muapi', key: ` ${KEY} ` } })).statusCode).toBe(200);
    expect(JSON.stringify(db.rows)).not.toContain(KEY);
    const got = parse(await call(db, 'GET', 'user_a'));
    expect(got).toEqual({ available: true, keys: { muapi: KEY }, unreadable: [] });
  });

  it('replaces the previous key for a provider and keeps providers separate', async () => {
    await call(db, 'PUT', 'user_a', { body: { provider: 'muapi', key: KEY } });
    await call(db, 'PUT', 'user_a', { body: { provider: 'openai', key: 'sk-openai-abcdefghij' } });
    await call(db, 'PUT', 'user_a', { body: { provider: 'muapi', key: 'sk-new-muapi-abcdefg' } });
    expect(db.rows).toHaveLength(2);
    expect(parse(await call(db, 'GET', 'user_a')).keys).toEqual({ muapi: 'sk-new-muapi-abcdefg', openai: 'sk-openai-abcdefghij' });
  });

  it("never shows one account's keys to another", async () => {
    await call(db, 'PUT', 'user_a', { body: { provider: 'muapi', key: KEY } });
    expect(parse(await call(db, 'GET', 'user_b')).keys).toEqual({});
  });

  it('reports a row copied to another account or provider as unreadable instead of returning it', async () => {
    await call(db, 'PUT', 'user_a', { body: { provider: 'muapi', key: KEY } });
    db.rows.push({ ...db.rows[0], clerk_user_id: 'user_b' }); // copied to another account
    db.rows.push({ ...db.rows[0], clerk_user_id: 'user_a', provider: 'openai' }); // copied to another provider
    const b = parse(await call(db, 'GET', 'user_b'));
    expect(b.keys).toEqual({});
    expect(b.unreadable).toEqual(['muapi']);
    const a = parse(await call(db, 'GET', 'user_a'));
    expect(a.keys).toEqual({ muapi: KEY });
    expect(a.unreadable).toEqual(['openai']);
  });

  it('removes one provider, or every key of the account only', async () => {
    await call(db, 'PUT', 'user_a', { body: { provider: 'muapi', key: KEY } });
    await call(db, 'PUT', 'user_a', { body: { provider: 'openai', key: 'sk-openai-abcdefghij' } });
    await call(db, 'PUT', 'user_b', { body: { provider: 'muapi', key: 'sk-other-account-key1' } });
    await call(db, 'DELETE', 'user_a', { query: { provider: 'muapi' } });
    expect(parse(await call(db, 'GET', 'user_a')).keys).toEqual({ openai: 'sk-openai-abcdefghij' });
    await call(db, 'DELETE', 'user_a');
    expect(parse(await call(db, 'GET', 'user_a')).keys).toEqual({});
    expect(parse(await call(db, 'GET', 'user_b')).keys).toEqual({ muapi: 'sk-other-account-key1' });
  });

  it('rejects unknown providers and implausible keys without storing anything', async () => {
    for (const body of [
      { provider: 'nope', key: KEY }, { provider: 'muapi', key: 'short' }, { provider: 'muapi', key: 'has a space in it 123' },
      { provider: 'muapi', key: 'x'.repeat(513) }, { provider: 'muapi' }, { key: KEY },
    ]) expect((await call(db, 'PUT', 'user_a', { body })).statusCode).toBe(400);
    expect((await call(db, 'DELETE', 'user_a', { query: { provider: 'nope' } })).statusCode).toBe(400);
    expect(db.rows).toHaveLength(0);
  });

  it('says the feature is unavailable (and stores nothing) when the encryption secret is not configured', async () => {
    const env = { ...ENV, SCHEDULER_KEY_SECRET: '' };
    expect(parse(await call(db, 'GET', 'user_a', { env }))).toEqual({ available: false, keys: {}, unreadable: [] });
    expect((await call(db, 'PUT', 'user_a', { env, body: { provider: 'muapi', key: KEY } })).statusCode).toBe(503);
    expect(db.rows).toHaveLength(0);
  });

  it('answers 503 when Supabase is not configured and 500 (no details) when it fails', async () => {
    expect((await call(db, 'GET', 'user_a', { env: { ...ENV, SUPABASE_URL: '' } })).statusCode).toBe(503);
    const failing = { fetchImpl: async () => ({ ok: false, status: 500, text: async () => `boom ${KEY}` }) };
    const r = await call(failing, 'GET', 'user_a');
    expect(r.statusCode).toBe(500);
    expect(r.body).not.toContain(KEY);
  });

  it('rejects other methods', async () => {
    expect((await call(db, 'POST', 'user_a')).statusCode).toBe(405);
  });

  it('cleanKey trims and rejects whitespace, control characters and bad lengths', () => {
    expect(cleanKey(`  ${KEY}\n`)).toBe(KEY);
    for (const bad of ['', 'short', 'a b c d e f g h i j', 'abc\u0000defghijk', 'x'.repeat(513), null, undefined, 42]) expect(cleanKey(bad)).toBe('');
  });
});
