/**
 * Netlify function: admin-scheduler (signed-in admins only)
 *
 *   GET  /api/admin/scheduler
 *        → 200 { ok: true, overview, problems, alerts, usage }   (queue health, worker runs, stuck and failed work)
 *   POST /api/admin/scheduler  { action: 'pause', reason: '...' }   → 200 { ok: true, scheduler }
 *   POST /api/admin/scheduler  { action: 'resume' }                  → 200 { ok: true, scheduler }
 *   → 400 bad request · 401 no/invalid session · 403 not an admin · 405 · 409 refused by the database · 502 · 503 not configured · 504 no answer within 10 s
 *
 * Closed by default, exactly like admin-onboarding-funnel: the verified Clerk user id must be listed in ADMIN_CLERK_USER_IDS (comma
 * separated). A missing or empty list, or an id that is not on it, gets the same 403.
 *
 * What an administrator can do is deliberately small: look, pause, resume. There is no action here that retries, re-sends, edits or
 * resolves a customer's post (an interrupted post whose outcome is unknown is only ever resolved by its owner, after checking the
 * platform), and nothing returned contains a customer's MuAPI key. The database functions behind this are service-role only and are
 * called with the service key; every pause and resume is written to scheduler_admin_log with who and why.
 */
import { withClerkAuth } from './_shared/clerkAuth.js';

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(body),
});
const fail = (statusCode, error, message) => json(statusCode, { ok: false, error, message });

export const adminIds = (env) => String(env.ADMIN_CLERK_USER_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);

const MAX_BODY_BYTES = 2_000;
export const RPC_TIMEOUT_MS = 10_000;
const OVERDUE_SECONDS = 300;
// pg_cron wakes the worker once a minute, only when there is work; this is the most it can run in a 30-day month.
export const MAX_WORKER_RUNS_PER_MONTH = 43_200;
const PENDING_CAP = 100;

function config(env) {
  const url = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY || '';
  return url && key ? { url, key } : null;
}

const isTimeout = (err) => err?.name === 'TimeoutError' || err?.name === 'AbortError';

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * What needs a person's attention, most serious first. Pure: it reads only the overview the database returned.
 * level: 'critical' (posts are not going out or two workers could publish), 'warning', 'info'.
 */
export function deriveAlerts(overview, now = new Date()) {
  const alerts = [];
  const add = (id, level, message) => alerts.push({ id, level, message });
  if (!overview || typeof overview !== 'object') return alerts;
  const sch = overview.scheduler || {};
  const wk = overview.worker || {};
  const q = overview.queue || {};
  const owners = overview.owners || {};

  const lastRun = wk.last_run_at ? new Date(wk.last_run_at).getTime() : null;
  const sinceRun = lastRun === null || Number.isNaN(lastRun) ? null : (now.getTime() - lastRun) / 1000;

  if (wk.cron_job_active === true && sch.legacy_netlify_worker_enabled === true) {
    add('two_workers', 'critical', 'The new scheduler is active while the old Netlify scheduler is still enabled. Turn the old one off so only one worker can publish.');
  }
  if (!sch.paused && num(q.due_now) > 0 && wk.cron_job_active === false) {
    add('cron_inactive', 'critical', 'Posts are due but the scheduler cron job is not active, so nothing will be published.');
  }
  if (!sch.paused && num(q.oldest_due_seconds) > OVERDUE_SECONDS && (sinceRun === null || sinceRun > OVERDUE_SECONDS)) {
    add('worker_silent', 'critical', `Posts are ${Math.round(num(q.oldest_due_seconds) / 60)} minutes overdue and the worker has not run in the last 5 minutes. Check the worker function and its secret.`);
  }
  if (sch.paused) {
    add('paused', 'warning', `Scheduled publishing is paused${sch.paused_by ? ` by ${sch.paused_by}` : ''}${sch.paused_reason ? `: ${sch.paused_reason}` : ''}. Posts stay queued until it is resumed.`);
  }
  if (num(q.stuck) > 0) {
    add('stuck', 'warning', `${q.stuck} post${num(q.stuck) === 1 ? ' is' : 's are'} stuck: a lease ran out, or MuAPI has not answered for 30 minutes. The worker settles these on its next run.`);
  }
  if (num(q.outcome_unknown) > 0) {
    add('outcome_unknown', 'warning', `${q.outcome_unknown} post${num(q.outcome_unknown) === 1 ? ' has' : 's have'} an unknown outcome. Only their owners can mark them, after checking the platform; nothing here re-sends them.`);
  }
  if (num(wk.errors_24h) > 0) {
    add('worker_errors', 'warning', `${wk.errors_24h} worker run${num(wk.errors_24h) === 1 ? '' : 's'} failed in the last day${wk.last_error ? ` (last: ${wk.last_error})` : ''}.`);
  }
  if (num(q.failed_24h) >= 10) {
    add('many_failures', 'warning', `${q.failed_24h} posts failed in the last day. Check the error codes below.`);
  }
  if (num(wk.stopped_early_24h) > 0) {
    add('stopped_early', 'info', `${wk.stopped_early_24h} run${num(wk.stopped_early_24h) === 1 ? '' : 's'} stopped before finishing the queue (time budget or provider limits). A growing backlog means more work than one run can do.`);
  }
  if (num(q.authorization_required) > 0) {
    add('reconnect', 'info', `${q.authorization_required} post${num(q.authorization_required) === 1 ? ' is' : 's are'} waiting for their owner to reconnect.`);
  }
  if (num(owners.max_pending) >= PENDING_CAP * 0.9) {
    add('near_cap', 'info', `One customer has ${owners.max_pending} unsent posts, close to the limit of ${PENDING_CAP}.`);
  }
  const order = { critical: 0, warning: 1, info: 2 };
  return alerts.sort((a, b) => order[a.level] - order[b.level]);
}

/** Rough infrastructure and storage figures from what the database reported. */
export function deriveUsage(overview) {
  const wk = overview?.worker || {};
  const media = overview?.media || {};
  const bytes = num(media.bytes);
  return {
    worker_runs_30d: num(wk.runs_30d),
    worker_runs_max_per_month: MAX_WORKER_RUNS_PER_MONTH,
    media_objects: media.objects === null || media.objects === undefined ? null : num(media.objects),
    media_megabytes: media.bytes === null || media.bytes === undefined ? null : Math.round((bytes / 1_048_576) * 10) / 10,
  };
}

async function rpc(cfg, fetchImpl, name, body = {}) {
  const res = await fetchImpl(`${cfg.url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
  });
  if (!res.ok) {
    // The database refused on purpose (for example: resuming while the old scheduler is on): pass its plain reason back.
    let message = '';
    try { message = String((await res.json())?.message || ''); } catch { message = ''; }
    const err = new Error(`HTTP ${res.status}`);
    err.status = res.status;
    err.db = message;
    throw err;
  }
  return res.json();
}

function parseBody(raw) {
  if (raw === undefined || raw === null || raw === '') return {};
  if (String(raw).length > MAX_BODY_BYTES) return null;
  try {
    const v = JSON.parse(String(raw));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

export async function handle({ method = 'GET', userId = '', body = '' } = {}, { env = process.env, fetchImpl = fetch, now = new Date() } = {}) {
  if (method !== 'GET' && method !== 'POST') return fail(405, 'method_not_allowed', 'Use GET or POST');
  const admins = adminIds(env);
  if (!userId || !admins.includes(userId)) return fail(403, 'forbidden', 'Not available');
  const cfg = config(env);
  if (!cfg) return fail(503, 'not_configured', 'Not configured');

  if (method === 'POST') {
    const b = parseBody(body);
    if (!b) return fail(400, 'bad_request', 'Send a small JSON object');
    if (b.action !== 'pause' && b.action !== 'resume') return fail(400, 'bad_action', 'The action must be pause or resume');
    const reason = typeof b.reason === 'string' ? b.reason.trim().slice(0, 300) : '';
    if (b.action === 'pause' && reason.length < 3) return fail(400, 'reason_required', 'Say why you are pausing publishing');
    try {
      const scheduler = await rpc(cfg, fetchImpl, 'admin_set_scheduler_paused', {
        p_admin: userId, p_paused: b.action === 'pause', p_reason: b.action === 'pause' ? reason : null,
      });
      return json(200, { ok: true, scheduler });
    } catch (err) {
      if (isTimeout(err)) return fail(504, 'gateway_timeout', 'The database did not answer in time. Refresh to see whether the change was made.');
      if (err?.status === 400 && err.db) return fail(409, 'refused', err.db.slice(0, 300));
      console.error('[admin-scheduler] change failed:', err?.message);
      return fail(502, 'change_failed', 'Could not change the scheduler');
    }
  }

  try {
    const [overview, problems] = await Promise.all([
      rpc(cfg, fetchImpl, 'scheduler_admin_overview'),
      rpc(cfg, fetchImpl, 'scheduler_admin_recent_problems', { p_limit: 25 }),
    ]);
    if (!overview || typeof overview !== 'object') return fail(502, 'report_failed', 'Could not build the report');
    return json(200, { ok: true, overview, problems: Array.isArray(problems) ? problems : [], alerts: deriveAlerts(overview, now), usage: deriveUsage(overview) });
  } catch (err) {
    if (isTimeout(err)) return fail(504, 'gateway_timeout', 'The database did not answer in time. Try again.');
    console.error('[admin-scheduler] report failed:', err?.message);
    return fail(502, 'report_failed', 'Could not build the report');
  }
}

export const handler = withClerkAuth(async (event) => handle({
  method: event.httpMethod,
  userId: event.auth?.userId || '',
  body: event.body || '',
}));
