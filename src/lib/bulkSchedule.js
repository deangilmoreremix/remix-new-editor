// Bulk scheduling for the Smart Video Scheduler: turn a list of (personalized) videos + destinations into a reviewable plan of
// publish times, then run that plan one post at a time. Pure helpers only (no DOM, no network) so the rules are unit-tested
// (src/test/bulk-schedule.test.js).
//
// Rules this module keeps:
//  - Posts are spaced at least MIN_INTERVAL_MINUTES apart (a courtesy to MuAPI and the platforms) and never more than the daily limit
//    per calendar day in the chosen time zone, inside the chosen daily time window.
//  - Every time is an absolute UTC instant. Wall-clock times are converted in the chosen zone, so daylight saving time cannot shift them.
//  - The same video is never queued twice for the same account by accident: the request id is derived from the video and its
//    destinations, so pressing the button twice (or repeating a batch) returns the post that already exists.
//  - Nothing is sent without a confirmed plan; a batch above the pending limit is refused before anything is created.
//  - One failing post never stops the rest, except failures that would repeat for every post (sign-in, plan, limits).

import { addDays, dayKey, dayOf, zonedParts, zonedTimeToUtc, isValidTimeZone } from './schedulerCalendar.js';

export const MAX_BULK_ITEMS = 100; // also the per-customer pending limit enforced by the database
export const MAX_PENDING_TARGETS = 100;
export const MAX_DAILY_LIMIT = 50;
export const MIN_INTERVAL_MINUTES = 5;
export const MIN_LEAD_MS = 60 * 1000;
export const MAX_LEAD_MS = 90 * 24 * 60 * 60 * 1000;
export const CAPTION_MAX = 5000;

/** Statuses that mean "this video is already queued or done for that account". A cancelled or failed post may be queued again. */
const BLOCKING_STATUSES = new Set([
  'draft', 'scheduled', 'retry_scheduled', 'publishing', 'processing', 'submitted', 'published', 'authorization_required', 'outcome_unknown',
]);

// ------------------------------------------------------------------ captions

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Variables a caption template may use, e.g. "Hi {{name}}, a video for {{business}}". Unknown or empty ones become nothing. */
export function renderCaptionTemplate(template, vars = {}) {
  const text = String(template ?? '').replace(/\{\{\s*([A-Za-z0-9_]{1,40})\s*\}\}/g, (_, key) => {
    const v = vars?.[key];
    return v === undefined || v === null ? '' : String(v);
  });
  return text.replace(CONTROL, '').replace(/[ \t]{2,}/g, ' ').replace(/ +([,.!?;:])/g, '$1').trim().slice(0, CAPTION_MAX);
}

/** The variable names a template uses, so the dialog can warn about ones an item does not have. */
export function templateVariables(template) {
  const out = new Set();
  String(template ?? '').replace(/\{\{\s*([A-Za-z0-9_]{1,40})\s*\}\}/g, (_, key) => { out.add(key); return ''; });
  return [...out];
}

// ------------------------------------------------------------------ ids

// 53-bit string hash (cyrb53): deterministic, no crypto needed. It only has to make accidental repeats map to one id.
function hash53(str) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const destKey = (d) => `${d.platform}:${Number(d.accountId ?? d.account_id)}`;

/** The identity of a video for duplicate checks: its library id when it has one, otherwise its link. */
export const itemKey = (item) => String(item?.id ?? item?.mediaUrl ?? '');

/** Same video + same destinations -> same id, on every press and every retry. */
export function bulkBaseId(item, destinations) {
  const dests = [...destinations].map(destKey).sort().join(',');
  return `bulk_${hash53(`${itemKey(item)}|${dests}`)}`;
}

/**
 * Give every planned post its request id and mark the ones that must not be queued again.
 * `existing` are the owner's current rows (listScheduledPosts), which carry client_request_id and status.
 * A video whose earlier post was cancelled or failed gets a fresh id (_r1, _r2 ...), so it can be queued again on purpose.
 */
export function assignRequestIds(plan, destinations, existing = []) {
  const byBase = new Map();
  for (const row of existing || []) {
    const id = String(row?.client_request_id || '');
    const m = /^(bulk_[a-z0-9]+)(?:_r\d+)?$/.exec(id);
    if (!m) continue;
    if (!byBase.has(m[1])) byBase.set(m[1], new Map());
    byBase.get(m[1]).set(id, row);
  }
  return plan.map((entry) => {
    const base = bulkBaseId(entry.item, destinations);
    const rows = byBase.get(base);
    if (!rows) return { ...entry, requestId: base, skip: null };
    const blocking = [...rows.values()].some((r) => BLOCKING_STATUSES.has(r.status));
    if (blocking) return { ...entry, requestId: base, skip: 'already_scheduled' };
    // every earlier post for this video + accounts was cancelled or failed: queue it again under the next free id
    let n = 1;
    while (rows.has(`${base}_r${n}`)) n += 1;
    return { ...entry, requestId: `${base}_r${n}`, skip: null };
  });
}

// ------------------------------------------------------------------ the plan

function parseClock(value, fallback) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value ?? ''));
  if (!m) return fallback;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h >= 0 && h <= 23 && min >= 0 && min <= 59 ? { h, min } : fallback;
}

/** Why a plan option is not usable, or null. */
export function validatePlanOptions({ intervalMinutes, dailyLimit, windowStart, windowEnd, tz, start }) {
  if (!isValidTimeZone(tz)) return 'Choose a valid time zone.';
  if (!(start instanceof Date) || Number.isNaN(start.getTime())) return 'Choose a start date and time.';
  if (!Number.isFinite(intervalMinutes) || intervalMinutes < MIN_INTERVAL_MINUTES) return `Leave at least ${MIN_INTERVAL_MINUTES} minutes between posts.`;
  if (!Number.isInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > MAX_DAILY_LIMIT) return `Daily limit must be between 1 and ${MAX_DAILY_LIMIT}.`;
  const a = parseClock(windowStart, null);
  const b = parseClock(windowEnd, null);
  if (!a || !b) return 'Enter the daily window as hours and minutes.';
  if (b.h * 60 + b.min <= a.h * 60 + a.min) return 'The daily window must end after it starts.';
  return null;
}

/**
 * Assign a publish time to every item.
 *   items:           [{ id, title, mediaUrl, thumbnail?, vars?, caption? }]
 *   start:           first allowed instant (a Date)
 *   intervalMinutes: minimum gap between consecutive posts
 *   dailyLimit:      most posts on one calendar day in `tz`
 *   windowStart/End: "HH:MM" in `tz`; posts only go out inside it
 * Returns [{ item, runAt: Date|null, error: string|null }], in the order given. An item that would land beyond 90 days gets no
 * time and an error; the rest are still planned.
 */
export function planBulkSchedule({ items, start, intervalMinutes, dailyLimit, windowStart = '09:00', windowEnd = '20:00', tz, now = new Date() }) {
  const problem = validatePlanOptions({ intervalMinutes, dailyLimit, windowStart, windowEnd, tz, start });
  if (problem) throw new Error(problem);
  const w0 = parseClock(windowStart, { h: 9, min: 0 });
  const w1 = parseClock(windowEnd, { h: 20, min: 0 });
  const earliest = Math.max(start.getTime(), now.getTime() + MIN_LEAD_MS + 1000);
  const latest = now.getTime() + MAX_LEAD_MS;

  const dayStart = (day) => zonedTimeToUtc({ ...day, hour: w0.h, minute: w0.min }, tz).getTime();
  const dayEnd = (day) => zonedTimeToUtc({ ...day, hour: w1.h, minute: w1.min }, tz).getTime();

  const perDay = new Map();
  let cursor = earliest;
  const out = [];
  for (const item of items) {
    let placed = null;
    // a day has at most dailyLimit posts, and at most one every interval inside the window: bounded, so 400 days is plenty
    for (let guard = 0; guard < 400 && placed === null; guard += 1) {
      const day = dayOf(new Date(cursor), tz);
      const key = dayKey(day);
      const s = dayStart(day);
      const e = dayEnd(day);
      if (cursor < s) { cursor = s; continue; }
      if (cursor > e || (perDay.get(key) || 0) >= dailyLimit) {
        cursor = dayStart(addDays(day, 1));
        continue;
      }
      placed = cursor;
      perDay.set(key, (perDay.get(key) || 0) + 1);
      cursor += intervalMinutes * 60 * 1000;
    }
    if (placed === null || placed > latest) {
      out.push({ item, runAt: null, error: 'beyond_90_days' });
    } else {
      out.push({ item, runAt: new Date(placed), error: null });
    }
  }
  return out;
}

/** Posts per calendar day (in tz) of a plan, for the review screen: [{ key, count }]. */
export function planDays(plan, tz) {
  const counts = new Map();
  for (const p of plan) {
    if (!p.runAt) continue;
    const key = dayKey(zonedPartsDay(p.runAt, tz));
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, count]) => ({ key, count }));
}

function zonedPartsDay(date, tz) {
  const p = zonedParts(date, tz);
  return { year: p.year, month: p.month, day: p.day };
}

/**
 * Whether the plan may be sent, and what the customer should know first.
 * `pending` is how many unsent destinations they already have; the server refuses past MAX_PENDING_TARGETS.
 */
export function reviewPlan(plan, destinations, { pending = 0 } = {}) {
  const sendable = plan.filter((p) => p.runAt && !p.skip);
  const skipped = plan.filter((p) => p.skip);
  const unplaced = plan.filter((p) => !p.runAt);
  const targets = sendable.length * destinations.length;
  const warnings = [];
  const errors = [];
  if (plan.length > MAX_BULK_ITEMS) errors.push(`Schedule at most ${MAX_BULK_ITEMS} videos at a time.`);
  if (destinations.length < 1) errors.push('Choose at least one connected account.');
  if (sendable.length === 0 && plan.length > 0) errors.push('Nothing in this batch can be scheduled.');
  if (pending + targets > MAX_PENDING_TARGETS) {
    errors.push(`You can have ${MAX_PENDING_TARGETS} unsent posts at a time. This batch adds ${targets} and you already have ${pending}.`);
  }
  if (skipped.length) warnings.push(`${skipped.length} video${skipped.length === 1 ? ' is' : 's are'} already scheduled or published for these accounts and will be skipped.`);
  if (unplaced.length) warnings.push(`${unplaced.length} video${unplaced.length === 1 ? ' falls' : 's fall'} beyond 90 days and will not be scheduled. Raise the daily limit or shorten the interval.`);
  return { ok: errors.length === 0, errors, warnings, sendable: sendable.length, skipped: skipped.length, unplaced: unplaced.length, targets };
}

// ------------------------------------------------------------------ running the plan

/** Errors that would repeat for every post in the batch: stop instead of failing 99 more times. */
export function isBatchFatal(error) {
  const msg = String(error?.message || error || '');
  return /sign in|upgrade your plan|too many pending|too many drafts|add your muapi key|allow (automatic|smartvideo)/i.test(msg);
}

/**
 * Create the posts one at a time (never in parallel: gentle on the server and on MuAPI, and the order is the schedule).
 *   create(entry) -> resolves to { duplicate?: boolean } or throws
 * Resolves to one result per entry: { id, status: 'scheduled' | 'duplicate' | 'skipped' | 'failed' | 'not_attempted', error? }.
 */
export async function runBulkSchedule(plan, create, { onProgress, shouldStop } = {}) {
  const results = [];
  let halted = null;
  for (let i = 0; i < plan.length; i += 1) {
    const entry = plan[i];
    const id = itemKey(entry.item);
    let result;
    if (entry.skip) result = { id, status: 'skipped', error: 'Already scheduled or published for these accounts.' };
    else if (!entry.runAt) result = { id, status: 'skipped', error: 'No time left within 90 days.' };
    else if (halted || shouldStop?.()) result = { id, status: 'not_attempted', error: halted || 'Stopped before this post.' };
    else {
      try {
        const res = await create(entry);
        result = { id, status: res?.duplicate ? 'duplicate' : 'scheduled' };
      } catch (err) {
        result = { id, status: 'failed', error: String(err?.message || 'Could not schedule this post.') };
        if (isBatchFatal(err)) halted = result.error;
      }
    }
    results.push(result);
    onProgress?.({ done: i + 1, total: plan.length, result });
  }
  return results;
}

export function summarizeResults(results) {
  const n = (s) => results.filter((r) => r.status === s).length;
  return { scheduled: n('scheduled'), duplicate: n('duplicate'), skipped: n('skipped'), failed: n('failed'), notAttempted: n('not_attempted'), total: results.length };
}
