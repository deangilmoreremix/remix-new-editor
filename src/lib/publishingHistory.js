// Publishing history for the Smart Video Scheduler: filters, totals and a CSV export built from the owner's own destination rows
// (the rows listScheduledPosts returns). Pure helpers only, unit-tested in src/test/publishing-history.test.js.
//
// This is SmartVideo's own record of what was scheduled and what happened to it. It does not contain views, likes or other
// engagement (those are not part of MuAPI's publish API), and it does not estimate costs: MuAPI bills the customer's own account
// and there is no verified price list to calculate from.

import { postTitle } from './scheduledPostsView.js';
import { dayKey, dayOf, isValidTimeZone } from './schedulerCalendar.js';

export const CAMPAIGN_PREFIX = 'campaign:';

const PENDING = new Set(['draft', 'scheduled', 'retry_scheduled', 'publishing', 'processing', 'submitted']);
const NEEDS_YOU = new Set(['authorization_required', 'outcome_unknown']);

/** 'published' | 'failed' | 'cancelled' | 'pending' | 'attention': the bucket a status counts in. */
export function statusBucket(status) {
  if (status === 'published') return 'published';
  if (status === 'failed') return 'failed';
  if (status === 'cancelled') return 'cancelled';
  if (NEEDS_YOU.has(status)) return 'attention';
  if (PENDING.has(status)) return 'pending';
  return 'pending';
}

/** The campaign a post belongs to: the part after "campaign:" in its studio tag, or '' when it has none. */
export function campaignOf(post) {
  const studio = String(post?.studio || '');
  return studio.startsWith(CAMPAIGN_PREFIX) ? studio.slice(CAMPAIGN_PREFIX.length).trim() : '';
}

/** The studio tag stored with a post for a campaign name ('' when there is none). Control characters and long names are trimmed. */
export function campaignTag(name) {
  // eslint-disable-next-line no-control-regex
  const clean = String(name ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 60);
  return clean ? `${CAMPAIGN_PREFIX}${clean}` : '';
}

/**
 * Filter rows. `from` / `to` are 'YYYY-MM-DD' dates in `tz` (inclusive). Platform, account, campaign and status are exact matches
 * ('' / 'all' = no filter); `query` matches the title, caption and campaign.
 */
export function filterHistory(posts, { from = '', to = '', platform = '', account = '', campaign = '', status = 'all', query = '', tz = 'UTC' } = {}) {
  const zone = isValidTimeZone(tz) ? tz : 'UTC';
  const q = String(query || '').trim().toLowerCase();
  return (posts || []).filter((p) => {
    const when = new Date(p.published_at || p.run_at);
    if (Number.isNaN(when.getTime())) return false;
    const key = dayKey(dayOf(when, zone));
    if (from && key < from) return false;
    if (to && key > to) return false;
    if (platform && p.platform !== platform) return false;
    if (account && String(p.account_id) !== String(account)) return false;
    if (campaign && campaignOf(p) !== campaign) return false;
    if (status !== 'all' && status && statusBucket(p.status) !== status) return false;
    if (q) {
      const hay = `${postTitle(p)} ${p.payload?.caption || ''} ${campaignOf(p)}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/** Counts for the history header and the by-platform / by-account / by-campaign tables. */
export function summarizeHistory(posts) {
  const out = { total: 0, published: 0, failed: 0, pending: 0, cancelled: 0, attention: 0, byPlatform: {}, byAccount: {}, byCampaign: {} };
  const bump = (map, key, bucket) => {
    if (!map[key]) map[key] = { total: 0, published: 0, failed: 0, pending: 0, cancelled: 0, attention: 0 };
    map[key].total += 1;
    map[key][bucket] += 1;
  };
  for (const p of posts || []) {
    const bucket = statusBucket(p.status);
    out.total += 1;
    out[bucket] += 1;
    bump(out.byPlatform, p.platform, bucket);
    bump(out.byAccount, `${p.platform} · ${p.account_id}`, bucket);
    const campaign = campaignOf(p);
    if (campaign) bump(out.byCampaign, campaign, bucket);
  }
  return out;
}

export function campaignsIn(posts) {
  return [...new Set((posts || []).map(campaignOf).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

// ------------------------------------------------------------------ CSV

export const CSV_COLUMNS = [
  ['Scheduled for (UTC)', (p) => iso(p.run_at)],
  ['Time zone', (p) => p.time_zone || ''],
  ['Platform', (p) => p.platform],
  ['Account ID', (p) => p.account_id],
  ['Campaign', (p) => campaignOf(p)],
  ['Title', (p) => postTitle(p)],
  ['Status', (p) => p.status],
  ['Attempts', (p) => p.attempts ?? 0],
  ['Published at (UTC)', (p) => iso(p.published_at)],
  ['Post link', (p) => p.result?.output?.url || ''],
  ['Note', (p) => p.error || ''],
];

function iso(value) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

/**
 * One CSV cell. Quotes and line breaks are escaped. A cell that starts with = + - @ (or a tab / carriage return) is prefixed with
 * an apostrophe so a spreadsheet shows it as text instead of running it as a formula (CSV injection): titles and notes can come
 * from other systems.
 */
export function csvCell(value) {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The whole file: a header row and one row per destination, CRLF line endings, newest first. */
export function historyToCsv(posts) {
  const rows = [...(posts || [])].sort((a, b) => new Date(b.run_at) - new Date(a.run_at));
  const lines = [CSV_COLUMNS.map(([name]) => csvCell(name)).join(',')];
  for (const p of rows) lines.push(CSV_COLUMNS.map(([, get]) => csvCell(get(p))).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

export function csvFileName(now = new Date()) {
  return `smartvideo-publishing-history-${now.toISOString().slice(0, 10)}.csv`;
}
