// apps/video-outreach/src/lib/outreach/research/client.js
//
// The browser side of the SAME discovery service the personalization modal uses (/api/personalization/discover-assets). No second backend.
// Start a job, read its status, cancel it. Polling backs off, never invents a percentage (progress is only the page count the service reports),
// and a lost connection is reported as "can be resumed", not as a failure, because the job may still be running.
import { normalizeBeam, normalizeEnrichment, mergeProfiles, hostOf, safeUrl } from './profile.js';

export const ENDPOINT = '/api/personalization/discover-assets';
export const POLL_STEPS_MS = Object.freeze([1000, 2000, 4000, 6000, 8000, 10000]);
export const MAX_WAIT_MS = 6 * 60 * 1000;
export const MAX_NETWORK_ERRORS = 4;

/** Service status -> the studio's research status. */
export const STATUS_MAP = Object.freeze({ pending: 'queued', queued: 'queued', running: 'running', processing: 'running', complete: 'complete', completed: 'complete', error: 'failed', failed: 'failed', cancelled: 'cancelled', canceled: 'cancelled' });

const fail = (status, error, extra = {}) => ({ ok: false, status, error, ...extra });

export function createResearchClient({ fetchImpl = globalThis.fetch?.bind(globalThis), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => Date.now(), base = ENDPOINT } = {}) {
  const json = async (res) => { try { return await res.json(); } catch { return {}; } };

  /** Begin (or reuse) a job. `jobId` makes a repeated start idempotent on the service side. */
  async function start({ website, depth = 'quick', maxPages, categories, profileSections, includeAssets, cacheReuse, jobId, signal }) {
    let res;
    try {
      res = await fetchImpl(base, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, signal,
        body: JSON.stringify({ websiteUrl: website, depth, ...(maxPages ? { maxPages } : {}), ...(categories?.length ? { categories } : {}), ...(profileSections?.length ? { profileSections } : {}), ...(includeAssets === false ? { includeAssets: false } : {}), ...(cacheReuse === false ? { cacheReuse: false } : {}), ...(jobId ? { jobId } : {}) }) });
    } catch (e) { return fail(0, e?.name === 'AbortError' ? 'cancelled' : 'could not reach the research service', { retryable: e?.name !== 'AbortError' }); }
    const body = await json(res);
    if (res.status === 429) return fail(429, 'too many requests, try again shortly', { retryable: true, retryAfter: Number(res.headers?.get?.('Retry-After')) || 60 });
    if (res.status === 503) return fail(503, body?.error || 'the research service is busy', { retryable: true, retryAfter: Number(res.headers?.get?.('Retry-After')) || 60 });
    if (!res.ok) return fail(res.status, body?.error || 'the research request was refused', { retryable: res.status >= 500 });
    return { ok: true, jobId: body.jobId || jobId || '', cached: !!body.cached, immediate: body.cached || body.status === 'complete' ? body : null, providerUsed: body.providerUsed || null };
  }

  async function status(jobId, { signal } = {}) {
    let res;
    try { res = await fetchImpl(`${base}/status?jobId=${encodeURIComponent(jobId)}`, { headers: { Accept: 'application/json' }, signal }); }
    catch (e) { return fail(0, e?.name === 'AbortError' ? 'cancelled' : 'network', { network: e?.name !== 'AbortError' }); }
    if (res.status === 404) return fail(404, 'the research job was not found (it may have expired)', { gone: true });
    const body = await json(res);
    if (!res.ok) return fail(res.status, body?.error || 'status unavailable', { network: res.status >= 500 });
    // A job the user stopped is saved as an error with the code CANCELLED: it is a stop, not a failure.
    const mapped = String(body.errorCode || '') === 'CANCELLED' ? 'cancelled' : STATUS_MAP[String(body.status || '').toLowerCase()] || 'running';
    return { ok: true, status: mapped, pagesCrawled: Number(body.pagesCrawled) || 0, providers: body.providerAttempts || [], body };
  }

  /** Ask the service to stop a job. Returns whether it accepted. A job that cannot be reached is still marked cancelled locally by the caller. */
  async function cancel(jobId) {
    try { const res = await fetchImpl(`${base}/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ jobId }) }); return { ok: res.ok, status: res.status }; }
    catch { return { ok: false, status: 0 }; }
  }

  /**
   * Follow a job to the end. Calls onUpdate({status, pagesCrawled}) as it goes. Resolves { state:'complete'|'failed'|'cancelled'|'resumable', ... }.
   * It gives up waiting after MAX_WAIT_MS or repeated network errors and returns 'resumable' (the job is not abandoned).
   */
  async function follow(jobId, { onUpdate, signal, startedAt = now() } = {}) {
    let step = 0; let netErrors = 0;
    for (;;) {
      if (signal?.aborted) return { state: 'cancelled' };
      const s = await status(jobId, { signal });
      if (s.ok) {
        netErrors = 0;
        onUpdate?.({ status: s.status, pagesCrawled: s.pagesCrawled });
        if (s.status === 'complete') return { state: 'complete', body: s.body, providers: s.providers };
        if (s.status === 'failed') return { state: 'failed', error: s.body?.errorMessage || 'the research job failed', body: s.body };
        if (s.status === 'cancelled') return { state: 'cancelled' };
      } else if (s.gone) return { state: 'failed', error: s.error };
      else if (s.error === 'cancelled') return { state: 'cancelled' };
      else if (s.network && ++netErrors >= MAX_NETWORK_ERRORS) return { state: 'resumable', error: 'lost contact with the research service' };
      else if (!s.network) return { state: 'failed', error: s.error };
      if (now() - startedAt > MAX_WAIT_MS) return { state: 'resumable', error: 'still running after the wait limit' };
      await sleep(POLL_STEPS_MS[Math.min(step++, POLL_STEPS_MS.length - 1)]);
    }
  }

  /**
   * The existing quick enrichment route (emails, phones, social pages, addresses, which pages were read). Best effort: any failure returns null and the
   * research carries on without it. Same route and rules as the personalization modal; nothing new on the server.
   */
  async function enrich(website, { signal } = {}) {
    try {
      const res = await fetchImpl('/api/personalization/enrich-business', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, signal, body: JSON.stringify({ websiteUrl: website }) });
      if (!res.ok) return null;
      const body = await json(res); const row = Array.isArray(body?.results) ? body.results.find((x) => x?.ok && x.enrichment) : null;
      return row ? normalizeEnrichment({ website, ...row.enrichment }) : null;
    } catch { return null; }
  }

  /**
   * The existing website finder (a free check that a guessed page really belongs to the business). Returns { website, confidence, evidence } or null when it
   * found nothing or failed. The caller must show it to the user: a guess is never written to a contact by itself.
   */
  async function resolveWebsite({ name, city = '', email = '' } = {}, { signal } = {}) {
    if (!String(name || '').trim()) return null;
    try {
      const res = await fetchImpl('/api/personalization/resolve-website', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, signal, body: JSON.stringify({ name: String(name).slice(0, 200), ...(city ? { city: String(city).slice(0, 120) } : {}), ...(email ? { email: String(email).slice(0, 200) } : {}) }) });
      if (!res.ok) return null;
      const body = await json(res); const site = safeUrl(body?.website);
      return body?.ok && site ? { website: site, confidence: Number.isFinite(body.confidence) ? body.confidence : null, evidence: (Array.isArray(body.evidence) ? body.evidence : [body.evidence]).filter(Boolean).map((e) => String(e).slice(0, 160)).slice(0, 4) } : null;
    } catch { return null; }
  }

  return { start, status, cancel, follow, enrich, resolveWebsite };
}

/**
 * The service's answer -> a profile. If a deeper scan was asked for but the service only ran its quick engine (the route falls back silently when
 * the worker is not configured), the result says so instead of being presented as a deep scan.
 */
export function resultToProfile(body, { website, depth = 'quick', quick = null } = {}) {
  const result = body?.result || body || {};
  const beam = normalizeBeam({ ...result, pagesCrawled: result.pagesCrawled ?? body?.pagesCrawled }, { website });
  const providers = body?.providerAttempts || result?.providerAttempts || [];
  const ranDeep = providers.includes('scrapling_beam') || result?.provider_used === 'scrapling_beam' || result?.providerUsed === 'scrapling_beam';
  const profile = quick ? mergeProfiles(quick, beam) : beam;
  const degraded = depth !== 'quick' && !ranDeep ? 'The deep scan was not available, so the quick scan was used instead.' : '';
  return { profile, degraded, providers };
}

export { normalizeEnrichment, hostOf };
