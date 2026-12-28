/**
 * Landing pages: detailed visit events (VP-091..104) and their owner read. Pure data layer: every function takes the
 * service-role client (`db`). The browser sends batches of up to MAX_BATCH events with one random per-visit `session`;
 * each event goes through the analytics model's allow-list, nothing the browser sends can be an integration-only kind,
 * and no IP address, form value or free text is ever accepted.
 *
 * Soft degrade: when the migration (20261210120000_landing_page_interactions.sql) has not been applied, writes are
 * dropped silently and the read returns `{ available: false, rows: [] }`, so the Insights panel keeps its totals-only view.
 */
import { SERVER_ONLY_KINDS, EVENT_KINDS, FIELD_COMPONENT_RE, sanitizeEvent } from '../enhance/analyticsModel.js';
import { CONTACT_ID_RE } from '../ids.js';
import { validPageId, getOwnedPage, pageAcceptsVisitors } from './pages.js';
import { HttpError } from './errors.js';
import { knownContactId } from './knownContact.js';

export const MAX_BATCH = 20;
export const SESSION_RE = /^[A-Za-z0-9_-]{6,40}$/;
/** Kinds the browser may send: everything except the server-only ones. The coarse ones keep the funnel complete. */
export const BROWSER_KINDS = Object.freeze(EVENT_KINDS.filter((k) => !SERVER_ONLY_KINDS.includes(k) && !['booking_confirmed', 'purchase_confirmed'].includes(k)));

const num = (v, max) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(max, Math.round(n * 10) / 10) : null; };

/**
 * One browser event, bounded and allow-listed; null when it is not acceptable. `ago` (ms before the batch was sent) lets the
 * server date the event without trusting the browser clock. Detail kinds go through sanitizeEvent unchanged.
 */
export function cleanBrowserEvent(raw) {
  const e = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  if (!BROWSER_KINDS.includes(e.kind)) return null;
  // sanitizeEvent only knows the detail kinds; the coarse ones reuse its field rules under a placeholder kind.
  const base = sanitizeEvent({ ...e, kind: 'watch' });
  if (!base) return null;
  // A form-box touch carries only the box NAME inside its component id (`ff-<form>-<name>`, lowercase a-z 0-9 _). Anything else
  // that claims to be one (spaces, an address, a long value) is dropped whole rather than stored.
  if (e.kind === 'form_start' && typeof e.componentId === 'string' && e.componentId.startsWith('ff-') && !FIELD_COMPONENT_RE.test(e.componentId)) return null;
  // The traffic source is a short label or a host: no scheme, no address-like text.
  const source = base.source.replace(/^https?:\/\//i, '');
  const out = { ...base, source: /@/.test(source) ? '' : source, kind: e.kind, ago: Math.min(3_600_000, Math.max(0, Math.round(Number(e.ago) || 0))) };
  if (e.kind === 'watch' || e.kind === 'seek') {
    const from = num(e.from, 86400); const to = num(e.to, 86400);
    if (e.kind === 'watch' && (from === null || to === null || to <= from)) return null;
    if (from !== null) out.from = from;
    if (to !== null) out.to = to;
  }
  return out;
}

/** @returns {{ session:string, events:object[] }|null} */
export function cleanBatch(body) {
  const session = typeof body?.session === 'string' && SESSION_RE.test(body.session) ? body.session : '';
  if (!session || !Array.isArray(body?.events)) return null;
  const events = body.events.slice(0, MAX_BATCH).map((e) => cleanBrowserEvent({ ...(e && typeof e === 'object' ? e : {}), session })).filter(Boolean);
  return events.length ? { session, events } : null;
}

const missingRelation = (error) => !!error && (/^(42P01|42883|PGRST202|PGRST205)$/.test(String(error.code || '')) || /does not exist|could not find the (table|function)|schema cache/i.test(String(error.message || '')));

const RPC_KEYS = ['kind', 'eventId', 'ago', 'device', 'source', 'variant', 'componentId', 'clipId', 'experimentId', 'revision', 'value', 'from', 'to'];
// The stored detail has no provider column, so an embedded video's provider is kept as its component id ("embed-youtube").
const toRpcEvent = (e) => { const x = e.provider && !e.componentId ? { ...e, componentId: `embed-${e.provider}` } : e; return Object.fromEntries(RPC_KEYS.filter((k) => x[k] !== undefined && x[k] !== '' && x[k] !== null).map((k) => [k, x[k]])); };

/**
 * Store a browser batch for a PUBLISHED page. Returns { accepted } (events the page recorded; duplicates by eventId are
 * ignored by the database). Never throws for a missing table.
 */
/** @param {any} db @param {string} pageId @param {any} body @param {string|null} [contactId] */
export async function recordInteractions(db, pageId, body, contactId = null) {
  if (!validPageId(pageId)) throw new HttpError(400, 'BAD_PAGE', 'Bad page id');
  const batch = cleanBatch(body);
  if (!batch) throw new HttpError(400, 'BAD_EVENTS', 'Send a session id and up to 20 events');
  if (!(await pageAcceptsVisitors(db, pageId))) return { accepted: 0, stored: false };   // private, scheduled or ended: nothing is stored
  const contact = await knownContactId(db, pageId, contactId);   // a made-up ?c= id is not stored
  const { data, error } = await db.rpc('record_page_interaction', { p_page_id: pageId, p_session: batch.session, p_events: batch.events.map(toRpcEvent), p_contact_id: contact });
  if (error) {
    if (missingRelation(error)) return { accepted: 0, stored: false };
    throw new HttpError(500, 'DB_ERROR', 'Could not record the events');
  }
  return { accepted: Array.isArray(data) ? data.length : 0, stored: true };
}

/** Heat samples (click / scroll / watch) for a LIVE page, through the service role so the database function need not be anon-callable. Same rules as events. */
/** @param {any} db @param {string} pageId @param {any} body @param {string|null} [contactId] */
export async function recordHeat(db, pageId, body, contactId = null) {
  if (!validPageId(pageId)) throw new HttpError(400, 'BAD_PAGE', 'Bad page id');
  const session = typeof body?.session === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(body.session) ? body.session : '';
  if (!session || !Array.isArray(body?.events) || !body.events.length) throw new HttpError(400, 'BAD_EVENTS', 'Send a session id and up to 40 samples');
  const events = body.events.slice(0, 40).filter((e) => e && typeof e === 'object' && !Array.isArray(e)).map((e) => ({ t: e.t, vp: e.vp, x: e.x, y: e.y, d: e.d, s: e.s, c: typeof e.c === 'string' ? e.c.slice(0, 80) : undefined }));
  if (!events.length) throw new HttpError(400, 'BAD_EVENTS', 'Send a session id and up to 40 samples');
  if (!(await pageAcceptsVisitors(db, pageId))) return { accepted: 0, stored: false };
  const contact = await knownContactId(db, pageId, contactId);
  const { error } = await db.rpc('record_page_heat', { p_page_id: pageId, p_session: session, p_events: events, p_contact_id: contact });
  if (error) { if (missingRelation(error)) return { accepted: 0, stored: false }; throw new HttpError(500, 'DB_ERROR', 'Could not record the samples'); }
  return { accepted: events.length, stored: true };
}

/** The server-only 'lead' row, written by the lead route with the service role after the lead is stored. Best effort. */
/** @param {any} db @param {string} pageId @param {string} session @param {string|null} [contactId] @param {{ variant?: string }} [o] */
export async function recordLeadInteraction(db, pageId, session, contactId = null, { variant = '' } = {}) {
  if (!validPageId(pageId) || typeof session !== 'string' || !SESSION_RE.test(session)) return false;
  const contact = typeof contactId === 'string' && CONTACT_ID_RE.test(contactId) ? contactId : null;
  const row = { page_id: pageId, session_id: session, contact_id: contact, kind: 'lead', detail: {}, ...(/^[A-Za-z0-9_-]{1,40}$/.test(variant) ? { variant } : {}) };
  try { const { error } = await db.from('landing_page_interactions').insert(row); return !error; } catch { return false; }
}

/** Database row -> the flat shape analyticsModel and the Insights panel use (ts in milliseconds). */
export function rowToEvent(r) {
  const d = r?.detail && typeof r.detail === 'object' ? r.detail : {};
  const ts = Date.parse(r?.ts);
  return {
    eventId: r.event_id || `r${r.session_id}${r.kind}${ts}`,
    session: r.session_id, kind: r.kind, ts: Number.isFinite(ts) ? ts : 0,
    contactId: r.contact_id || '', device: r.device || '', source: r.source || '', variant: r.variant || '',
    componentId: d.componentId || '', clipId: d.clipId || '', experimentId: d.experimentId || '', revision: Number(d.revision) || 0,
    value: d.value ?? null, ...(d.from !== undefined ? { from: d.from } : {}), ...(d.to !== undefined ? { to: d.to } : {}),
  };
}

/**
 * Owner read of one page's stored visit events. Only the page's owner gets rows (getOwnedPage answers 404 for anyone else), read with the
 * service role straight from the table (no extra database function). `since` is a Date or ISO string (default 30 days).
 * { available:false } when the table is not migrated.
 */
/** @param {any} db @param {string} userId @param {string} pageId @param {{ since?: Date|string, limit?: number }} [o] */
export async function listInteractions(db, userId, pageId, { since, limit = 5000 } = {}) {
  await getOwnedPage(db, userId, pageId);
  const from = since ? new Date(since) : new Date(Date.now() - 30 * 86_400_000);
  const sinceIso = (Number.isNaN(from.getTime()) ? new Date(Date.now() - 30 * 86_400_000) : from).toISOString();
  const { data, error } = await db.from('landing_page_interactions')
    .select('event_id, session_id, contact_id, kind, detail, device, source, variant, ts')
    .eq('page_id', pageId).gte('ts', sinceIso).order('ts', { ascending: false }).limit(Math.max(1, Math.min(20000, Number(limit) || 5000)));
  if (error) {
    if (missingRelation(error)) return { available: false, rows: [] };
    throw new HttpError(500, 'DB_ERROR', 'Could not load the visit events');
  }
  return { available: true, rows: (data || []).map(rowToEvent).sort((a, b) => a.ts - b.ts) };   // oldest first, whatever order the database answered in
}
