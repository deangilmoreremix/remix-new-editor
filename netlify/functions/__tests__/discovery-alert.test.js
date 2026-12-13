// @vitest-environment node
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SECRET = 's3cret-dispatch-token';
let createBrowserDiscoveryHandler;
let discoveryAlertFor; let announceDiscoveryOutcome;

beforeAll(() => {
  process.env.INTERNAL_FUNCTION_SECRET = SECRET; // read when the worker module loads
  ({ createBrowserDiscoveryHandler } = require('../personalization-browser-discovery.cjs'));
  ({ discoveryAlertFor, announceDiscoveryOutcome } = require('../_shared/discoveryAlert.cjs'));
});

// A tiny fake of the parts of supabase-js the worker and the alert use.
function fakeDb(job, { rpcError = null, rpcThrows = false, jobReadError = null } = {}) {
  const rpc = vi.fn(async () => { if (rpcThrows) throw new Error('network down'); return { error: rpcError }; });
  let reads = 0;
  const from = vi.fn(() => {
    let patch = null; let selecting = false;
    const q = {
      select: () => { selecting = true; return q; },
      update: (p) => { patch = p; return q; },
      eq: () => { if (patch) { Object.assign(job, patch); return Promise.resolve({ error: null }); } return q; },
      // the worker reads the job first; the error is for the alert's own read of the final state (the second read)
      single: async () => { if (!selecting) return { data: null, error: null }; reads += 1; return (jobReadError && reads > 1) ? { data: null, error: jobReadError } : { data: { ...job }, error: null }; },
    };
    return q;
  });
  return { from, rpc, job };
}
const event = (jobId = 'job_12345', over = {}) => ({ httpMethod: 'POST', body: JSON.stringify({ jobId }), ...over, headers: { 'x-internal-service-token': SECRET, authorization: 'Bearer t', ...(over.headers || {}) } });
const deps = (db, over = {}) => ({
  verifySessionToken: async () => ({ userId: 'user_1' }),
  createSsrfGuard: () => ({ validateNavigationTarget: async (u) => ({ url: u }) }),
  getSupabase: () => db,
  loadFastDiscovery: () => ({ runFastDiscovery: async () => ({ fastAssets: [{ id: 'a1' }], needsBrowser: false, result: { providerUsed: 'STATIC', providerAttempts: [], pagesCrawled: 2, rawCandidates: 5, duration: 100, candidates: [], socialProfiles: [] } }) }),
  isBrowserDiscoveryEnabled: () => false,
  ...over,
});
const baseJob = (over = {}) => ({ id: 'job_12345', website_url: 'https://example.com', clerk_user_id: 'user_1', status: 'pending', ...over });

describe('discoveryAlertFor', () => {
  it('a finished job tells the owner, without the website or business name', () => {
    const a = discoveryAlertFor({ status: 'complete', clerk_user_id: 'user_1', website_url: 'https://secret-prospect.example' }, 'job_1');
    expect(a).toMatchObject({ p_owner: 'user_1', p_type: 'finder.discovery.completed', p_category: 'personalization', p_action_url: '/leadfinder', p_resource_type: 'discovery_job', p_resource_id: 'job_1', p_dedupe: 'discovery:job_1', p_priority: 'normal' });
    expect(JSON.stringify(a)).not.toContain('secret-prospect');
  });
  it('a failed job is high priority and NEVER repeats the stored error text (it often contains the prospect\'s address)', () => {
    const leaky = 'Failed to crawl https://prospect.example/about: ECONNRESET for owner@prospect.example (Acme Dental)';
    const a = discoveryAlertFor({ status: 'error', clerk_user_id: 'user_1', error_message: leaky, error_code: 'CRAWL_FAILED' }, 'job_2');
    expect(a).toMatchObject({ p_type: 'finder.discovery.failed', p_priority: 'high', p_dedupe: 'discovery:job_2:failed', p_summary: 'The website could not be scanned. Open Lead Finder to try again.' });
    for (const secret of ['prospect.example', 'owner@', 'Acme', 'ECONNRESET', 'https://']) expect(JSON.stringify(a)).not.toContain(secret);
    expect(discoveryAlertFor({ status: 'error', clerk_user_id: 'user_1', error_message: leaky, error_code: 'SSRF_BLOCKED' }, 'j').p_summary).toBe('That website address cannot be scanned. Open Lead Finder to try again.');
    expect(discoveryAlertFor({ status: 'error', clerk_user_id: 'user_1' }, 'j').p_summary).toBe('The website could not be scanned. Open Lead Finder to try again.');
  });
  it('says nothing for a running job, a signed-out visitor, a missing owner or garbage', () => {
    for (const job of [{ status: 'running', clerk_user_id: 'user_1' }, { status: 'pending', clerk_user_id: 'user_1' }, { status: 'complete', clerk_user_id: 'anon-1.2.3.4' }, { status: 'complete', clerk_user_id: 'anon' }, { status: 'complete', clerk_user_id: '' }, { status: 'complete' }, { status: 'complete', clerk_user_id: 42 }, null, 'x']) {
      expect(discoveryAlertFor(job, 'j')).toBeNull();
    }
  });
});

describe('the worker reports a job once, from its final stored state', () => {
  it('a job that finishes is announced to its owner and the response is unchanged', async () => {
    const db = fakeDb(baseJob());
    const res = await createBrowserDiscoveryHandler(deps(db))(event());
    expect(res.statusCode).toBe(200); expect(JSON.parse(res.body)).toMatchObject({ ok: true, jobId: 'job_12345' });
    expect(db.job.status).toBe('complete');
    expect(db.rpc).toHaveBeenCalledTimes(1);
    expect(db.rpc).toHaveBeenCalledWith('emit_notification_for', expect.objectContaining({ p_owner: 'user_1', p_type: 'finder.discovery.completed', p_dedupe: 'discovery:job_12345' }));
  });
  it('a job that fails is announced as failed', async () => {
    const db = fakeDb(baseJob());
    const d = deps(db, { loadFastDiscovery: () => ({ runFastDiscovery: async () => { throw new Error('crawler crashed'); } }) });
    const res = await createBrowserDiscoveryHandler(d)(event());
    expect(db.job.status).toBe('error'); expect([200, 500]).toContain(res.statusCode);
    expect(db.rpc).toHaveBeenCalledTimes(1);
    expect(db.rpc.mock.calls[0][1]).toMatchObject({ p_type: 'finder.discovery.failed', p_owner: 'user_1', p_dedupe: 'discovery:job_12345:failed' });
  });
  it('a signed-out visitor\'s job is not announced to anyone', async () => {
    const db = fakeDb(baseJob({ clerk_user_id: 'anon-1.2.3.4' }));
    const res = await createBrowserDiscoveryHandler(deps(db, { verifySessionToken: async () => ({ userId: null }) }))(event('job_12345', { headers: { 'x-forwarded-for': '1.2.3.4' } }));
    expect(res.statusCode).toBe(200); expect(db.job.status).toBe('complete'); expect(db.rpc).not.toHaveBeenCalled();
  });
  it('a failing alert never fails the job or changes the response', async () => {
    for (const opts of [{ rpcError: { message: 'permission denied' } }, { rpcThrows: true }, { jobReadError: { message: 'gone' } }]) {
      const db = fakeDb(baseJob(), opts);
      const res = await createBrowserDiscoveryHandler(deps(db))(event());
      expect(res.statusCode).toBe(200); expect(db.job.status).toBe('complete');
    }
  });
  it('requests that are not job outcomes never touch the database', async () => {
    const getSupabase = vi.fn(() => { throw new Error('no database settings'); }); // would break the plain responses if it were called
    const h = createBrowserDiscoveryHandler(deps(null, { getSupabase }));
    expect((await h({ httpMethod: 'OPTIONS', headers: {} })).statusCode).toBe(204);
    expect((await h({ httpMethod: 'GET', headers: {} })).statusCode).toBe(405);
    expect((await h({ httpMethod: 'POST', headers: { 'x-internal-service-token': 'wrong' }, body: '{}' })).statusCode).toBe(401);
    expect((await h({ httpMethod: 'POST', headers: { 'x-internal-service-token': SECRET }, body: '{}' })).statusCode).toBe(400);
    expect(getSupabase).not.toHaveBeenCalled();                                       // none of these responses is a job outcome
  });
});

describe('announceDiscoveryOutcome', () => {
  it('ignores responses that are not outcomes and malformed requests', async () => {
    const db = fakeDb(baseJob({ status: 'complete' }));
    for (const statusCode of [401, 403, 404, 405, 503]) expect(await announceDiscoveryOutcome({ supabase: db, event: event(), response: { statusCode } })).toBe(false);
    expect(await announceDiscoveryOutcome({ supabase: db, event: { body: '{not json' }, response: { statusCode: 200 } })).toBe(false);
    expect(await announceDiscoveryOutcome({ supabase: db, event: event('../../etc'), response: { statusCode: 200 } })).toBe(false);
    expect(await announceDiscoveryOutcome({ event: event(), response: { statusCode: 200 } })).toBe(false);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it('sends when the stored job is finished, and only when it is', async () => {
    const done = fakeDb(baseJob({ status: 'complete' }));
    expect(await announceDiscoveryOutcome({ supabase: done, event: event(), response: { statusCode: 200 } })).toBe(true);
    const running = fakeDb(baseJob({ status: 'running' }));
    expect(await announceDiscoveryOutcome({ supabase: running, event: event(), response: { statusCode: 200 } })).toBe(false);
  });
});
