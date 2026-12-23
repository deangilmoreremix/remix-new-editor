// Manual end-to-end check of the per-person OpenAI key patch (run it after updating upstream, once the patched copy is built).
//
//   cp -r apps/smartreports /tmp/pr-patched && node apps/smartreports-brand/patches/per-person-openai.mjs /tmp/pr-patched
//   rm /tmp/pr-patched/src/instrumentation.ts    # the public-only fetch guard: the stand-in OpenAI server below is on loopback, which the guard rightly refuses
//                                                # (the guard has its own tests in public-only-fetch.test.mjs; this check is only about whose key each call carries)
//   (cd /tmp/pr-patched && npm ci && npm run build)
//   node apps/smartreports-brand/patches/verify-person-key.mjs /tmp/pr-patched
//
// It starts the patched production server behind the real gateway with a stand-in OpenAI server, pushes two people's keys, runs their audits at the
// same time (plus a third person with no key, who also tries to smuggle a key in a header) and reports which key every AI call carried. The pod is
// given its own OPENAI_API_KEY and OPENAI_ORG_ID on purpose: they must never appear. Expected: callsByKey ONE > 0, TWO > 0, POD 0, smuggled 0.
// Uses no real OpenAI account and makes no outside network calls other than whatever the audit itself tries.
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import os from 'node:os';
import { fileURLToPath } from 'node:url';
const B = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PATCHED = path.resolve(process.argv[2] || '');
if (!process.argv[2] || !fs.existsSync(path.join(PATCHED, '.next'))) { console.error('Pass the path to the patched, built copy of apps/smartreports.'); process.exit(2); }
const { createHandler, COOKIE } = await import(`${B}/gateway/gateway.mjs`);
const { signKeyPush, signSession } = await import(`${B}/gateway/ssoToken.mjs`);
const { createKeyStore } = await import(`${B}/free-audit/src/narrate.mjs`);

const SECRET = 'e2e-secret-'.padEnd(48, 'x');
const KEY_ONE = 'sk-person-ONE-key-aaaaaaaaaaaaaaaa';
const KEY_TWO = 'sk-person-TWO-key-bbbbbbbbbbbbbbbb';
const POD_KEY = 'sk-POD-OWN-KEY-must-never-appear-0000';

const listen = (server, port = 0) => new Promise((r) => server.listen(port, '127.0.0.1', () => r(server.address().port)));
const seen = []; // what the stand-in OpenAI saw: { auth, body }
const openai = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    seen.push({ url: req.url, auth: req.headers.authorization || '', body: b.slice(0, 200) });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: 'x', object: 'chat.completion', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify({ business_name: 'Acme', summary: 'stand-in', business_understanding: { true_category: 'Plumber' }, competitor_search_strategy: { search_radius_km: 5, search_queries: ['plumber austin'], non_competitors: 'none' } }) } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
  });
});
const oaPort = await listen(openai);

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-person-key-'));
const upstream = spawn('node_modules/.bin/next', ['start', '-H', '127.0.0.1', '-p', '3011'], {
  cwd: PATCHED,
  env: { ...process.env, NODE_ENV: 'production', PHANTOM_REACH_HOME: home, LLM_PROVIDER: 'openai', OPENAI_BASE_URL: `http://127.0.0.1:${oaPort}/v1`, OPENAI_API_KEY: POD_KEY, OPENAI_ORG_ID: 'org-pod' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let log = ''; upstream.stdout.on('data', (c) => (log += c)); upstream.stderr.on('data', (c) => (log += c));
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:3011/'); if (r.status) break; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 1000)); }

const keys = createKeyStore();
const gw = http.createServer(createHandler({ secret: SECRET, upstream: 'http://127.0.0.1:3011', secureCookies: false, keys }));
const gwPort = await listen(gw);
const t = Math.floor(Date.now() / 1000);

const push = async (sub, key) => {
  const token = signKeyPush({ sub, key, iat: t, exp: t + 60, jti: `k${Math.random()}` }, SECRET);
  const r = await fetch(`http://127.0.0.1:${gwPort}/_gate/key`, { method: 'POST', body: token });
  return r.status;
};
const audit = async (sub, name, extra = {}) => {
  const cookie = `${COOKIE}=${signSession({ sub, exp: t + 600 }, SECRET)}`;
  const r = await fetch(`http://127.0.0.1:${gwPort}/api/audit`, { method: 'POST', headers: { cookie, 'content-type': 'application/json', ...extra }, body: JSON.stringify({ businessName: name, city: 'Austin', state: 'TX' }) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const waitFor = async (fn, ms = 40000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await new Promise((r) => setTimeout(r, 300)); } return false; };

const out = {};
try {
  out.pushOne = await push('person_one', KEY_ONE);
  out.pushTwo = await push('person_two', KEY_TWO);
  // Two audits at the same time, plus a third from someone with no saved key who also tries to smuggle a key in a header.
  const [a1, a2, a3] = await Promise.all([
    audit('person_one', 'Acme One Plumbing'),
    audit('person_two', 'Beta Two Roofing'),
    audit('person_three', 'Gamma Three Dental', { 'x-pr-openai-key': 'sk-smuggled-by-a-browser-0000000000' }),
  ]);
  out.started = [a1.status, a2.status, a3.status];
  await waitFor(() => seen.some((s) => s.auth.includes('ONE')) && seen.some((s) => s.auth.includes('TWO')));
  // Keep watching until the pipelines have been quiet for 30 s, so calls made late in a long audit (after many awaits and timers) are counted too.
  let last = seen.length; let quietSince = Date.now(); const hardStop = Date.now() + 170000;
  while (Date.now() < hardStop && Date.now() - quietSince < 30000) { await new Promise((r) => setTimeout(r, 1000)); if (seen.length !== last) { last = seen.length; quietSince = Date.now(); } }
  out.auths = [...new Set(seen.map((s) => s.auth))];
  out.callsByKey = Object.fromEntries(['ONE', 'TWO', 'POD', 'smuggled'].map((k) => [k, seen.filter((s) => s.auth.includes(k)).length]));
  out.total = seen.length;
} finally {
  gw.close(); upstream.kill('SIGTERM'); openai.close();
}
console.log(JSON.stringify(out, null, 1));
console.log('--- upstream log tail ---');
console.log(log.split('\n').filter((l) => /ai\/openai|orchestrator|Error|error/.test(l)).slice(-12).join('\n'));
const leaked = [KEY_ONE, KEY_TWO, POD_KEY].some((k) => log.includes(k));
console.log('server log contains any key text:', leaked);
fs.rmSync(home, { recursive: true, force: true });
const ok = out.callsByKey.ONE > 0 && out.callsByKey.TWO > 0 && out.callsByKey.POD === 0 && out.callsByKey.smuggled === 0 && !leaked;
console.log(ok ? 'PASS: every AI call used its own person\'s key' : 'FAIL');
process.exit(ok ? 0 : 1);
