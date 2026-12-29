import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { FetchError } from '../src/safeFetch.mjs';
import { createFreeAuditRoutes, createJobStore } from '../src/routes.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeReport = (url) => ({ overall: 77, grade: 'C', host: new URL(url).hostname, url, finalUrl: url, categories: [], priorityFixes: [], counts: { fail: 0, warn: 0 }, pages: [], notes: [], business: {}, palette: [], startedAt: '2026-01-01T00:00:00Z', durationMs: 5 });
const okRun = async (url, o) => { o.onProgress('Fetching', 0.3); await wait(15); return fakeReport(url); };
async function settled(store, sub, id) { for (let i = 0; i < 200; i++) { const j = store.get(sub, id); if (j && (j.status === 'done' || j.status === 'error')) return j; await wait(10); } throw new Error('never settled'); }

describe('job store', () => {
  let dir;
  before(() => { dir = mkdtempSync(join(tmpdir(), 'fa-')); });
  after(() => rmSync(dir, { recursive: true, force: true }));

  it('runs a job, reports progress and keeps the result', async () => {
    const store = createJobStore({ dir, run: okRun });
    const { id } = store.submit('user_a', 'example.com');
    assert.match(id, /^[a-f0-9]{32}$/);
    const j = await settled(store, 'user_a', id);
    assert.equal(j.status, 'done');
    assert.equal(store.publicView(j).report.overall, 77);
    assert.equal(store.list('user_a')[0].grade, 'C');
  });
  it('shows people only their own audits', async () => {
    const store = createJobStore({ dir, run: okRun });
    const { id } = store.submit('user_a', 'example.com');
    await settled(store, 'user_a', id);
    assert.equal(store.get('user_b', id), null);
    assert.equal(store.list('user_b').length, 0);
    assert.equal(store.remove('user_b', id), false);
  });
  it('survives a restart (finished audits are on disk) and keeps the owner private', async () => {
    const first = createJobStore({ dir, run: okRun });
    const { id } = first.submit('user_c', 'example.org');
    await settled(first, 'user_c', id);
    const second = createJobStore({ dir, run: okRun });
    assert.equal(second.get('user_c', id).status, 'done');
    assert.equal(second.get('user_d', id), null);
    const raw = readFileSync(join(dir, `${id}.json`), 'utf8');
    assert.ok(!raw.includes('user_c'), 'the raw user id is not written to disk');
  });
  it('turns a failure into a plain message and never leaks internals', async () => {
    const boom = createJobStore({ dir, run: async () => { throw new Error('ENOTFOUND /srv/secret/path'); } });
    const a = await settled(boom, 'u', boom.submit('u', 'example.com').id);
    assert.equal(a.status, 'error');
    assert.ok(!/secret/.test(a.error));
    const blocked = createJobStore({ dir, run: async () => { throw new FetchError('BLOCKED_ADDRESS', 'That address is not a public website.'); } });
    assert.equal((await settled(blocked, 'u', blocked.submit('u', 'example.com').id)).error, 'That address is not a public website.');
  });
  it('rejects bad addresses before anything is queued', () => {
    const store = createJobStore({ dir, run: okRun });
    assert.throws(() => store.submit('u', 'localhost'), (e) => e.status === 400);
    assert.throws(() => store.submit('u', 'javascript:alert(1)'), (e) => e.status === 400);
  });
  it('limits audits per hour and audits running at once', () => {
    const slow = createJobStore({ dir, run: () => new Promise(() => {}), perUserActive: 2, perUserPerHour: 5 });
    slow.submit('u', 'a.com'); slow.submit('u', 'b.com');
    assert.throws(() => slow.submit('u', 'c.com'), (e) => e.status === 429 && e.code === 'TOO_MANY_ACTIVE');
    const fast = createJobStore({ dir, run: okRun, perUserPerHour: 2 });
    fast.submit('v', 'a.com'); fast.submit('v', 'b.com');
    assert.throws(() => fast.submit('v', 'c.com'), (e) => e.status === 429 && e.code === 'RATE_LIMIT');
    fast.submit('w', 'a.com'); // someone else is not affected
  });
  it('gives up on a job that never finishes', async () => {
    const store = createJobStore({ dir, run: () => new Promise(() => {}), jobTimeoutMs: 50 });
    const j = await settled(store, 'u', store.submit('u', 'example.com').id);
    assert.equal(j.status, 'error');
    assert.match(j.error, /too long/);
  });
  it('keeps only the newest audits on disk', async () => {
    const small = mkdtempSync(join(tmpdir(), 'fa-keep-'));
    try {
      const store = createJobStore({ dir: small, run: okRun, keep: 2, perUserPerHour: 99, maxRunning: 1 });
      for (let i = 0; i < 4; i++) { const { id } = store.submit('u', `site${i}.com`); await settled(store, 'u', id); await wait(15); }
      assert.ok(readdirSync(small).length <= 2);
    } finally { rmSync(small, { recursive: true, force: true }); }
  });
});

describe('http routes', () => {
  let server; let base; let dir;
  const session = { sub: 'user_http' };
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'fa-http-'));
    const routes = createFreeAuditRoutes({ dir, run: okRun, frameAncestors: "'self' https://smartvid.app" });
    server = http.createServer((req, res) => {
      const s = req.headers['x-test-user'] ? { sub: String(req.headers['x-test-user']) } : session;
      if (!routes.handle(req, res, s)) { res.writeHead(404); res.end('not ours'); }
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

  const post = (body, headers = {}) => fetch(`${base}/_gate/free-audit/api/jobs`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'smartreports', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

  it('serves the page with a strict policy, and the assets', async () => {
    const r = await fetch(`${base}/_gate/free-audit`);
    assert.equal(r.status, 200);
    const csp = r.headers.get('content-security-policy');
    assert.match(csp, /script-src 'self'/);
    assert.match(csp, /frame-ancestors 'self' https:\/\/smartvid\.app/);
    assert.ok(!/unsafe-inline/.test(csp.split(';').find((d) => d.includes('script-src'))));
    assert.match(await r.text(), /standalone\.js/);
    for (const f of ['standalone.js', 'standalone.css', 'nav.js', 'handoff.js', 'studio/index.js', 'studio/audit.js', 'studio/market.js', 'studio/studio.css']) assert.equal((await fetch(`${base}/_gate/free-audit/${f}`)).status, 200, f);
  });
  it('ignores paths that are not its own', async () => {
    assert.equal((await fetch(`${base}/audits`)).status, 404);
    assert.equal((await fetch(`${base}/_gate/free-auditor`)).status, 404);
  });
  it('refuses to start an audit without the page-only header or without JSON', async () => {
    assert.equal((await fetch(`${base}/_gate/free-audit/api/jobs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"url":"example.com"}' })).status, 403);
    assert.equal((await post('url=example.com', { 'content-type': 'application/x-www-form-urlencoded' })).status, 403);
    assert.equal((await fetch(`${base}/_gate/free-audit/api/jobs/${'a'.repeat(32)}`, { method: 'DELETE' })).status, 403);
  });
  it('validates the request body', async () => {
    assert.equal((await post('not json')).status, 400);
    assert.equal((await post({ url: 5 })).status, 400);
    assert.equal((await post({ url: 'localhost' })).status, 400);
    assert.equal((await post('x'.repeat(10_000))).status, 413);
  });
  it('runs an audit end to end over http, and isolates users', async () => {
    const r = await post({ url: 'example.com' });
    assert.equal(r.status, 202);
    const { id } = await r.json();
    let view;
    for (let i = 0; i < 100; i++) { view = await (await fetch(`${base}/_gate/free-audit/api/jobs/${id}`)).json(); if (view.status === 'done') break; await wait(10); }
    assert.equal(view.status, 'done');
    assert.equal(view.report.overall, 77);
    assert.equal((await fetch(`${base}/_gate/free-audit/api/jobs/${id}`, { headers: { 'x-test-user': 'someone_else' } })).status, 404);
    const list = await (await fetch(`${base}/_gate/free-audit/api/jobs`)).json();
    assert.ok(list.jobs.some((j) => j.id === id));
    assert.equal((await fetch(`${base}/_gate/free-audit/api/jobs/${id}`, { method: 'DELETE', headers: { 'x-requested-with': 'smartreports' } })).status, 200);
    assert.equal((await fetch(`${base}/_gate/free-audit/api/jobs/${id}`)).status, 404);
  });
  it('treats odd job ids as not found, never as file paths', async () => {
    for (const bad of ['..%2F..%2Fetc%2Fpasswd', '%2e%2e', 'A'.repeat(32), 'g'.repeat(32), 'a'.repeat(31)]) {
      const r = await fetch(`${base}/_gate/free-audit/api/jobs/${bad}`);
      assert.equal(r.status, 404, bad);
    }
    writeFileSync(join(dir, `${'b'.repeat(32)}.json`), JSON.stringify({ id: 'b'.repeat(32), owner: 'nobody', status: 'done' }));
    assert.equal((await fetch(`${base}/_gate/free-audit/api/jobs/${'b'.repeat(32)}`)).status, 404);
  });
});
