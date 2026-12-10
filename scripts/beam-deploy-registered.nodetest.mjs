import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { envFileToArgs, parseArgs, parseBeamUrl, register, waitHealthy } from './beam-deploy-registered.mjs';

const URL1 = 'https://81a9a233-0a2d-4834-acd6-58ed6bae5ce9-8000.app.beam.cloud';

describe('parseBeamUrl', () => {
  it('finds the address for the requested port in beam output', () => {
    const out = `Image ready\n◆ Exposed endpoints\n\n        Port 8000: ${URL1}\n\nNext steps\n├── beam logs --stub-id x`;
    assert.equal(parseBeamUrl(out, 8000), URL1);
    assert.equal(parseBeamUrl(out, 3001), null);
    assert.equal(parseBeamUrl('Port 8000: https://evil.example.com', 8000), null);
    assert.equal(parseBeamUrl('', 8000), null);
  });
});

describe('envFileToArgs', () => {
  it('turns KEY=VALUE lines into --env pairs, skipping comments and blanks', () => {
    const args = envFileToArgs('# comment\n\nA=1\nexport B="two words"\nC=x=y\nbad line\n1X=no\n');
    assert.deepEqual(args, ['--env', 'A=1', '--env', 'B=two words', '--env', 'C=x=y']);
  });
});

describe('parseArgs', () => {
  it('splits own options from beam options', () => {
    const o = parseArgs(['--name', 'opengrab-worker', '--port', '8000', '--cwd', 'x', '--env-file', 'e', '--', '--dockerfile', 'D', '--cpu', '1']);
    assert.equal(o.name, 'opengrab-worker'); assert.equal(o.envFile, 'e'); assert.deepEqual(o.beamArgs, ['--dockerfile', 'D', '--cpu', '1']);
  });
  it('accepts --skip-health and --dry-run', () => {
    const o = parseArgs(['--name', 'a', '--port', '1', '--skip-health', '--dry-run']);
    assert.equal(o.skipHealth, true); assert.equal(o.dryRun, true);
  });
  it('rejects missing or odd input', () => {
    assert.throws(() => parseArgs(['--port', '8000']), /--name/);
    assert.throws(() => parseArgs(['--name', 'Bad Name', '--port', '8000']), /--name/);
    assert.throws(() => parseArgs(['--name', 'a', '--port', 'x']), /--port/);
    assert.throws(() => parseArgs(['--name', 'a', '--port', '1', '--wat']), /unknown option/);
  });
});

describe('waitHealthy', () => {
  it('retries until the service answers', async () => {
    let n = 0;
    await waitHealthy(URL1, { fetchImpl: async () => { n += 1; if (n < 3) throw new Error('not yet'); return { ok: true }; }, intervalMs: 1, sleep: async () => {} });
    assert.equal(n, 3);
  });
  it('gives up with the last reason', async () => {
    await assert.rejects(waitHealthy(URL1, { fetchImpl: async () => ({ ok: false, status: 502 }), timeoutMs: 5, intervalMs: 10, sleep: async () => {} }), /HTTP 502/);
  });
});

describe('register', () => {
  const ok = (rows) => async () => ({ ok: true, json: async () => rows });
  it('upserts the row with the service key and checks it stuck', async () => {
    let seen;
    const r = await register({ supabaseUrl: 'https://x.supabase.co/', serviceKey: 'svc', name: 'opengrab-worker', url: URL1, fetchImpl: async (u, init) => { seen = { u, init }; return ok([{ name: 'opengrab-worker', url: URL1 }])(); } });
    assert.equal(r.url, URL1);
    assert.equal(seen.u, 'https://x.supabase.co/rest/v1/service_endpoints');
    assert.equal(seen.init.headers.apikey, 'svc');
    assert.match(seen.init.headers.Prefer, /merge-duplicates/);
    assert.equal(JSON.parse(seen.init.body).name, 'opengrab-worker');
  });
  it('refuses a bad name or a non-Beam address, and reports failures', async () => {
    const base = { supabaseUrl: 'https://x.supabase.co', serviceKey: 'k', fetchImpl: ok([]) };
    await assert.rejects(register({ ...base, name: 'Bad', url: URL1 }), /bad service name/);
    await assert.rejects(register({ ...base, name: 'a', url: 'https://evil.com' }), /not a Beam address/);
    await assert.rejects(register({ ...base, name: 'a', url: URL1, fetchImpl: async () => ({ ok: false, status: 401 }) }), /HTTP 401/);
    await assert.rejects(register({ ...base, name: 'a', url: URL1 }), /did not stick/);
  });
});
