// src/lib/outreach/engagementReport.js
//
// The Outreach engagement report (checklist section 19): per-prospect numbers inside a date range, filters, campaign comparison,
// thumbnail comparison and a CSV export. Pure functions over what the page really recorded (video_contact_engagement,
// video_thumbnail_performance and the existing per-campaign summaries). Nothing is estimated: a rate is shown only when its
// denominator is real, a comparison names a leader only when every side has a sample worth comparing, and the score is the existing
// rule-based follow-up score with its reasons (no probabilities).
import { scoreProspect } from './followUp.js';
import { csvCell } from './email.js';

/** Fewer prospects or clicks than this is too small to name a winner. */
export const MIN_SAMPLE = 10;
const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pct = (num, den) => (den > 0 ? Math.round((num / den) * 1000) / 10 : null);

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
  return (Array.isArray(data) ? data : []).map((r) => ({
    contactId: r.contact_id || null,
    sessions: n(r.sessions), uniqueViewers: n(r.unique_viewers), returningSessions: n(r.returning_sessions),
    plays: n(r.plays), pauses: n(r.pauses), replays: n(r.replays), completes: n(r.completes),
    ctaClicks: n(r.cta_clicks), leads: n(r.leads), thumbnailClicks: n(r.thumbnail_clicks),
    progress: Math.max(0, Math.min(100, Math.round(n(r.max_progress)))), watchSeconds: Math.max(0, Math.round(n(r.watch_seconds))),
    lastSeen: r.last_seen || null,
  }));
}

export function mapThumbnails(data) {
  return (Array.isArray(data) ? data : []).map((r) => ({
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
    const c = contacts[l.contactId] || {};
    const { score, reasons } = scoreProspect({ views: e.sessions, plays: e.plays, completes: e.completes, ctaClicks: e.ctaClicks, leads: e.leads, progress: e.progress, lastSeen: e.lastSeen }, { now });
    return {
      contactId: l.contactId, name: l.name || '', business: c.company || l.company || '', email: c.email || l.email || '',
      sessions: n(e.sessions), uniqueViewers: n(e.uniqueViewers), returningSessions: n(e.returningSessions),
      plays: n(e.plays), pauses: n(e.pauses), replays: n(e.replays), completes: n(e.completes),
      ctaClicks: n(e.ctaClicks), leads: n(e.leads), thumbnailClicks: n(e.thumbnailClicks),
      progress: n(e.progress), watchSeconds: n(e.watchSeconds), lastSeen: e.lastSeen || '', score, reasons,
    };
  });
}

/** Business and prospect filter (case-insensitive text over name, business and email) and an "only active" switch. */
export function filterReport(rows, { query = '', onlyActive = false } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return (rows || []).filter((r) => (!q || [r.name, r.business, r.email].some((s) => String(s || '').toLowerCase().includes(q))) && (!onlyActive || r.sessions > 0 || r.thumbnailClicks > 0));
}

/** Totals over the rows shown, so an export and the screen agree. */
export function reportTotals(rows) {
  const list = rows || [];
  const sum = (k) => list.reduce((a, r) => a + n(r[k]), 0);
  const opened = list.filter((r) => r.sessions > 0).length;
  const watched = list.filter((r) => r.plays > 0).length;
  return {
    prospects: list.length, opened, watched, finished: list.filter((r) => r.completes > 0).length,
    thumbnailClicks: sum('thumbnailClicks'), pauses: sum('pauses'), replays: sum('replays'), ctaClicks: sum('ctaClicks'), leads: sum('leads'),
    uniqueViewers: sum('uniqueViewers'), // per prospect: one viewer who opened two prospects' links counts in both
    watchedRate: pct(watched, opened), leadRate: pct(list.filter((r) => r.leads > 0).length, opened),
  };
}

/**
 * Side-by-side campaigns. A campaign's rates use its own prospects as the denominator. `leader` (highest watched rate) is named only
 * when at least two campaigns each have MIN_SAMPLE opened prospects; otherwise `note` says why there is no winner.
 * @param {{ id:string, name:string, contacts?:number, summary:object }[]} items  summary is campaignStats.summarizeCampaign output
 */
export function compareCampaigns(items) {
  const rows = (items || []).filter((i) => i?.summary).map((i) => {
    const s = i.summary;
    return {
      id: i.id, name: i.name || i.id, contacts: n(i.contacts), opened: n(s.opened), watched: n(s.watched), finished: n(s.finished), clicks: n(s.clicks), leads: n(s.leads),
      avgProgress: n(s.avgProgress), openRate: pct(s.opened, i.contacts), watchedRate: pct(s.watched, s.opened), finishedRate: pct(s.finished, s.watched), clickRate: pct(s.clicks, s.opened), leadRate: pct(s.leads, s.opened),
    };
  });
  const enough = rows.filter((r) => r.opened >= MIN_SAMPLE && r.watchedRate !== null);
  const leader = enough.length >= 2 ? [...enough].sort((a, b) => b.watchedRate - a.watchedRate)[0].id : null;
  const note = rows.length < 2 ? 'Pick at least two campaigns to compare.' : leader ? '' : `A winner is named only when two campaigns each have ${MIN_SAMPLE} or more prospects who opened their page.`;
  return { rows, leader, note };
}

/** Thumbnail designs side by side. Same rule: a leader only when two designs each have MIN_SAMPLE clicks. */
export function compareThumbnails(perf) {
  const rows = (perf || []).map((p) => ({ ...p, playedRate: pct(p.played, p.clicks), finishedRate: pct(p.completed, p.played), ctaRate: pct(p.ctaSessions, p.clicks) }));
  const enough = rows.filter((r) => r.clicks >= MIN_SAMPLE);
  const leader = enough.length >= 2 ? [...enough].sort((a, b) => b.playedRate - a.playedRate)[0].variant : null;
  const note = !rows.length ? 'No thumbnail clicks recorded yet. New emails and embeds carry a tag that records the click when the page opens.' : leader ? '' : `A winner is named only when two designs each have ${MIN_SAMPLE} or more clicks.`;
  return { rows, leader, note };
}

export const REPORT_HEADERS = ['Prospect', 'Business', 'Sessions', 'Unique viewers', 'Returning sessions', 'Plays', 'Pauses', 'Replays', 'Finished', 'Furthest point %', 'Watch seconds', 'Thumbnail clicks', 'Button clicks', 'Form leads', 'Score', 'Why', 'Last activity'];

/** CSV of the rows on screen. Cells that start with = + - @ are neutralised, so a spreadsheet never runs a prospect's name as a formula. */
export function reportCsv(rows) {
  const lines = [REPORT_HEADERS.map(csvCell).join(',')];
  for (const r of rows || []) {
    lines.push([r.name, r.business, r.sessions, r.uniqueViewers, r.returningSessions, r.plays, r.pauses, r.replays, r.completes, r.progress, r.watchSeconds, r.thumbnailClicks, r.ctaClicks, r.leads, r.score, (r.reasons || []).join('; '), r.lastSeen].map(csvCell).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}
