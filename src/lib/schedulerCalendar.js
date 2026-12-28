// Pure calendar helpers for the Smart Video Scheduler: time zones, month / week / day grids, drag-and-drop time math, filters and
// the actions each status allows. No DOM and no network, so everything here is unit-tested (src/test/scheduler-calendar.test.js).
//
// All posts are stored as absolute UTC instants (run_at). A calendar shows them in ONE display time zone (the browser's by default,
// switchable). "Day" below always means a calendar date in that display zone, so a post at 23:30 in New York is on that New York date
// whatever the viewer's own clock says. Dragging a post to another day keeps its wall-clock time in the display zone, and the
// conversion back to UTC is daylight-saving safe.

import { postTitle } from './scheduledPostsView.js';

// ------------------------------------------------------------------ time zones

const formatters = new Map();
function partsFormatter(tz) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short',
    });
    formatters.set(tz, f);
  }
  return f;
}

export function isValidTimeZone(tz) {
  if (typeof tz !== 'string' || !tz) return false;
  try {
    partsFormatter(tz);
    return true;
  } catch {
    return false;
  }
}

const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** The wall-clock parts of an instant in a time zone. month is 1-12, weekday 0 (Sunday) - 6. */
export function zonedParts(date, tz) {
  const out = {};
  for (const p of partsFormatter(tz).formatToParts(date)) {
    if (p.type === 'weekday') out.weekday = WEEKDAYS[p.value];
    else if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return {
    year: out.year, month: out.month, day: out.day,
    hour: out.hour === 24 ? 0 : out.hour, minute: out.minute, second: out.second, weekday: out.weekday,
  };
}

/** Offset of a zone from UTC at an instant, in milliseconds (positive east of Greenwich). */
export function zoneOffsetMs(instantMs, tz) {
  const p = zonedParts(new Date(instantMs), tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instantMs / 1000) * 1000;
}

/**
 * The UTC instant of a wall-clock time in a zone. Daylight saving time:
 *  - a time that does not exist (spring forward, e.g. 02:30 when clocks jump 02:00 -> 03:00) moves forward to the first real time;
 *  - a time that happens twice (fall back) resolves to the earlier of the two.
 */
export function zonedTimeToUtc({ year, month, day, hour = 0, minute = 0 }, tz) {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const DAY = 86_400_000;
  // The two offsets that can apply around that wall time (the day before and the day after). A candidate is real only if the
  // zone really has that offset at the instant it produces.
  const offBefore = zoneOffsetMs(guess - DAY, tz);
  const offAfter = zoneOffsetMs(guess + DAY, tz);
  const real = new Set();
  for (const off of [offBefore, offAfter]) {
    const t = guess - off;
    if (zoneOffsetMs(t, tz) === off) real.add(t);
  }
  if (real.size > 0) return new Date(Math.min(...real));
  return new Date(guess - offBefore); // a gap: the first real time after it
}

export const dayKey = ({ year, month, day }) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

/** The calendar date of an instant in a zone: { year, month, day }. */
export function dayOf(date, tz) {
  const p = zonedParts(date instanceof Date ? date : new Date(date), tz);
  return { year: p.year, month: p.month, day: p.day };
}

export function sameDay(a, b) {
  return !!a && !!b && a.year === b.year && a.month === b.month && a.day === b.day;
}

/** Add whole calendar days (pure date arithmetic, no time zone involved). */
export function addDays({ year, month, day }, n) {
  const d = new Date(Date.UTC(year, month - 1, day + n));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export function weekdayOf({ year, month, day }) {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

// ------------------------------------------------------------------ grids

/** The six weeks (42 days) shown for a month. weekStart: 0 = Sunday, 1 = Monday. */
export function monthGrid(year, month, weekStart = 0) {
  const first = { year, month, day: 1 };
  const lead = (weekdayOf(first) - weekStart + 7) % 7;
  const start = addDays(first, -lead);
  const weeks = [];
  for (let w = 0; w < 6; w += 1) {
    const row = [];
    for (let d = 0; d < 7; d += 1) {
      const day = addDays(start, w * 7 + d);
      row.push({ ...day, key: dayKey(day), inMonth: day.month === month });
    }
    weeks.push(row);
  }
  return weeks;
}

/** The seven days of the week containing `day`. */
export function weekDays(day, weekStart = 0) {
  const lead = (weekdayOf(day) - weekStart + 7) % 7;
  const start = addDays(day, -lead);
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(start, i);
    return { ...d, key: dayKey(d) };
  });
}

/** Move the calendar by one page: a month, a week or a day. */
export function shiftAnchor(view, anchor, delta) {
  if (view === 'month') {
    const d = new Date(Date.UTC(anchor.year, anchor.month - 1 + delta, 1));
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: Math.min(anchor.day, last) };
  }
  return addDays(anchor, view === 'week' ? delta * 7 : delta);
}

// ------------------------------------------------------------------ placing posts on days

/** Map of day key -> posts of that day (in the display zone), earliest first. */
export function bucketByDay(posts, tz) {
  const map = new Map();
  const sorted = [...(posts || [])].sort((a, b) => new Date(a.run_at) - new Date(b.run_at));
  for (const post of sorted) {
    const when = new Date(post.run_at);
    if (Number.isNaN(when.getTime())) continue;
    const key = dayKey(dayOf(when, tz));
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(post);
  }
  return map;
}

/** Posts of one day, grouped by hour (0-23) in the display zone. */
export function bucketByHour(dayPosts, tz) {
  const map = new Map();
  for (const post of dayPosts || []) {
    const h = zonedParts(new Date(post.run_at), tz).hour;
    if (!map.has(h)) map.set(h, []);
    map.get(h).push(post);
  }
  return map;
}

/**
 * The new UTC instant when a post is dropped on another day (month view) or on an hour of a day (week / day views).
 * Without `hour` the post keeps its time of day; with it only the hour changes (minutes are kept). Both are wall-clock times in
 * the display zone, so a post that was at 09:00 stays at 09:00 across a daylight saving change.
 */
export function dropTime(post, targetDay, tz, hour) {
  const current = zonedParts(new Date(post.run_at), tz);
  return zonedTimeToUtc({
    year: targetDay.year, month: targetDay.month, day: targetDay.day,
    hour: hour === undefined || hour === null ? current.hour : hour,
    minute: current.minute,
  }, tz);
}

/** Value for <input type="datetime-local"> showing an instant as wall-clock time in the display zone. */
export function toLocalInputValue(date, tz) {
  const p = zonedParts(date, tz);
  const pad = (n) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** Parse a datetime-local value as wall-clock time in the display zone. Returns null for unusable input. */
export function fromLocalInputValue(value, tz) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(value || ''));
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1).map(Number);
  return zonedTimeToUtc({ year, month, day, hour, minute }, tz);
}

export function formatTime(date, tz, locale) {
  return new Intl.DateTimeFormat(locale, { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(date);
}

/** "Fri, Dec 11, 2026, 9:00 AM GMT+1" */
export function formatDateTime(date, tz, locale) {
  return new Intl.DateTimeFormat(locale, {
    timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  }).format(date);
}

export function formatDayHeading(day, tz, locale, options = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) {
  // noon UTC of that date, shown in UTC, so the label is the same date in every zone
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(new Date(Date.UTC(day.year, day.month - 1, day.day, 12)));
}

export function formatMonthTitle(anchor, locale) {
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(anchor.year, anchor.month - 1, 1, 12)));
}

// ------------------------------------------------------------------ filters and search

export const STATUS_FILTERS = [
  { id: 'all', label: 'All statuses', statuses: null },
  { id: 'pending', label: 'Scheduled', statuses: ['scheduled', 'retry_scheduled'] },
  { id: 'draft', label: 'Drafts', statuses: ['draft'] },
  { id: 'active', label: 'Publishing', statuses: ['processing', 'submitted', 'publishing'] },
  { id: 'published', label: 'Published', statuses: ['published'] },
  { id: 'attention', label: 'Needs attention', statuses: ['failed', 'authorization_required', 'outcome_unknown'] },
  { id: 'cancelled', label: 'Cancelled', statuses: ['cancelled'] },
];

/** The text a search matches: title, caption, description, and the video file name. */
export function searchText(post) {
  const p = post?.payload || {};
  let file = '';
  try {
    file = post?.media_url ? decodeURIComponent(new URL(post.media_url).pathname.split('/').pop() || '') : '';
  } catch { /* not a URL */ }
  return [postTitle(post), p.caption, p.description, p.title, file].filter(Boolean).join(' ').toLowerCase();
}

/**
 * filters: { platforms: Set<string> (empty = all), account: string ('' = all), status: STATUS_FILTERS id, query: string,
 * showCancelled: boolean }
 */
export function filterPosts(posts, filters = {}) {
  const { platforms, account = '', status = 'all', query = '', showCancelled = false } = filters;
  const wanted = STATUS_FILTERS.find((f) => f.id === status)?.statuses || null;
  const q = String(query || '').trim().toLowerCase();
  return (posts || []).filter((post) => {
    if (!showCancelled && status !== 'cancelled' && post.status === 'cancelled') return false;
    if (platforms && platforms.size > 0 && !platforms.has(post.platform)) return false;
    if (account && String(post.account_id) !== String(account)) return false;
    if (wanted && !wanted.includes(post.status)) return false;
    if (q && !searchText(post).includes(q)) return false;
    return true;
  });
}

/** Distinct connected accounts present in the posts: [{ id, platform, count }] */
export function accountsIn(posts) {
  const map = new Map();
  for (const p of posts || []) {
    const key = `${p.platform}:${p.account_id}`;
    if (!map.has(key)) map.set(key, { id: String(p.account_id), platform: p.platform, count: 0 });
    map.get(key).count += 1;
  }
  return [...map.values()].sort((a, b) => a.platform.localeCompare(b.platform) || a.id.localeCompare(b.id));
}

// ------------------------------------------------------------------ what each status allows

const PENDING = ['draft', 'scheduled', 'retry_scheduled', 'authorization_required'];
export const MOVABLE_STATUSES = ['draft', 'scheduled', 'retry_scheduled'];
const RETRYABLE = ['rate_limited', 'provider_unavailable', 'insufficient_credits'];

/**
 * The actions the owner may take on a post, in display order. This only decides which buttons appear: the server and the database
 * re-check every one, so a post the worker already picked up can never be changed whatever the page shows.
 */
export function allowedActions(post, { authorized = true } = {}) {
  const s = post?.status;
  const out = [];
  const pending = PENDING.includes(s);
  if (pending) out.push('edit');
  if (s === 'authorization_required') out.push('reconnect');
  if (pending && s !== 'authorization_required') out.push('reschedule');
  if (pending && authorized && s !== 'authorization_required') out.push('publish_now');
  if (s === 'failed' && RETRYABLE.includes(post.error_code) && authorized) out.push('retry');
  if (s === 'outcome_unknown') out.push('resolve');
  if (s === 'published') out.push('view'); // shown only when the platform gave a link (postLink)
  if (s !== 'processing' && s !== 'submitted' && s !== 'publishing') out.push('duplicate');
  if (pending) out.push(s === 'draft' ? 'delete' : 'cancel');
  return out;
}

export const isMovable = (post) => MOVABLE_STATUSES.includes(post?.status);

// ------------------------------------------------------------------ plain-language problems

const PROBLEMS = {
  invalid_key: ['MuAPI rejected your API key.', 'Reconnect with a valid key; the post then goes out at its time.'],
  authorization_revoked: ['Automatic publishing was turned off.', 'Reconnect to let SmartVideo publish this post at its time.'],
  no_key: ['No MuAPI key is stored for scheduled posts.', 'Reconnect to let SmartVideo publish this post at its time.'],
  account_disconnected: ['This social account is not connected in MuAPI any more.', 'Reconnect the account in MuAPI, then reschedule the post.'],
  insufficient_credits: ['Your MuAPI balance was too low.', 'Add credit in MuAPI, then retry.'],
  rate_limited: ['MuAPI was rate limiting requests and the retries ran out.', 'Nothing was posted. You can retry now.'],
  provider_unavailable: ['MuAPI was unavailable and the retries ran out.', 'Nothing was posted. You can retry now.'],
  forbidden: ['MuAPI did not allow this publish.', 'Check your MuAPI access and balance, then copy the post to a draft and schedule it again.'],
  rejected: ['MuAPI rejected the request, so nothing was posted.', 'Check the video and text, then copy the post to a draft and schedule it again.'],
  platform_rejected: ['The platform rejected the post.', 'Check the video and text against the platform rules, then copy it to a draft.'],
  invalid_media: ['The video file is no longer available.', 'Copy the post to a draft and attach the video again.'],
  outcome_unknown: ['We could not confirm whether this post went out.', 'Check the platform. Then tell us what you found. It is never re-sent automatically.'],
  lookup_failed: ['We could not confirm whether this post went out.', 'Check the platform. Then tell us what you found. It is never re-sent automatically.'],
  no_final_result: ['MuAPI accepted the post but never reported a final result.', 'Check the platform. Then tell us what you found.'],
  post_missing: ['The post was removed.', ''],
};

/** { title, hint } for a post that needs the owner's attention, or null. Never includes provider text or credentials. */
export function describeProblem(post) {
  if (!post || !['failed', 'authorization_required', 'outcome_unknown', 'retry_scheduled'].includes(post.status)) return null;
  const known = PROBLEMS[post.error_code];
  if (known) return { title: known[0], hint: known[1] };
  if (post.error) return { title: post.error, hint: '' };
  return null;
}

// ------------------------------------------------------------------ platform labels

export const PLATFORM_META = {
  youtube: { label: 'YouTube', short: 'YT', color: 'bg-red-500/20 text-red-300' },
  tiktok: { label: 'TikTok', short: 'TT', color: 'bg-cyan-500/20 text-cyan-300' },
  instagram: { label: 'Instagram', short: 'IG', color: 'bg-fuchsia-500/20 text-fuchsia-300' },
  facebook: { label: 'Facebook', short: 'FB', color: 'bg-blue-500/20 text-blue-300' },
};
