// Supabase edge-function Clerk gate: smartvid.app and go.smartvid.app are
// separate Clerk apps that share one Supabase project, so CLERK_ISSUER_URL
// may list several issuers. Real RS256 tokens, two local JWKS servers.
import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import http from 'node:http';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';

const originalFetch = global.fetch;
const servers = [];
const apps = {};

const fetched = [];
function nodeFetch(url) {
  fetched.push(String(url));
  return new Promise((resolve, reject) => {
    const request = http.request(url, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(new Response(Buffer.concat(chunks), { status: res.statusCode || 200 })));
    });
    request.on('error', reject);
    request.end();
  });
}

async function startApp(name) {
  const pair = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(pair.publicKey)), alg: 'RS256', use: 'sig' };
  const server = http.createServer((req, res) => {
    if ((req.url || '').includes('jwks.json')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ keys: [jwk] }));
    } else res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  servers.push(server);
  apps[name] = { pair, issuer: `http://127.0.0.1:${server.address().port}` };
}

const mint = (issuerOf, keyOf = issuerOf) =>
  new SignJWT({})
    .setProtectedHeader({ alg: 'RS256' })
    .setSubject('user_abc')
    .setIssuedAt()
    .setIssuer(apps[issuerOf].issuer)
    .setExpirationTime('5m')
    .sign(apps[keyOf].pair.privateKey);

const req = (token) => new Request('https://x.test/fn', { headers: { Authorization: `Bearer ${token}` } });

beforeAll(async () => {
  await startApp('main');
  await startApp('go');
  await startApp('stranger');
  global.fetch = nodeFetch;
});
afterAll(async () => {
  global.fetch = originalFetch;
  await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
});
beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.CLERK_ISSUER_URL;
  delete process.env.CLERK_SECRET_KEY;
  fetched.length = 0;
});

describe('clerkAuth with several issuers', () => {
  test('parses a comma-separated list and drops blanks and trailing slashes', async () => {
    process.env.CLERK_ISSUER_URL = ' https://a.test/ , https://b.test,, ';
    const { getClerkIssuers, getClerkIssuer } = await import('../../supabase/functions/_shared/clerkAuth.ts');
    expect(getClerkIssuers()).toEqual(['https://a.test', 'https://b.test']);
    expect(getClerkIssuer()).toBe('https://a.test');
  });

  test('accepts a token from either configured app', async () => {
    process.env.CLERK_ISSUER_URL = `${apps.main.issuer},${apps.go.issuer}`;
    const { verifyClerkToken } = await import('../../supabase/functions/_shared/clerkAuth.ts');
    expect((await verifyClerkToken(req(await mint('main'))))?.userId).toBe('user_abc');
    expect((await verifyClerkToken(req(await mint('go'))))?.userId).toBe('user_abc');
  });

  test('rejects a token from an app that is not listed', async () => {
    process.env.CLERK_ISSUER_URL = `${apps.main.issuer},${apps.go.issuer}`;
    const { verifyClerkToken } = await import('../../supabase/functions/_shared/clerkAuth.ts');
    expect(await verifyClerkToken(req(await mint('stranger')))).toBeNull();
  });

  test('rejects a token that claims one app but is signed by another', async () => {
    process.env.CLERK_ISSUER_URL = `${apps.main.issuer},${apps.go.issuer}`;
    const { verifyClerkToken } = await import('../../supabase/functions/_shared/clerkAuth.ts');
    expect(await verifyClerkToken(req(await mint('go', 'stranger')))).toBeNull();
    expect(await verifyClerkToken(req(await mint('go', 'main')))).toBeNull();
  });

  test('rejects a token with no issuer claim', async () => {
    process.env.CLERK_ISSUER_URL = `${apps.main.issuer},${apps.go.issuer}`;
    const { verifyClerkToken } = await import('../../supabase/functions/_shared/clerkAuth.ts');
    const noIss = await new SignJWT({})
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject('user_abc')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(apps.main.pair.privateKey);
    expect(await verifyClerkToken(req(noIss))).toBeNull();
  });

  test('a single issuer behaves as before', async () => {
    process.env.CLERK_ISSUER_URL = apps.main.issuer;
    const { verifyClerkToken } = await import('../../supabase/functions/_shared/clerkAuth.ts');
    expect(await verifyClerkToken(req(await mint('main')))).not.toBeNull();
    expect(await verifyClerkToken(req(await mint('go')))).toBeNull();
  });

  test("a second app's user is never looked up with the primary app's secret", async () => {
    process.env.CLERK_ISSUER_URL = `${apps.main.issuer},${apps.go.issuer}`;
    process.env.CLERK_SECRET_KEY = 'sk_test_primary_app';
    const { verifyClerkToken } = await import('../../supabase/functions/_shared/clerkAuth.ts');
    const clerkApi = () => fetched.filter((u) => u.includes('/users/'));

    const goUser = await verifyClerkToken(req(await mint('go')));
    expect(goUser).toMatchObject({ userId: 'user_abc', legacyAccess: false, featureFullAccess: false });
    expect(clerkApi()).toEqual([]);

    await verifyClerkToken(req(await mint('main')));
    expect(clerkApi().length).toBe(1);
  });
});
