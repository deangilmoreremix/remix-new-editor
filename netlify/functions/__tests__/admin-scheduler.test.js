// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { handle, handler, adminIds, deriveAlerts, deriveUsage, MAX_WORKER_RUNS_PER_MONTH, RPC_TIMEOUT_MS } from '../admin-scheduler.js';

const env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'service-secret', ADMIN_CLERK_USER_IDS: ' user_admin , user_two ' };
const NOW = new Date('2026-12-30T12:00:00Z');
const ago = (s) => new Date(NOW.getTime() - s * 1000).toISOString();

const overview = (o = {}) => ({
  scheduler: { paused: false, paused_reason: null, paused_by: null, legacy_netlify_worker_enabled: false },
  worker: { cron_job_active: true, last_run_at: ago(30), last_ok_run_at: ago(30), last_error_at: null, last_error: null, runs_24h: 40, errors_24h: 0, stopped_early_24h: 0, runs_30d: 900 },
  queue: { total: 20, due_now: 0, overdue_5m: 0, oldest_due_seconds: null, stuck: 0, outcome_unknown: 0, authorization_required: 0, failed_24h: 0 },
  owners: { with_pending: 3, max_pending: 12 },
  errors_24h: [], keys: { stored: 2, revoked: 0 }, media: { objects: 4, bytes: 5_242_880 },
  ...o,
});
const merge = (base, over) => {
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...base[k], ...v } : v;
  return out;
};
const ov = (over = {}) => merge(overview(), over);

// An RPC fake keyed by function name.
function dbFetch(replies = {}) {
  return vi.fn(async (url, init) => {
    const name = String(url).split('/rpc/')[1];
    const r = replies[name] ?? { ok: true, body: name === 'scheduler_admin_recent_problems' ? [] : overview() };
    return { ok: r.ok !== false, status: r.status || 200, json: async () => r.body };
  });
}
const call = (over = {}, deps = {}) => handle({ method: 'GET', userId: 'user_admin', ...over }, { env, fetchImpl: dbFetch(), now: NOW, ...deps });
const post = (body, deps = {}) => call({ method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }, deps);

describe('admin-scheduler: who may use it', () => {
  it('only a listed admin gets the report; everyone else gets the same 403', async () => {
    expect((await call()).statusCode).toBe(200);
    expect((await call({ userId: 'user_two' })).statusCode).toBe(200);
    const nobody = await call({ userId: 'user_other' });
    const empty = await call({}, { env: { ...env, ADMIN_CLERK_USER_IDS: '' } });
    const unset = await call({}, { env: { ...env, ADMIN_CLERK_USER_IDS: undefined } });
    const noUser = await call({ userId: '' });
    for (const r of [nobody, empty, unset, noUser]) expect(r.statusCode).toBe(403);
    expect(nobody.body).toBe(empty.body);
    expect(adminIds({ ADMIN_CLERK_USER_IDS: 'a, ,b' })).toEqual(['a', 'b']);
  });
  it('does not touch the database for a non-admin, on read or on write', async () => {
    const f = dbFetch();
    await call({ userId: 'user_other' }, { fetchImpl: f });
    await call({ userId: 'user_other', method: 'POST', body: JSON.stringify({ action: 'pause', reason: 'because' }) }, { fetchImpl: f });
    expect(f).not.toHaveBeenCalled();
  });
  it('405 for other methods, 503 without Supabase config', async () => {
    expect((await call({ method: 'DELETE' })).statusCode).toBe(405);
    expect((await call({ method: 'PUT' })).statusCode).toBe(405);
    expect((await call({}, { env: { ADMIN_CLERK_USER_IDS: 'user_admin' } })).statusCode).toBe(503);
  });
  it('the exported handler is wrapped in sign-in checking (no token, no data)', async () => {
    const res = await handler({ httpMethod: 'GET', headers: {}, queryStringParameters: {} }, {});
    expect(res.statusCode).toBe(401);
  });
});

describe('admin-scheduler: the report', () => {
  it('returns the overview, the recent problems, alerts and usage from the two report functions', async () => {
    const f = dbFetch({ scheduler_admin_recent_problems: { body: [{ id: 'a', status: 'failed' }] } });
    const res = await call({}, { fetchImpl: f });
    const body = JSON.parse(res.body);
    expect(body).toMatchObject({ ok: true, problems: [{ id: 'a', status: 'failed' }], overview: { queue: { total: 20 } }, usage: { worker_runs_30d: 900 } });
    expect(Array.isArray(body.alerts)).toBe(true);
    const names = f.mock.calls.map((c) => String(c[0]).split('/rpc/')[1]).sort();
    expect(names).toEqual(['scheduler_admin_overview', 'scheduler_admin_recent_problems']);
    expect(res.headers['Cache-Control']).toBe('no-store');
  });
  it('talks to the database with the service key only, never anything from the browser', async () => {
    const f = dbFetch();
    await call({}, { fetchImpl: f });
    for (const [, init] of f.mock.calls) {
      expect(init.headers.Authorization).toBe('Bearer service-secret');
      expect(init.headers.apikey).toBe('service-secret');
    }
  });
  it('a failing database gives a plain 502 with no detail', async () => {
    const res = await call({}, { fetchImpl: dbFetch({ scheduler_admin_overview: { ok: false, status: 500, body: { message: 'password for service-secret failed' } } }) });
    expect(res.statusCode).toBe(502);
    expect(res.body).not.toContain('service-secret');
    expect(JSON.parse(res.body)).toMatchObject({ ok: false, error: 'report_failed' });
  });
  it('a malformed report is a 502, not a crash', async () => {
    const res = await call({}, { fetchImpl: dbFetch({ scheduler_admin_overview: { body: null } }) });
    expect(res.statusCode).toBe(502);
  });
});

describe('admin-scheduler: pause and resume', () => {
  it('pause sends who and why to the logged database function', async () => {
    const f = dbFetch({ admin_set_scheduler_paused: { body: { paused: true } } });
    const res = await post({ action: 'pause', reason: '  MuAPI outage  ' }, { fetchImpl: f });
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ ok: true, scheduler: { paused: true } });
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toContain('/rpc/admin_set_scheduler_paused');
    expect(JSON.parse(init.body)).toEqual({ p_admin: 'user_admin', p_paused: true, p_reason: 'MuAPI outage' });
  });
  it('the admin is the verified user, never a name from the request', async () => {
    const f = dbFetch({ admin_set_scheduler_paused: { body: { paused: true } } });
    await post({ action: 'pause', reason: 'incident', admin: 'someone_else', p_admin: 'someone_else' }, { fetchImpl: f });
    expect(JSON.parse(f.mock.calls[0][1].body).p_admin).toBe('user_admin');
  });
  it('resume needs no reason', async () => {
    const f = dbFetch({ admin_set_scheduler_paused: { body: { paused: false } } });
    const res = await post({ action: 'resume' }, { fetchImpl: f });
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ p_admin: 'user_admin', p_paused: false, p_reason: null });
  });
  it('pausing without a real reason is refused before the database is called', async () => {
    const f = dbFetch();
    for (const reason of [undefined, '', '  ', 'x', 5]) {
      const res = await post({ action: 'pause', reason }, { fetchImpl: f });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toBe('reason_required');
    }
    expect(f).not.toHaveBeenCalled();
  });
  it('only pause and resume exist: any other action, including a retry, is refused', async () => {
    const f = dbFetch();
    for (const action of ['retry', 'retry_unknown', 'resolve', 'publish_now', 'cancel', 'delete', '', undefined, 7]) {
      const res = await post({ action, id: 'x' }, { fetchImpl: f });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).error).toBe('bad_action');
    }
    expect(f).not.toHaveBeenCalled();
  });
  it('rejects a body that is not a small JSON object', async () => {
    const f = dbFetch();
    for (const body of ['not json', '[1]', '"pause"', 'x'.repeat(3000)]) {
      expect((await post(body, { fetchImpl: f })).statusCode).toBe(400);
    }
    expect(f).not.toHaveBeenCalled();
  });
  it('a refusal by the database (old scheduler still on) is shown plainly as a 409', async () => {
    const f = dbFetch({ admin_set_scheduler_paused: { ok: false, status: 400, body: { message: 'The old Netlify scheduler is still enabled. Turn it off first.' } } });
    const res = await post({ action: 'resume' }, { fetchImpl: f });
    expect(res.statusCode).toBe(409);
    expect(JSON.parse(res.body)).toMatchObject({ error: 'refused', message: expect.stringContaining('still enabled') });
  });
  it('any other database failure is a plain 502', async () => {
    const f = dbFetch({ admin_set_scheduler_paused: { ok: false, status: 500, body: { message: 'secret detail' } } });
    const res = await post({ action: 'resume' }, { fetchImpl: f });
    expect(res.statusCode).toBe(502);
    expect(res.body).not.toContain('secret detail');
  });
});

describe('admin-scheduler: a database that does not answer', () => {
  const timeout = () => Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
  it('every database call carries a deadline', async () => {
    const f = dbFetch();
    await call({}, { fetchImpl: f });
    await post({ action: 'resume' }, { fetchImpl: f });
    expect(f.mock.calls.length).toBeGreaterThan(0);
    for (const [, init] of f.mock.calls) expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(RPC_TIMEOUT_MS).toBe(10_000);
  });
  it('a timed-out report is a JSON 504, not a hung request', async () => {
    const res = await call({}, { fetchImpl: vi.fn(async () => { throw timeout(); }) });
    expect(res.statusCode).toBe(504);
    expect(JSON.parse(res.body)).toMatchObject({ ok: false, error: 'gateway_timeout' });
  });
  it('a timed-out pause tells the admin to refresh to see whether it happened', async () => {
    const res = await post({ action: 'pause', reason: 'incident' }, { fetchImpl: vi.fn(async () => { throw timeout(); }) });
    expect(res.statusCode).toBe(504);
    expect(JSON.parse(res.body).message).toContain('Refresh');
  });
  it('an aborted call is treated the same way', async () => {
    const res = await call({}, { fetchImpl: vi.fn(async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); }) });
    expect(res.statusCode).toBe(504);
  });
});

describe('deriveAlerts', () => {
  const ids = (o) => deriveAlerts(ov(o), NOW).map((a) => a.id);
  it('a healthy queue has no alerts', () => {
    expect(ids({})).toEqual([]);
  });
  it('flags a paused scheduler with who and why', () => {
    const a = deriveAlerts(ov({ scheduler: { paused: true, paused_by: 'user_admin', paused_reason: 'MuAPI outage' } }), NOW);
    expect(a[0]).toMatchObject({ id: 'paused', level: 'warning' });
    expect(a[0].message).toContain('user_admin');
    expect(a[0].message).toContain('MuAPI outage');
  });
  it('two workers is critical and listed first', () => {
    const a = deriveAlerts(ov({ scheduler: { legacy_netlify_worker_enabled: true }, queue: { stuck: 2 } }), NOW);
    expect(a[0]).toMatchObject({ id: 'two_workers', level: 'critical' });
    expect(a.map((x) => x.id)).toContain('stuck');
  });
  it('overdue posts with a silent worker are critical; with a recent run they are not', () => {
    expect(ids({ queue: { oldest_due_seconds: 900, overdue_5m: 3, due_now: 3 }, worker: { last_run_at: ago(3600) } })).toContain('worker_silent');
    expect(ids({ queue: { oldest_due_seconds: 900, overdue_5m: 3, due_now: 3 }, worker: { last_run_at: null } })).toContain('worker_silent');
    expect(ids({ queue: { oldest_due_seconds: 900, overdue_5m: 3, due_now: 3 }, worker: { last_run_at: ago(20) } })).not.toContain('worker_silent');
  });
  it('overdue posts are not an alert while the scheduler is paused (that is already the alert)', () => {
    const list = ids({ scheduler: { paused: true }, queue: { oldest_due_seconds: 9000, due_now: 5 }, worker: { last_run_at: null } });
    expect(list).toEqual(['paused']);
  });
  it('an inactive cron job with due posts is critical', () => {
    expect(ids({ queue: { due_now: 2 }, worker: { cron_job_active: false } })).toContain('cron_inactive');
    expect(ids({ queue: { due_now: 0 }, worker: { cron_job_active: false } })).not.toContain('cron_inactive');
  });
  it('unknown outcomes say nothing here re-sends them', () => {
    const a = deriveAlerts(ov({ queue: { outcome_unknown: 2 } }), NOW).find((x) => x.id === 'outcome_unknown');
    expect(a.level).toBe('warning');
    expect(a.message).toContain('nothing here re-sends');
  });
  it('worker errors, many failures, early stops, reconnects and a near-cap owner are reported', () => {
    const list = ids({ worker: { errors_24h: 2, last_error: 'run_failed', stopped_early_24h: 1 }, queue: { failed_24h: 10, authorization_required: 3 }, owners: { max_pending: 95 } });
    expect(list).toEqual(expect.arrayContaining(['worker_errors', 'many_failures', 'stopped_early', 'reconnect', 'near_cap']));
  });
  it('is ordered critical, warning, info', () => {
    const a = deriveAlerts(ov({ scheduler: { legacy_netlify_worker_enabled: true, paused: true }, queue: { authorization_required: 1, stuck: 1 } }), NOW);
    const levels = a.map((x) => x.level);
    expect([...levels].sort((x, y) => ({ critical: 0, warning: 1, info: 2 }[x] - { critical: 0, warning: 1, info: 2 }[y]))).toEqual(levels);
  });
  it('survives an empty or missing overview', () => {
    expect(deriveAlerts(null, NOW)).toEqual([]);
    expect(deriveAlerts({}, NOW)).toEqual([]);
  });
});

describe('deriveUsage', () => {
  it('reports runs, the monthly ceiling and storage in megabytes', () => {
    expect(deriveUsage(overview())).toEqual({ worker_runs_30d: 900, worker_runs_max_per_month: MAX_WORKER_RUNS_PER_MONTH, media_objects: 4, media_megabytes: 5 });
    expect(MAX_WORKER_RUNS_PER_MONTH).toBe(43_200);
  });
  it('storage is unknown (null), not zero, when the database could not read it', () => {
    expect(deriveUsage({ media: { objects: null, bytes: null } })).toMatchObject({ media_objects: null, media_megabytes: null });
    expect(deriveUsage(undefined)).toMatchObject({ worker_runs_30d: 0 });
  });
});
