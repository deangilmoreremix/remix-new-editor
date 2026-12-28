/**
 * Video Pages: when is a page visible? Pure helpers shared by the editor and the viewer.
 *
 * The server is the authority (an RLS policy on public.landing_pages, see
 * supabase/migrations/20261216090000_landing_page_schedule_expiry.sql, applies exactly the same rule).
 * This module only explains it: it never decides what a visitor may see.
 *
 *   live      published, started (or no start time) and not yet expired (or no expiry)
 *   scheduled published, but the start time is still ahead
 *   expired   published, but the expiry time has passed
 *   draft     not published (a schedule does nothing until the page is published)
 */

export const MAX_EXPIRED_MESSAGE = 500;
export const MAX_REDIRECT_URL = 2000;

const toMs = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const ms = v instanceof Date ? v.getTime() : new Date(v).getTime();
  return Number.isFinite(ms) ? ms : null;
};

/** Same rule as the database: live when go_live_at <= now and expires_at > now. */
export function pageAvailability({ published, goLiveAt = null, expiresAt = null, now = Date.now() } = {}) {
  if (!published) return 'draft';
  const t = toMs(now) ?? Date.now();
  const start = toMs(goLiveAt);
  const end = toMs(expiresAt);
  if (start !== null && start > t) return 'scheduled';
  if (end !== null && end <= t) return 'expired';
  return 'live';
}

/** null when the window is fine, else a short message for the owner. */
export function validateWindow({ goLiveAt = null, expiresAt = null, redirectUrl = null, message = null } = {}) {
  const hasStart = toMs(goLiveAt) !== null;
  const hasEnd = toMs(expiresAt) !== null;
  if (goLiveAt && !hasStart) return 'The go-live time is not a valid date.';
  if (expiresAt && !hasEnd) return 'The expiry time is not a valid date.';
  if (hasStart && hasEnd && toMs(expiresAt) <= toMs(goLiveAt)) return 'The expiry time must be after the go-live time.';
  if (redirectUrl && !isHttpsUrl(redirectUrl)) return 'The redirect needs a full https link.';
  if (message && String(message).length > MAX_EXPIRED_MESSAGE) return `The message can be at most ${MAX_EXPIRED_MESSAGE} characters.`;
  return null;
}

export function isHttpsUrl(v) {
  const s = String(v || '').trim();
  if (!s || s.length > MAX_REDIRECT_URL || /\s/.test(s)) return false;
  try { return new URL(s).protocol === 'https:'; } catch { return false; }
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Tue 3pm", "Tue 3:30pm"; with the date ("Tue 12 Jan 3pm") when it is more than 7 days from `now`. Local time. */
export function formatWhen(value, now = Date.now()) {
  const ms = toMs(value);
  if (ms === null) return '';
  const d = new Date(ms);
  const h = d.getHours();
  const m = d.getMinutes();
  const clock = `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`;
  const far = Math.abs(ms - (toMs(now) ?? Date.now())) > 7 * 24 * 3600 * 1000;
  return far ? `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${clock}` : `${DAYS[d.getDay()]} ${clock}`;
}

/**
 * The line the editor shows: { state, text }.
 * 'Live' / 'Live until Fri 5pm' / 'Goes live Tue 3pm' / 'Expired' / 'Draft: goes live Tue 3pm once published'.
 */
export function describeAvailability({ published, goLiveAt = null, expiresAt = null, now = Date.now() } = {}) {
  const state = pageAvailability({ published, goLiveAt, expiresAt, now });
  const start = toMs(goLiveAt) !== null ? formatWhen(goLiveAt, now) : '';
  const end = toMs(expiresAt) !== null ? formatWhen(expiresAt, now) : '';
  let text;
  if (state === 'scheduled') text = `Goes live ${start}${end ? `, expires ${end}` : ''}`;
  else if (state === 'expired') text = 'Expired';
  else if (state === 'live') text = end ? `Live until ${end}` : 'Live';
  else if (start || end) text = `Draft: ${start ? `goes live ${start}` : 'goes live when published'}${end ? `, expires ${end}` : ''} once published`;
  else text = 'Draft';
  return { state, text };
}

const pad = (n) => String(n).padStart(2, '0');

/** ISO / timestamptz -> the value of an <input type="datetime-local"> in the browser's own time zone. */
export function toLocalInput(value) {
  const ms = toMs(value);
  if (ms === null) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** <input type="datetime-local"> value (local time) -> ISO string, or null when empty or invalid. */
export function fromLocalInput(value) {
  const s = String(value || '').trim();
  if (!s) return null;
  const ms = new Date(s).getTime(); // a value without an offset is read as local time
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}
