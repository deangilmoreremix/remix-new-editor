/**
 * Discovery modes and the real limits behind them (VP-002). Pure: no network, storage or React.
 *
 * Quick / Deep / Complete are three page and picture budgets for the SAME worker call (`depth: 'complete_profile'`, the only depth
 * that returns business facts, see useBusinessDiscovery). A mode is offered only as far as the server's configured limits allow:
 *
 *   route  app/api/personalization/discover-assets/route.ts   maxPages 1..50, maxAssets 6..200 (it clamps what it is sent)
 *   worker services/scrapling-worker/app.py DEPTH_MAX_PAGES   complete_profile 40 (deep 24, quick 50); schemas.py max_assets <= 500
 *
 * so the ceilings are the smaller of the two (40 pages, 200 pictures). `clampLimits` never returns more than that, and
 * `modeLimits` says when a mode had to be reduced. Keep SERVER_LIMITS in step with those two files (a unit test pins it).
 */

export const DISCOVERY_SERVER_LIMITS = Object.freeze({ maxPages: 40, maxAssets: 200, minPages: 1, minAssets: 6 });

/** `id` is the scope kept on the saved profile (DISCOVERY_SCOPES in businessProfile.js). */
export const DISCOVERY_MODES = Object.freeze([
  Object.freeze({ id: 'quick', label: 'Quick', maxPages: 4, maxAssets: 40, blurb: 'A fast look at the main pages.' }),
  Object.freeze({ id: 'deep', label: 'Deep', maxPages: 15, maxAssets: 100, blurb: 'Reads up to 15 pages and 100 pictures.' }),
  Object.freeze({ id: 'complete_profile', label: 'Complete', maxPages: 30, maxAssets: 200, blurb: 'Reads up to 30 pages and 200 pictures. Takes longest.' }),
]);

const int = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : NaN);

/** A page and picture budget forced inside the server's limits. */
export function clampLimits({ maxPages, maxAssets } = {}, limits = DISCOVERY_SERVER_LIMITS) {
  const p = int(maxPages); const a = int(maxAssets);
  return {
    maxPages: Number.isNaN(p) ? limits.maxPages : Math.max(limits.minPages, Math.min(limits.maxPages, p)),
    maxAssets: Number.isNaN(a) ? limits.maxAssets : Math.max(limits.minAssets, Math.min(limits.maxAssets, a)),
  };
}

export const modeOf = (id) => DISCOVERY_MODES.find((m) => m.id === id) || DISCOVERY_MODES[0];

/** The budget of one mode after clamping, with `reduced` true when the server could not give the whole mode. */
export function modeLimits(id, limits = DISCOVERY_SERVER_LIMITS) {
  const m = modeOf(id);
  const c = clampLimits(m, limits);
  return { ...c, reduced: c.maxPages !== m.maxPages || c.maxAssets !== m.maxAssets };
}

/** The modes the picker offers, each with the limits it will really use. A mode whose budget the server cannot give is cut down, never raised. */
export function availableModes(limits = DISCOVERY_SERVER_LIMITS) {
  return DISCOVERY_MODES.map((m) => ({ ...m, ...modeLimits(m.id, limits) }));
}

/** The body sent to the discovery route: the address, the one depth that returns business facts, and the clamped budget. Nothing else. */
export function discoveryBody(websiteUrl, modeId, limits = DISCOVERY_SERVER_LIMITS) {
  const { maxPages, maxAssets } = modeLimits(modeId, limits);
  return { websiteUrl, depth: 'complete_profile', maxPages, maxAssets };
}

// ---------------------------------------------------------------------------------------------------------------
// the visible states of one discovery

export const DISCOVERY_PHASES = Object.freeze(['idle', 'validating', 'checking_cache', 'starting', 'discovering', 'partial', 'completed', 'failed', 'canceling', 'canceled']);
export const ACTIVE_PHASES = Object.freeze(['validating', 'checking_cache', 'starting', 'discovering', 'partial', 'canceling']);
export const TERMINAL_PHASES = Object.freeze(['completed', 'failed', 'canceled']);
export const PHASE_LABEL = Object.freeze({
  idle: 'Ready', validating: 'Checking the address', checking_cache: 'Looking for a saved read', starting: 'Starting the read', discovering: 'Reading your website',
  partial: 'Reading your website (first results are in)', completed: 'Finished', failed: 'Could not finish', canceling: 'Stopping', canceled: 'Stopped',
});

/** Is this server job answer the one the owner cancelled? (the cancel route closes the job as an error with this code) */
export const isCancelledJob = (job) => !!job && (job.errorCode === 'CANCELLED' || job.error_code === 'CANCELLED');

/** Pages read and pictures found so far from one job answer (status route or cancel route). `null` for a count the answer does not carry. */
export function progressOf(job) {
  const t = job && typeof job.telemetry === 'object' && job.telemetry ? job.telemetry : {};
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);
  const partial = Array.isArray(job?.partialAssets) ? job.partialAssets : null;
  const done = Array.isArray(job?.result?.discoveredAssets) ? job.result.discoveredAssets : null;
  return {
    pagesDone: n(t.pagesCompleted) ?? n(job?.pagesCrawled) ?? n(t.pagesCrawled),
    pagesFound: n(t.pagesDiscovered),
    assets: (done || partial) ? (done || partial).length : null,
    sharedCrawl: !!(job?.sharedCrawl || t.sharedCrawl),
  };
}
