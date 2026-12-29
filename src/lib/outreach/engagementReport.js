// src/lib/outreach/engagementReport.js
//
// The Outreach engagement report (checklist section 19): per-prospect numbers inside a date range, filters, campaign comparison,
// thumbnail comparison and a CSV export. Pure functions over what the page really recorded (video_contact_engagement,
// video_thumbnail_performance and the existing per-campaign summaries). Nothing is estimated: a rate is shown only when its
// denominator is real, a comparison names a leader only when every side has a sample worth comparing, and the score is the existing
// rule-based follow-up score with its reasons (no probabilities).
import { scoreProspect } from './followUp.js';
import { csvCell } from './email.js';
import { NOT_MEASURED, isMeasured, measuredText } from './campaignStats.js';

/** Fewer prospects or clicks than this is too small to name a winner. */
export const MIN_SAMPLE = 10;
const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
/** A number that may be missing: null/undefined/non-numeric stays null ("not measured"); a real 0 stays 0. */
const m = (v) => (isMeasured(v) ? Number(v) : null);
const pct = (num, den) => (m(num) !== null && m(den) !== null && den > 0 ? Math.round((num / den) * 1000) / 10 : null);

/** Display text for a count: a missing value is "Not measured" everywhere (never "-", never 0); a real 0 shows as 0. (The `short` argument is kept for old callers and ignored.) */
export { NOT_MEASURED };
export const countText = (v) => measuredText(v);
/** "50% (1 of 2)"; a rate with no denominator shows "— (0 of 0)" (never 0%); an unknown count shows "Not measured". */
export function rateText(percent, num, den) {
  if (m(num) === null || m(den) === null) return NOT_MEASURED;
  return percent === null || percent === undefined ? `— (${num} of ${den})` : `${percent}% (${num} of ${den})`;
}
export const LEGEND = '"Not measured" means the report has no data for that number (not recorded, not loaded, or this report does not track it); in the CSV export that is a blank cell. 0 means it was measured and nothing happened. Button clicks are clicks, not bookings: a booking exists only when a booking confirmation was recorded. Not tracked in this report: form starts, video replies and landing-page A/B results.';

export const RANGES = Object.freeze([['7d', 'Last 7 days', 7], ['30d', 'Last 30 days', 30], ['90d', 'Last 90 days', 90], ['all', 'All time', 400]]);

/** Inclusive UTC day range for a preset. "all" reaches back 400 days (the limit the existing analytics range also uses). */
export function rangeFor(id, now = new Date()) {
  const days = (RANGES.find((r) => r[0] === id) || RANGES[1])[2];
  const day = (d) => d.toISOString().slice(0, 10);
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return { from: day(new Date(today.getTime() - (days - 1) * 86400000)), to: day(today) };
}

/** RPC rows (snake_case) to the shape the studio uses. A row with no contact id is a visit nobody was named for. */
export function mapEngagement(data) {
  if (!Array.isArray(data)) return [];
  return data.map((r) => {
    const mp = m(r.max_progress);
    return {
      contactId: r.contact_id || null,
      sessions: m(r.sessions), uniqueViewers: m(r.unique_viewers), returningSessions: m(r.returning_sessions),
      plays: m(r.plays), pauses: m(r.pauses), replays: m(r.replays), completes: m(r.completes),
      ctaClicks: m(r.cta_clicks), leads: m(r.leads), thumbnailClicks: m(r.thumbnail_clicks),
      progress: mp === null ? null : Math.max(0, Math.min(100, Math.round(mp))), watchSeconds: m(r.watch_seconds) === null ? null : Math.max(0, Math.round(n(r.watch_seconds))),
      lastSeen: r.last_seen || null,
    };
  });
}

/** null (function not installed / not loaded) stays null so it is never read as "no clicks". */
export function mapThumbnails(data) {
  if (!Array.isArray(data)) return null;
  return data.map((r) => ({
    variant: String(r.variant || ''), clicks: n(r.clicks), played: n(r.played), completed: n(r.completed),
    ctaSessions: n(r.cta_sessions), avgProgress: Math.round(n(r.avg_progress)),
  }));
}

/**
 * One report row per named prospect: the recorded numbers, the rule-based score and its reasons.
 * @param {object[]} engagement  mapEngagement output
 * @param {{ contactId:string, name?:string }[]} links  the campaign's prospects (names stay with their contact)
 * @param {Record<string, {company?:string, email?:string}>} [contacts]  by contact id, for the business filter and the export
 */
export function reportRows(engagement, links, contacts = {}, { now = Date.now() } = {}) {
  const byId = new Map((engagement || []).filter((e) => e.contactId).map((e) => [e.contactId, e]));
  return (links || []).map((l) => {
    const e = byId.get(l.contactId) || {};
    const c = (Object.prototype.hasOwnProperty.call(contacts || {}, l.contactId) && contacts[l.contactId]) || {}; // own keys only: an id like "constructor" is not a contact
    const has = byId.has(l.contactId);
    // A loaded report with no row for a prospect means no session was recorded in the range: a real 0. A column the row left out stays null.
    const f = (k) => (has ? m(e[k]) : 0);
    const { score, reasons } = scoreProspect({ views: n(e.sessions), plays: n(e.plays), completes: n(e.completes), ctaClicks: n(e.ctaClicks), leads: n(e.leads), progress: n(e.progress), lastSeen: e.lastSeen }, { now });
    // Plays with 0 recorded watch seconds means the player sent no timing: not measured, not "watched for 0 seconds".
    const watch = f('watchSeconds') === 0 && n(e.plays) > 0 ? null : f('watchSeconds');
    return {
      contactId: l.contactId, name: l.name || '', business: c.company || l.company || '', email: c.email || l.email || '', hasData: has,
      sessions: f('sessions'), uniqueViewers: f('uniqueViewers'), returningSessions: f('returningSessions'),
      plays: f('plays'), pauses: f('pauses'), replays: f('replays'), completes: f('completes'),
      ctaClicks: f('ctaClicks'), leads: f('leads'), thumbnailClicks: f('thumbnailClicks'),
      progress: f('progress'), watchSeconds: watch, lastSeen: e.lastSeen || '', score, reasons,
    };
  });
}

/** Business and prospect filter (case-insensitive text over name, business and email) and an "only active" switch. */
export function filterReport(rows, { query = '', onlyActive = false } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return (rows || []).filter((r) => (!q || [r.name, r.business, r.email].some((s) => String(s || '').toLowerCase().includes(q))) && (!onlyActive || n(r.sessions) > 0 || n(r.thumbnailClicks) > 0));
}

/** Totals over the rows shown, so an export and the screen agree. */
export function reportTotals(rows) {
  const list = rows || [];
  // A total is null (not measured) when no row has that number; otherwise it sums the measured ones.
  // A prospect with no row at all is a real 0 (the report loaded and found nothing), but only counts as "measured" when no prospect has data
  // (an empty report is a measured 0); otherwise a column nobody reported stays null.
  const withData = list.filter((r) => r.hasData !== false);
  const measured = (k) => (withData.length ? withData.some((r) => m(r[k]) !== null) : true);
  const sum = (k) => (measured(k) ? list.reduce((a, r) => a + n(r[k]), 0) : null);
  const countWhere = (k) => (measured(k) ? list.filter((r) => n(r[k]) > 0).length : null);
  const opened = countWhere('sessions');
  const watched = countWhere('plays');
  const leadProspects = countWhere('leads');
  return {
    prospects: list.length, opened, watched, finished: countWhere('completes'),
    thumbnailClicks: sum('thumbnailClicks'), pauses: sum('pauses'), replays: sum('replays'), ctaClicks: sum('ctaClicks'), leads: sum('leads'),
    watchSeconds: sum('watchSeconds'),
    uniqueViewers: sum('uniqueViewers'), // per prospect: one viewer who opened two prospects' links counts in both
    watchedRate: pct(watched, opened), leadRate: pct(leadProspects, opened), leadProspects,
  };
}

/**
 * The campaigns the report compares, from the saved campaign rows and the stats loaded so far (`stats[id]`, undefined or null when
 * not loaded or the load failed). A campaign whose stats are not loaded gets `summary: null` ("not measured"); an empty LOADED list is a
 * real zero and is summarised as one. `summarize` is the studio's own per-campaign summary.
 */
export function campaignsForReport(rows, stats, summarize) {
  return (rows || []).map((r) => ({ id: r.id, name: r.campaign?.name || r.title || r.id, contacts: n(r.campaign?.contacts), summary: Array.isArray(stats?.[r.id]) ? summarize(stats[r.id]) : null }));
}

/**
 * Side-by-side campaigns. A campaign's rates use its own prospects as the denominator. `leader` (highest watched rate) is named only
 * when at least two campaigns each have MIN_SAMPLE opened prospects; otherwise `note` says why there is no winner.
 * @param {{ id:string, name:string, contacts?:number, summary:object }[]} items  summary is campaignStats.summarizeCampaign output
 */
export function compareCampaigns(items) {
  // A campaign whose numbers were not loaded (no summary) stays in the table as "not measured"; it is never summarised as zeros.
  const rows = (items || []).filter((i) => i && (i.id !== undefined || i.summary)).map((i) => {
    const s = i.summary;
    if (!s) {
      return {
        id: i.id, name: i.name || i.id, contacts: n(i.contacts), measured: false, opened: null, watched: null, finished: null, clicks: null, leads: null,
        avgProgress: null, openRate: null, watchedRate: null, finishedRate: null, clickRate: null, leadRate: null,
      };
    }
    return {
      measured: true,
      id: i.id, name: i.name || i.id, contacts: n(i.contacts), opened: n(s.opened), watched: n(s.watched), finished: n(s.finished), clicks: n(s.clicks), leads: n(s.leads),
      avgProgress: n(s.avgProgress), openRate: pct(s.opened, i.contacts), watchedRate: pct(s.watched, s.opened), finishedRate: pct(s.finished, s.watched), clickRate: pct(s.clicks, s.opened), leadRate: pct(s.leads, s.opened),
    };
  });
  const enough = rows.filter((r) => r.opened >= MIN_SAMPLE && r.watchedRate !== null);
  const leader = enough.length >= 2 ? [...enough].sort((a, b) => b.watchedRate - a.watchedRate)[0].id : null;
  const note = rows.filter((r) => r.measured).length < 2 ? 'Pick at least two campaigns to compare.' : leader ? '' : `A winner is named only when two campaigns each have ${MIN_SAMPLE} or more prospects who opened their page.`;
  return { rows, leader, note };
}

/** Thumbnail designs side by side. Same rule: a leader only when two designs each have MIN_SAMPLE clicks. */
export function compareThumbnails(perf) {
  const rows = (perf || []).map((p) => ({ ...p, playedRate: pct(p.played, p.clicks), finishedRate: pct(p.completed, p.played), ctaRate: pct(p.ctaSessions, p.clicks) }));
  const enough = rows.filter((r) => r.clicks >= MIN_SAMPLE);
  const leader = enough.length >= 2 ? [...enough].sort((a, b) => b.playedRate - a.playedRate)[0].variant : null;
  const note = !rows.length ? 'No thumbnail clicks recorded yet (this is a measured 0). New emails and embeds carry a tag that records the click when the page opens.' : leader ? '' : `A winner is named only when two designs each have ${MIN_SAMPLE} or more clicks.`;
  return { rows, leader, note };
}

export const REPORT_HEADERS = ['Prospect', 'Business', 'Sessions', 'Unique viewers', 'Returning sessions', 'Plays', 'Pauses', 'Replays', 'Finished', 'Furthest point %', 'Watch seconds (blank = not measured)', 'Thumbnail clicks', 'Button clicks (not bookings)', 'Form submissions', 'Score', 'Why', 'Last activity'];

/**
 * CSV of the rows on screen. A number that is not measured is a BLANK cell (never 0, never the words "Not measured": numeric columns stay
 * numeric for spreadsheets); a measured zero is the digit 0. Cells that start with = + - @ are neutralised, so a spreadsheet never runs a prospect's name as a formula. */
export function reportCsv(rows) {
  const lines = [REPORT_HEADERS.map(csvCell).join(',')];
  for (const r of rows || []) {
    lines.push([r.name, r.business, r.sessions, r.uniqueViewers, r.returningSessions, r.plays, r.pauses, r.replays, r.completes, r.progress, r.watchSeconds, r.thumbnailClicks, r.ctaClicks, r.leads, r.score, (r.reasons || []).join('; '), r.lastSeen].map(csvCell).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}
