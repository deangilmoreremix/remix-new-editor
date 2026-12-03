/**
 * One owner alert for a website-discovery job (Lead Finder / Asset Finder), raised on the SERVER, so it exists even when the person
 * closed the tab while the job ran (and reaches their phone when push is on).
 *
 * The worker has many places where a job turns 'complete' or 'error'. Rather than touch each one, the handler is wrapped and this
 * runs once afterwards: it reads the job's FINAL stored state, so it only ever reports what was really saved.
 *
 *   - only a real account is told: jobs by signed-out visitors are owned by `anon-<ip>` / `anon`, which match no person
 *   - one alert per job (dedupe key `discovery:<jobId>`), so a repeated dispatch updates it instead of adding another
 *   - no website address and no business name in the message (push text can appear on a lock screen): a failure uses a fixed
 *     sentence, never the stored error text, which often contains the address
 *   - never throws and never changes the worker's response: a failed alert must not fail a finished job
 */
const JOB_ID = /^[A-Za-z0-9_-]{6,64}$/;

const clip = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n); // for log lines only

/** The notification for a finished job row, or null when nothing should be sent. */
function discoveryAlertFor(job, jobId) {
  if (!job || typeof job !== 'object') return null;
  const owner = typeof job.clerk_user_id === 'string' ? job.clerk_user_id : '';
  if (!owner || owner === 'anon' || owner.startsWith('anon-')) return null;
  const base = { p_owner: owner, p_category: 'personalization', p_action_url: '/leadfinder', p_resource_type: 'discovery_job', p_resource_id: String(jobId), p_metrics: {}, p_expires_at: null };
  if (job.status === 'complete') {
    return { ...base, p_type: 'finder.discovery.completed', p_title: 'Website discovery finished', p_summary: 'Your assets are ready. Open Lead Finder to review them.', p_priority: 'normal', p_dedupe: `discovery:${jobId}` };
  }
  if (job.status === 'error') {
    // The stored error text is NOT used: crawl errors routinely contain the prospect's web address ("Failed to crawl https://..."), and
    // push text can appear on a lock screen. The reason is one of a few fixed sentences chosen from the error code instead.
    const why = job.error_code === 'SSRF_BLOCKED' ? 'That website address cannot be scanned.' : 'The website could not be scanned.';
    return { ...base, p_type: 'finder.discovery.failed', p_title: 'Website discovery did not finish', p_summary: `${why} Open Lead Finder to try again.`, p_priority: 'high', p_dedupe: `discovery:${jobId}:failed` };
  }
  return null; // still running / pending: not an outcome
}

/**
 * Reads the job's final state and raises the alert. `event` is the dispatch request, `response` what the worker is about to return.
 * Pass the client (`supabase`) or a function that returns it (`getSupabase`).
 * Resolves to true when an alert was sent. Always resolves.
 */
async function announceDiscoveryOutcome({ supabase, getSupabase, event, response }) {
  try {
    if (!event || (!supabase && typeof getSupabase !== 'function')) return false;
    const status = Number(response && response.statusCode);
    if (![200, 400, 500].includes(status)) return false; // auth failures, bad requests and missing jobs are not job outcomes
    let jobId = '';
    try { jobId = String(JSON.parse(event.body || '{}').jobId || ''); } catch { return false; }
    if (!JOB_ID.test(jobId)) return false;
    const db = supabase || getSupabase(); // fetched only now: with no database settings this must not break the plain responses
    const { data: job, error } = await db.from('lead_finder_discovery_jobs').select('status, clerk_user_id, error_code').eq('id', jobId).single();
    if (error || !job) return false;
    const args = discoveryAlertFor(job, jobId);
    if (!args) return false;
    const { error: rpcError } = await db.rpc('emit_notification_for', args);
    if (rpcError) { console.warn('[discovery-alert] not sent:', clip(rpcError.message, 80)); return false; }
    return true;
  } catch (err) {
    console.warn('[discovery-alert] not sent:', clip(err && err.message, 80));
    return false;
  }
}

module.exports = { discoveryAlertFor, announceDiscoveryOutcome };
