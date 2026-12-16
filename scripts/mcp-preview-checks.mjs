#!/usr/bin/env node
// No-spend, no-key checks for a deployed SmartVid MCP gateway (a Netlify deploy preview or production).
//
//   node scripts/mcp-preview-checks.mjs --url https://deploy-preview-355--smartvideo2.netlify.app
//   npm run mcp:preview-checks -- --url https://<host> [--json]
//
// Every request is one the gateway must refuse: no key, a malformed key, a well-formed but unknown key, a spoofed identity header,
// the wrong HTTP method, an oversized body, an SSRF-shaped upload. Nothing is created, generated or spent, and no real key is read,
// sent or printed. Exits non-zero if any check gets an unexpected answer (including any 5xx).
//
// What this does NOT prove: a real key, the upstream poll verb, estimates, uploads, tab control, entitlement or revocation, spend paths.
// Those need a real key; use scripts/mcp-smoke.mjs for them.

const FAKE_KEY = `sv_live_${'a'.repeat(40)}`; // well-formed, never issued
const JSON_HEADERS = { 'content-type': 'application/json' };
const MCP_HEADERS = { ...JSON_HEADERS, accept: 'application/json, text/event-stream' };
const TOOLS_LIST = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
const bearer = (k) => ({ authorization: `Bearer ${k}` });

/** @typedef {{ name: string, method: string, path: string, headers?: Record<string,string>, body?: string, expect: number[], bodyIncludes?: string, info?: boolean }} Check */

/** @returns {Check[]} */
export function buildChecks() {
  const keyMsg = 'MCP key';
  return [
    { name: 'gateway /balance, no key', method: 'GET', path: '/api/mcp-gateway/balance', expect: [401], bodyIncludes: keyMsg },
    { name: 'gateway /balance, malformed key', method: 'GET', path: '/api/mcp-gateway/balance', headers: bearer('not-a-key'), expect: [401], bodyIncludes: keyMsg },
    { name: 'gateway /balance, unknown well-formed key', method: 'GET', path: '/api/mcp-gateway/balance', headers: bearer(FAKE_KEY), expect: [401], bodyIncludes: keyMsg },
    { name: 'gateway /balance, spoofed identity headers, no key', method: 'GET', path: '/api/mcp-gateway/balance', headers: { 'x-user-key': 'user_victim', 'x-clerk-user-id': 'user_victim', 'x-user-id': 'user_victim' }, expect: [401], bodyIncludes: keyMsg },
    { name: 'gateway /upload private-address URL (SSRF), unknown key', method: 'POST', path: '/api/mcp-gateway/upload', headers: { ...JSON_HEADERS, ...bearer(FAKE_KEY) }, body: JSON.stringify({ source_url: 'http://169.254.169.254/latest/meta-data/' }), expect: [401] },
    { name: 'gateway /generate 1.2 MB body, unknown key', method: 'POST', path: '/api/mcp-gateway/generate', headers: { ...JSON_HEADERS, ...bearer(FAKE_KEY) }, body: 'x'.repeat(1_200_000), expect: [401, 413] },
    { name: 'gateway /bridge/sessions, no key', method: 'GET', path: '/api/mcp-gateway/bridge/sessions', expect: [401], bodyIncludes: keyMsg },
    { name: 'hosted /api/mcp tools/list, no key', method: 'POST', path: '/api/mcp', headers: MCP_HEADERS, body: TOOLS_LIST, expect: [401], bodyIncludes: '-32001' },
    { name: 'hosted /api/mcp tools/list, unknown key', method: 'POST', path: '/api/mcp', headers: { ...MCP_HEADERS, ...bearer(FAKE_KEY) }, body: TOOLS_LIST, expect: [401], bodyIncludes: '-32001' },
    { name: 'hosted /api/mcp GET (POST only)', method: 'GET', path: '/api/mcp', expect: [405] },
    { name: '/api/mcp-keys, no sign-in', method: 'GET', path: '/api/mcp-keys', expect: [401] },
    { name: '/api/mcp-bridge, no sign-in', method: 'POST', path: '/api/mcp-bridge', headers: JSON_HEADERS, body: '{}', expect: [401] },
    { name: 'app front page still loads', method: 'GET', path: '/', expect: [200] },
    // CORS is reported, and only fails on the dangerous combination (any origin allowed together with credentials) or a 5xx.
    { name: 'CORS preflight, gateway', method: 'OPTIONS', path: '/api/mcp-gateway/balance', headers: { origin: 'https://evil.example', 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' }, expect: [200, 204, 401, 403, 404, 405], info: true },
    { name: 'CORS preflight, hosted /api/mcp', method: 'OPTIONS', path: '/api/mcp', headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type' }, expect: [200, 204, 401, 403, 404, 405], info: true },
  ];
}

const snippet = (s, n = 90) => String(s ?? '').replace(/\s+/g, ' ').slice(0, n);

/**
 * @param {{ baseUrl: string, fetchImpl?: typeof fetch, timeoutMs?: number }} o
 * @returns {Promise<{ ok: boolean, results: Array<{ name: string, expected: string, actual: string, pass: boolean, note: string }> }>}
 */
export async function runChecks({ baseUrl, fetchImpl = fetch, timeoutMs = 40_000 }) {
  const base = String(baseUrl).replace(/\/+$/, '');
  const results = [];
  for (const c of buildChecks()) {
    let status = 0; let text = ''; let headers = new Headers();
    try {
      const res = await fetchImpl(`${base}${c.path}`, { method: c.method, headers: c.headers, body: c.body, signal: AbortSignal.timeout(timeoutMs) });
      status = res.status; headers = res.headers; text = await res.text();
    } catch (err) {
      results.push({ name: c.name, expected: c.expect.join('/'), actual: 'no answer', pass: false, note: snippet(err?.message) });
      continue;
    }
    let pass = c.expect.includes(status) && status < 500;
    let note = snippet(text);
    if (pass && c.bodyIncludes && !text.includes(c.bodyIncludes)) { pass = false; note = `answer lacks "${c.bodyIncludes}": ${note}`; }
    if (c.info) {
      const origin = headers.get('access-control-allow-origin');
      const creds = headers.get('access-control-allow-credentials');
      note = `allow-origin=${origin ?? 'none'} allow-credentials=${creds ?? 'none'} allow-methods=${headers.get('access-control-allow-methods') ?? 'none'}`;
      if (origin === '*' && String(creds).toLowerCase() === 'true') { pass = false; note = `any origin allowed WITH credentials: ${note}`; }
    }
    results.push({ name: c.name, expected: c.expect.join('/'), actual: String(status), pass, note });
  }
  return { ok: results.every((r) => r.pass), results };
}

function parseArgs(argv) {
  const out = { url: '', json: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--url') out.url = argv[++i] || '';
    else if (argv[i] === '--json') out.json = true;
  }
  return out;
}

async function main() {
  const { url, json } = parseArgs(process.argv.slice(2));
  if (!/^https:\/\/[^/\s]+/.test(url)) {
    console.error('Usage: node scripts/mcp-preview-checks.mjs --url https://<host> [--json]\n(an https address of the deploy; no key is needed or read)');
    process.exit(2);
  }
  const { ok, results } = await runChecks({ baseUrl: url });
  if (json) console.log(JSON.stringify({ url, ok, results }, null, 2));
  else {
    const w = Math.max(...results.map((r) => r.name.length));
    for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name.padEnd(w)}  expected ${r.expected.padEnd(7)} got ${r.actual.padEnd(9)} ${r.note}`);
    console.log(`\n${results.filter((r) => r.pass).length}/${results.length} as expected. No key was sent or read.`);
  }
  process.exit(ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main();
