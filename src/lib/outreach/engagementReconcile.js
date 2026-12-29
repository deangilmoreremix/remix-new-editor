// src/lib/outreach/engagementReconcile.js
//
// Verifiability for the engagement report: recompute the per-prospect numbers from the RAW recorded rows (view sessions, their events and
// thumbnail clicks) the same way the database function video_contact_engagement does, then compare with what the report holds.
// Pure; reads nothing. A difference names the prospect and the field so a wrong number can be traced to the events behind it.
import { mapEngagement } from './engagementReport.js';

const day = (iso) => String(iso || '').slice(0, 10);
const inRange = (iso, { from, to }) => { const d = day(iso); return d >= from && d <= to; };

/**
 * @param {{ sessions:object[], events:object[], clicks:object[] }} raw  sessions: {id, contact_id, viewer_hash, is_return, played, completed, max_progress(0-1), watch_seconds, started_at, last_event_at};
 *   events: {session_id, type}; clicks: {contact_id, created_at}
 * @returns {object[]} rows in the shape of the database function (snake_case), ready for mapEngagement
 */
export function recomputeEngagement(raw, range) {
  const sessions = (raw?.sessions || []).filter((s) => inRange(s.started_at, range));
  const ids = new Set(sessions.map((s) => s.id));
  const evBy = new Map(); // session ids come from data: a Map, so an id like "__proto__" or "constructor" is just a key
  (raw?.events || []).filter((e) => ids.has(e.session_id)).forEach((e) => { if (!evBy.has(e.session_id)) evBy.set(e.session_id, []); evBy.get(e.session_id).push(e.type); });
  const by = new Map();
  const get = (cid) => { const k = cid ?? ''; if (!by.has(k)) by.set(k, { contact_id: cid ?? null, sessions: 0, viewers: new Set(), returning_sessions: 0, plays: 0, pauses: 0, replays: 0, completes: 0, cta_clicks: 0, leads: 0, thumbnail_clicks: 0, max_progress: 0, watch_seconds: 0, last_seen: null }); return by.get(k); };
  sessions.forEach((s) => {
    const r = get(s.contact_id);
    r.sessions += 1; if (s.viewer_hash) r.viewers.add(s.viewer_hash); if (s.is_return) r.returning_sessions += 1; if (s.played) r.plays += 1; if (s.completed) r.completes += 1;
    r.max_progress = Math.max(r.max_progress, (Number(s.max_progress) || 0) * 100); r.watch_seconds += Number(s.watch_seconds) || 0;
    (evBy.get(s.id) || []).forEach((t) => { if (t === 'pause') r.pauses += 1; else if (t === 'replay') r.replays += 1; else if (t === 'cta_click' || t === 'call_click') r.cta_clicks += 1; else if (t === 'lead_submit') r.leads += 1; });
    if (s.last_event_at && (!r.last_seen || Date.parse(s.last_event_at) > Date.parse(r.last_seen))) r.last_seen = s.last_event_at;
  });
  (raw?.clicks || []).filter((c) => inRange(c.created_at, range)).forEach((c) => { const r = get(c.contact_id); r.thumbnail_clicks += 1; if (!r.last_seen || Date.parse(c.created_at) > Date.parse(r.last_seen)) r.last_seen = c.created_at; });
  return [...by.values()].map(({ viewers, ...r }) => ({ ...r, unique_viewers: viewers.size }));
}

const FIELDS = ['sessions', 'uniqueViewers', 'returningSessions', 'plays', 'pauses', 'replays', 'completes', 'ctaClicks', 'leads', 'thumbnailClicks', 'progress', 'watchSeconds'];

/** Compare report rows (mapEngagement output) with a recomputation from raw events. `ok` is true only when every field of every prospect matches. */
export function reconcileEngagement(reportRows, raw, range) {
  const expected = mapEngagement(recomputeEngagement(raw, range));
  const key = (r) => r.contactId ?? '';
  const got = new Map((reportRows || []).map((r) => [key(r), r]));
  const want = new Map(expected.map((r) => [key(r), r]));
  const diffs = [];
  for (const [k, w] of want) {
    const g = got.get(k);
    if (!g) { diffs.push({ contactId: k, field: '(row)', reported: null, recomputed: 'present' }); continue; }
    FIELDS.forEach((f) => { if (g[f] !== w[f] && !(f === 'watchSeconds' && g[f] === null && w[f] === 0)) diffs.push({ contactId: k, field: f, reported: g[f], recomputed: w[f] }); });
  }
  for (const [k, g] of got) if (!want.has(k) && FIELDS.some((f) => g[f])) diffs.push({ contactId: k, field: '(row)', reported: 'present', recomputed: null });
  return { ok: diffs.length === 0, diffs };
}
