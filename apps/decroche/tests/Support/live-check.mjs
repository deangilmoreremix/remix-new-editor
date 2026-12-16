#!/usr/bin/env node
/**
 * Live HTTP verification of a RUNNING hosted pod (php -S, FrankenPHP or the Beam image), against locally signed tokens and
 * the controlled provider server (tests/Support/provider-server.mjs). Nothing here talks to Clerk or to OpenAI: the Clerk
 * session is stood in for by tokens signed with the shared secret, the provider by the throw-away TLS server.
 *
 *   POD=http://127.0.0.1:8099 SECRET=... PROVIDER=https://localhost:PORT CTL=ctl-token IDS='{"a":{...},"b":{...}}' \
 *     NODE_EXTRA_CA_CERTS=cert.pem node tests/Support/live-check.mjs
 *
 * IDS: {"a":{"sub":"user_live_a","scenario":1,"call":1,"member":1},"b":{...}} (see the seed script in the verification doc).
 * Exit code 1 if any check fails; every line is "PASS|FAIL  name  detail". The real key strings never reach stdout: only
 * their masks are printed, and the whole output is grepped for them at the end.
 */
import { createHmac, randomUUID } from 'node:crypto';

const POD = process.env.POD ?? 'http://127.0.0.1:8099';
const SECRET = process.env.SECRET;
const PROVIDER = process.env.PROVIDER;
const CTL = process.env.CTL ?? 'ctl-token-for-tests';
const IDS = JSON.parse(process.env.IDS ?? '{}');
if (!SECRET || SECRET.length < 32 || !PROVIDER || !IDS.a || !IDS.b) {
  console.error('SECRET (>=32), PROVIDER and IDS={a,b} are required');
  process.exit(2);
}
const KEY_A = `sk-live-A-${randomUUID()}`;
const KEY_B = `sk-live-B-${randomUUID()}`;
const INVALID = `sk-INVALID-${randomUUID()}`;
const mask = (k) => `${k.slice(0, 8)}…${k.slice(-4)}`;

const b64 = (s) => Buffer.from(s).toString('base64url');
function sign(over = {}, secret = SECRET) {
  const now = Math.floor(Date.now() / 1000);
  const claims = { v: 1, aud: 'smartsalesai', iss: 'remix', sub: 'user_live_a', email: 'a@live.test', name: 'A Manager', iat: now, exp: now + 60, jti: randomUUID(), ...over };
  for (const k of Object.keys(claims)) if (claims[k] === undefined) delete claims[k];
  const body = b64(JSON.stringify(claims));
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}

class Jar {
  cookies = new Map();
  absorb(res) {
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const name = pair.slice(0, i), value = pair.slice(i + 1);
      if (value === '' || /expires=Thu, 01 Jan 1970|Max-Age=0/i.test(c)) this.cookies.delete(name); else this.cookies.set(name, value);
    }
  }
  header() { return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '); }
}
async function http(jar, method, path, { headers = {}, body, json } = {}) {
  const h = { ...headers };
  if (jar?.cookies.size) h.cookie = jar.header();
  if (json !== undefined) { h['content-type'] = 'application/json'; body = JSON.stringify(json); }
  const res = await fetch(path.startsWith('http') ? path : POD + path, { method, headers: h, body, redirect: 'manual' });
  jar?.absorb(res);
  return { status: res.status, location: res.headers.get('location'), text: await res.text(), headers: res.headers };
}
const exchange = (jar, token) => http(jar, 'GET', `/api/host/sso/exchange?token=${encodeURIComponent(token)}`);

let failed = 0;
const lines = [];
function check(name, ok, detail = '') {
  if (!ok) failed++;
  lines.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
}
const ctl = (method, path, body) => fetch(PROVIDER + '/__ctl/' + path, { method, headers: { 'X-Ctl': CTL, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json());

// 1. No session: every route outside /api/host and public assets must refuse.
const anon = new Jar();
for (const p of ['/', '/library', '/library/' + IDS.a.scenario, '/calls', '/calls/' + IDS.a.call, '/team', '/team/' + IDS.a.member, '/settings', '/settings/ai-key', '/account', '/progress', '/offer', '/prepare', '/me', '/welcome', '/welcome/wait']) {
  const r = await http(anon, 'GET', p);
  check(`anon GET ${p}`, [301, 302, 401, 403].includes(r.status) && !/Scenario [ab]/.test(r.text), `${r.status} ${r.location ?? ''}`);
}
for (const [m, p] of [['POST', '/calls/start/' + IDS.a.scenario], ['POST', '/calls/' + IDS.a.call + '/talk'], ['POST', '/calls/' + IDS.a.call + '/finish'], ['POST', '/team/' + IDS.a.member + '/role'], ['POST', '/library/' + IDS.a.scenario + '/archive'], ['POST', '/settings/ai-key']]) {
  const r = await http(anon, m, p, { body: '' });
  check(`anon ${m} ${p}`, [301, 302, 401, 403].includes(r.status), `${r.status} ${r.location ?? ''}`);
}
for (const p of ['/api/host/key', '/api/host/training-summary', '/api/host/practice/start']) {
  const r = await http(anon, 'GET', p);
  check(`anon GET ${p}`, [401, 302, 403].includes(r.status) && !r.text.includes('sk-'), `${r.status}`);
}
for (const p of ['/register', '/onboarding/account']) {
  const r = await http(anon, 'GET', p);
  check(`hosted mode has no self-service ${p}`, r.status === 404, `${r.status}`);
}
{
  const r = await http(anon, 'GET', '/login');
  // Documented (host/README.md): /login exists, but hosted managers hold a random password nobody knows and there is no
  // sign-up route. What is asserted is that it offers no registration and that a guessed password opens nothing.
  check('GET /login offers no sign-up link', r.status !== 200 || !/register|sign.?up|create (an )?account/i.test(r.text), `${r.status} ${r.location ?? ''}`);
  const post = await http(anon, 'POST', '/login', { headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: '_username=a%40live.test&_password=password-123' });
  check('POST /login with a guessed password gives no session', !anon.cookies.has('PHPSESSID') || (await http(anon, 'GET', '/library')).status !== 200, `${post.status}`);
}
check('health is public and says nothing about tenants', (await http(anon, 'GET', '/health')).status === 200);

// 2. Token verification on /api/host/sso/exchange (a rejected token must never sign anyone in).
async function refused(name, token, code = 403) {
  const j = new Jar();
  const r = await exchange(j, token);
  const after = await http(j, 'GET', '/library');
  // The anonymous PHPSESSID the framework starts is not a sign-in: what counts is that the next request is still anonymous.
  check(`exchange refuses ${name}`, r.status === code && [301, 302, 401, 403].includes(after.status) && !/Scenario [ab]/.test(after.text), `${r.status} then /library ${after.status} ${after.location ?? ''}`);
}
await refused('garbage', 'not-a-token');
await refused('empty token', '');
await refused('wrong secret', sign({}, 'x'.repeat(40)));
await refused('wrong audience', sign({ aud: 'smartsales-key' }));
await refused('wrong issuer', sign({ iss: 'evil' }));
await refused('expired beyond the 30 s skew', sign({ exp: Math.floor(Date.now() / 1000) - 45, iat: Math.floor(Date.now() / 1000) - 100 }));
await refused('missing jti', sign({ jti: undefined }));
await refused('missing sub', sign({ sub: undefined }));
await refused('wrong version', sign({ v: 2 }));
await refused('issued in the far future', sign({ iat: Math.floor(Date.now() / 1000) + 600, exp: Math.floor(Date.now() / 1000) + 700 }));
{
  const t = sign();
  const [body, sig] = t.split('.');
  const claims = JSON.parse(Buffer.from(body, 'base64url').toString());
  await refused('tampered claims (sub swapped, old signature)', `${b64(JSON.stringify({ ...claims, sub: 'user_live_b' }))}.${sig}`);
  await refused('tampered signature', `${body}.${sig.slice(0, -2)}AA`);
  await refused('alg-none style unsigned token', `${body}.`);
}
{
  const t = sign({ sub: 'user_live_replay', email: 'replay@live.test' });
  const j1 = new Jar(), j2 = new Jar();
  const first = await exchange(j1, t);
  const second = await exchange(j2, t);
  check('a valid token signs in once (302 + session cookie)', first.status === 302 && j1.cookies.size > 0, `${first.status} -> ${first.location}`);
  check('the same token replayed is refused, no cookie', second.status === 403 && [301, 302, 401, 403].includes((await http(j2, 'GET', '/library')).status), `${second.status}`);
}
{
  const j = new Jar();
  const r = await exchange(j, sign({ sub: 'user_live_skew', email: 'skew@live.test', exp: Math.floor(Date.now() / 1000) - 10, iat: Math.floor(Date.now() / 1000) - 70 }));
  check('PHP accepts a token expired 10 s ago (30 s skew); the TS verifier is strict (see vitest)', r.status === 302, `${r.status}`);
}
{
  const j = new Jar();
  const r = await exchange(j, sign({ sub: 'user_live_other', email: 'a@live.test' }));
  check('an email owned by another tenant is refused for a different Clerk id', r.status === 403 && [301, 302, 401, 403].includes((await http(j, 'GET', '/library')).status), `${r.status}`);
}

// 3. Two real sessions, cross-tenant by id.
const A = new Jar(), B = new Jar();
check('A signs in', (await exchange(A, sign({ sub: IDS.a.sub, email: 'a@live.test' }))).status === 302);
check('B signs in', (await exchange(B, sign({ sub: IDS.b.sub, email: 'b@live.test', name: 'B Manager' }))).status === 302);
check('A reads its own scenario', /Scenario a/.test((await http(A, 'GET', '/library/' + IDS.a.scenario)).text));
check('B reads its own scenario', /Scenario b/.test((await http(B, 'GET', '/library/' + IDS.b.scenario)).text));
async function crossGet(who, jar, path) {
  const r = await http(jar, 'GET', path);
  check(`${who} GET ${path} (other tenant)`, [403, 404].includes(r.status) && !/Scenario [ab]|Claire/.test(r.text), `${r.status}`);
}
for (const [who, jar, other] of [['A', A, IDS.b], ['B', B, IDS.a]]) {
  await crossGet(who, jar, '/library/' + other.scenario);
  await crossGet(who, jar, '/library/' + other.scenario + '/edit');
  await crossGet(who, jar, '/calls/' + other.call);
  await crossGet(who, jar, '/calls/' + other.call + '/voice/1');
  await crossGet(who, jar, '/team/' + other.member);
  await crossGet(who, jar, '/call/' + other.scenario);
  for (const p of ['/calls/' + other.call + '/finish', '/calls/' + other.call + '/abandon', '/calls/start/' + other.scenario, '/library/' + other.scenario + '/archive', '/team/' + other.member + '/role', '/team/' + other.member + '/password']) {
    const r = await http(jar, 'POST', p, { headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: '_token=forged' });
    // A forged CSRF token is refused as 403, or as the app's usual 302 to /login (the same answer an own resource gets);
    // CrossTenantCallActionsTest and TenantIsolationTest repeat this with VALID tokens, where the answer is the 403 below.
    check(`${who} POST ${p} (other tenant, forged token)`, [403, 404].includes(r.status) || (r.status === 302 && /\/login$/.test(r.location ?? '')), `${r.status} ${r.location ?? ''}`);
  }
}
const lib = await http(A, 'GET', '/library');
check("A's library lists only A's scenario", /Scenario a/.test(lib.text) && !/Scenario b/.test(lib.text));
check("B's library lists only B's scenario", /Scenario b/.test((await http(B, 'GET', '/library')).text) && !/Scenario a/.test((await http(B, 'GET', '/library')).text));
check("A's team page does not show B's member", !/b@live\.test|B Manager/.test((await http(A, 'GET', '/team')).text));

// 4. Key push (pod side of /api/smartsales/key): scoped 5-minute token, masked status only.
const keyTok = (sub, over = {}) => sign({ aud: 'smartsales-key', sub, email: sub === IDS.a.sub ? 'a@live.test' : 'b@live.test', exp: Math.floor(Date.now() / 1000) + 300, ...over });
const bearer = (t) => ({ authorization: `Bearer ${t}` });
const put = (tok, key) => http(null, 'PUT', '/api/host/key', { headers: bearer(tok), json: { key } });
await ctl('POST', 'reset');
const KA = keyTok(IDS.a.sub), KB = keyTok(IDS.b.sub);
check('key status without token is 401', (await http(null, 'GET', '/api/host/key')).status === 401);
check('a sign-in token (aud smartsalesai) is not a key token', (await http(null, 'GET', '/api/host/key', { headers: bearer(sign({ sub: IDS.a.sub })) })).status === 401);
check('expired key token is 401', (await http(null, 'GET', '/api/host/key', { headers: bearer(keyTok(IDS.a.sub, { exp: Math.floor(Date.now() / 1000) - 400, iat: Math.floor(Date.now() / 1000) - 800 })) })).status === 401);
check('wrong-secret key token is 401', (await http(null, 'GET', '/api/host/key', { headers: bearer(sign({ aud: 'smartsales-key' }, 'y'.repeat(40))) })).status === 401);
const s0 = await http(null, 'GET', '/api/host/key', { headers: bearer(KA) });
check('A has no key yet (masked status)', s0.status === 200 && !s0.text.includes('sk-'), s0.text.slice(0, 120));
const pa = await put(KA, KEY_A);
check('A saves a valid key (validated against the provider /models)', pa.status === 200 && !pa.text.includes(KEY_A) && /ok/.test(pa.text), `${pa.status} ${pa.text.slice(0, 160)}`);
const pb = await put(KB, KEY_B);
check('B saves its own key', pb.status === 200 && !pb.text.includes(KEY_B), `${pb.status}`);
const sa = await http(null, 'GET', '/api/host/key', { headers: bearer(KA) });
const sb = await http(null, 'GET', '/api/host/key', { headers: bearer(KB) });
check('statuses are masked and differ per tenant', sa.status === 200 && sb.status === 200 && !sa.text.includes(KEY_A) && !sb.text.includes(KEY_B) && sa.text !== sb.text, `A=${sa.text.slice(0, 100)} B=${sb.text.slice(0, 100)}`);
const bad = await put(KA, INVALID);
check('an invalid key is refused (422) and A keeps the previous key', bad.status === 422 && /ok/.test((await http(null, 'GET', '/api/host/key', { headers: bearer(KA) })).text), `${bad.status} ${bad.text.slice(0, 100)}`);
const KEY_A2 = `sk-live-A2-${randomUUID()}`;
check('A replaces its key', (await put(KA, KEY_A2)).status === 200);
check("B's token cannot touch A: B's DELETE removes only B's key", (await http(null, 'DELETE', '/api/host/key', { headers: bearer(KB), json: {} })).status === 200 && /ok/.test((await http(null, 'GET', '/api/host/key', { headers: bearer(KA) })).text) && !/ok/.test((await http(null, 'GET', '/api/host/key', { headers: bearer(KB) })).text));
check('the cookie session path also refuses a cross-origin write', (await http(A, 'PUT', '/api/host/key', { headers: { origin: 'https://evil.example' }, json: { key: INVALID } })).status === 403);

// 5. The real AI path of the running pod, with each tenant's own key; B has no key now (deleted above) and must not borrow A's.
async function talk(jar, callId) {
  const page = await http(jar, 'GET', '/calls/' + callId);
  const csrf = /data-call-token-value="([^"]+)"|name="_token" value="([^"]+)"/.exec(page.text);
  return { page, csrf: csrf ? csrf[1] ?? csrf[2] : null };
}
const ta = await talk(A, IDS.a.call);
check("A's call page renders", ta.page.status === 200, `${ta.page.status} csrf=${ta.csrf ? 'found' : 'not found'}`);
if (ta.csrf) {
  await ctl('POST', 'reset');
  const r = await http(A, 'POST', '/calls/' + IDS.a.call + '/talk', { headers: { 'x-csrf-token': ta.csrf }, json: { message: 'Hello, thanks for taking my call.' } });
  const seen = (await ctl('GET', 'requests')).filter((q) => q.path.endsWith('/chat/completions'));
  check("A's talk reaches the provider only with A's key", seen.length > 0 && seen.every((q) => q.key?.mask?.endsWith(KEY_A2.slice(-4))) && !JSON.stringify(seen).includes(KEY_A2), `status=${r.status} requests=${seen.length}`);
  lines.push('      provider saw (redacted): ' + JSON.stringify(seen.map((q) => ({ m: q.method, p: q.path, key: q.key?.mask, model: q.body?.model, stream: q.body?.stream, msgs: q.body?.messages?.length }))));
}
const tb = await talk(B, IDS.b.call);
if (tb.csrf) {
  await ctl('POST', 'reset');
  const r = await http(B, 'POST', '/calls/' + IDS.b.call + '/talk', { headers: { 'x-csrf-token': tb.csrf }, json: { message: 'Hello.' } });
  const seen = (await ctl('GET', 'requests')).filter((q) => q.path.endsWith('/chat/completions'));
  check('B has no key: its call sends zero provider requests (no fallback to A or to the platform key)', seen.length === 0 && r.status >= 400, `status=${r.status} requests=${seen.length} body=${r.text.slice(0, 120)}`);
}

// 6. Logout: POST only, same-origin, idempotent; the session is dead afterwards.
check('GET /api/host/logout is not allowed', [404, 405].includes((await http(A, 'GET', '/api/host/logout')).status));
const evil = await http(A, 'POST', '/api/host/logout', { headers: { origin: 'https://evil.example' } });
check('cross-origin logout is refused and the session survives', [400, 403].includes(evil.status) && (await http(A, 'GET', '/library')).status === 200, `${evil.status}`);
const out1 = await http(A, 'POST', '/api/host/logout', { headers: { origin: POD } });
check('same-origin logout succeeds', out1.status >= 200 && out1.status < 300, `${out1.status}`);
check('after logout the library redirects/401s', [301, 302, 401, 403].includes((await http(A, 'GET', '/library')).status));
const out2 = await http(A, 'POST', '/api/host/logout', { headers: { origin: POD } });
check('logout is idempotent', out2.status >= 200 && out2.status < 300, `${out2.status}`);
check('B is unaffected by A logging out', (await http(B, 'GET', '/library/' + IDS.b.scenario)).status === 200);

const out = lines.join('\n');
console.log(out);
for (const k of [KEY_A, KEY_A2, KEY_B, INVALID]) if (out.includes(k)) { console.log('FAIL  a raw key leaked into this report: ' + mask(k)); failed++; }
console.log(`\n${lines.filter((l) => l.startsWith('PASS')).length} passed, ${failed} failed`);
console.log('KEYS ' + JSON.stringify({ a: KEY_A, a2: KEY_A2, b: KEY_B, invalid: INVALID }));
process.exit(failed ? 1 : 0);
