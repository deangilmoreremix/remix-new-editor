// src/lib/outreach/campaignStats.js
//
// Campaign numbers from what fetchVideoStats really returns, per prospect: views, plays, completes, ctaClicks, leads and
// progress (the furthest point reached, 0-100). Nothing is estimated: a prospect counts only when the page recorded it.

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// ONE rule for "measured?" and ONE display text for "not measured", shared by the library cards, the totals, the comparison table,
// the prospect rows and (as a blank cell) the CSV. A real 0 is measured and shows as 0; null/undefined/'' (not loaded, failed to
// load, not recorded) is not measured and never turns into 0.
export const NOT_MEASURED = 'Not measured';
export const isMeasured = (v) => v !== null && v !== undefined && v !== '' && typeof v !== 'boolean' && Number.isFinite(Number(v));
export const measuredText = (v) => (isMeasured(v) ? String(v) : NOT_MEASURED);
// With no campaigns at all there is nothing to measure: say so, instead of "Not measured" (which means the numbers of existing
// campaigns could not be loaded). `campaignCount` is how many campaigns exist; a real 0 still shows as 0, and with campaigns present
// (loaded or not) the text is exactly measuredText.
export const NO_CAMPAIGNS = 'No campaigns yet';
export const totalText = (v, campaignCount) => (isMeasured(v) ? String(v) : Number(campaignCount) === 0 ? NO_CAMPAIGNS : NOT_MEASURED);
export const QUARTILES = Object.freeze([25, 50, 75, 100]);

/**
 * @param {object[]} rows  one per prospect (a row without a contactId is a visit nobody was named for)
 * @returns {{ watched:number, views:number, clicks:number, leads:number, finished:number, opened:number,
 *   avgProgress:number, hasProgress:boolean, reach:Record<number, number> }}
 * `reach[25]` is how many prospects got at least 25% of the way through, and so on; `reach[100]` is those who finished.
 */
export function summarizeCampaign(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const named = list.filter((r) => r?.contactId);
  const watched = named.filter((r) => n(r.plays) > 0);
  const reach = Object.fromEntries(QUARTILES.map((q) => [q, named.filter((r) => (q === 100 ? n(r.completes) > 0 || n(r.progress) >= 100 : n(r.progress) >= q || n(r.completes) > 0)).length]));
  const progressOf = (r) => (n(r.completes) > 0 ? 100 : Math.max(0, Math.min(100, n(r.progress))));
  return {
    watched: watched.length,
    views: list.reduce((a, r) => a + n(r?.views), 0),
    clicks: list.reduce((a, r) => a + n(r?.ctaClicks), 0),
    leads: list.reduce((a, r) => a + n(r?.leads), 0),
    finished: reach[100],
    opened: named.filter((r) => n(r.views) > 0).length,
    progressSum: watched.reduce((a, r) => a + progressOf(r), 0), // kept unrounded so campaigns can be combined exactly
    avgProgress: watched.length ? Math.round(watched.reduce((a, r) => a + progressOf(r), 0) / watched.length) : 0,
    hasProgress: named.some((r) => n(r.progress) > 0 || n(r.completes) > 0),
    reach,
  };
}

/** Add several campaigns' summaries together (averages are re-weighted by watchers). */
export function combineSummaries(list) {
  const items = (Array.isArray(list) ? list : []).filter(Boolean);
  const sum = (k) => items.reduce((a, s) => a + n(s[k]), 0);
  const watched = sum('watched');
  return {
    watched, views: sum('views'), clicks: sum('clicks'), leads: sum('leads'), finished: sum('finished'), opened: sum('opened'),
    progressSum: sum('progressSum'),
    avgProgress: watched ? Math.round(sum('progressSum') / watched) : 0,
    hasProgress: items.some((s) => s.hasProgress),
    reach: Object.fromEntries(QUARTILES.map((q) => [q, items.reduce((a, s) => a + n(s.reach?.[q]), 0)])),
  };
}

/** summarizeCampaign for stats that actually loaded; null ("not measured") when they did not load or the load failed. A loaded empty list is a real zero. */
export const summarizeLoaded = (rows) => (Array.isArray(rows) ? summarizeCampaign(rows) : null);

/**
 * combineSummaries over only the campaigns that were measured (null entries are skipped, never counted as zero), plus how many that was.
 * With no measured campaign every number is null.
 * @param {(object|null)[]} list  summarizeLoaded outputs
 */
export function combineMeasured(list) {
  const all = Array.isArray(list) ? list : [];
  const items = all.filter(Boolean);
  const out = { ...combineSummaries(items), measuredCampaigns: items.length, totalCampaigns: all.length };
  if (items.length) return out;
  return { ...out, watched: null, views: null, clicks: null, leads: null, finished: null, opened: null, progressSum: null, avgProgress: null, hasProgress: false, reach: null };
}
