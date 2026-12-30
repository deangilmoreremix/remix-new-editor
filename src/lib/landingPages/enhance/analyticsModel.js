/**
 * Analytics model (VP-091..104): event shape, de-duplication, funnels, watch retention, form conversion/abandonment,
 * scroll depth, device and source breakdowns, and A/B tests with honest uncertainty.
 *
 * Everything works on a flat list of rows { eventId, session, kind, ts, ... } so the same functions serve the
 * server report and the unit tests. A "session" is a pseudonymous id the browser makes for one visit (no cookie, no
 * fingerprint, never joined to a person); `contactId` only exists for a personal link the owner created.
 */

import { sanitizeCues } from './interactive.js';

export const EVENT_KINDS = Object.freeze([
  // existing, stored by landing_page_record_event
  'view', 'play', 'progress_25', 'progress_50', 'progress_75', 'complete', 'cta_click', 'lead', 'like',
  // detail events stored in landing_page_interactions
  'watch', 'seek', 'cue_shown', 'cue_click', 'form_start', 'scroll_25', 'scroll_50', 'scroll_75', 'scroll_100', 'booking_click', 'ab_exposure',
  // only an integration (webhook) may write these; the browser cannot
  'booking_confirmed', 'purchase_confirmed',
]);
export const SERVER_ONLY_KINDS = Object.freeze(['booking_confirmed', 'purchase_confirmed', 'lead']);
export const DETAIL_KINDS = Object.freeze(EVENT_KINDS.filter((k) => !['view', 'play', 'progress_25', 'progress_50', 'progress_75', 'complete', 'cta_click', 'lead', 'like'].includes(k) && !SERVER_ONLY_KINDS.includes(k)));

const clip = (v, n) => String(v ?? '').replace(/[^\w .:/@+-]/g, '').trim().slice(0, n);
const ID = /^[A-Za-z0-9_-]{6,40}$/;

/** A browser-sent detail event, bounded and allow-listed. Returns null when it is not acceptable. */
export function sanitizeEvent(raw) {
  const e = raw && typeof raw === 'object' ? raw : {};
  if (!DETAIL_KINDS.includes(e.kind)) return null;
  if (!ID.test(String(e.eventId || '')) || !ID.test(String(e.session || ''))) return null;
  const value = Number(e.value);
  return {
    eventId: e.eventId, session: e.session, kind: e.kind,
    revision: Math.max(0, Math.floor(Number(e.revision)) || 0),
    componentId: /^[A-Za-z0-9_-]{1,60}$/.test(String(e.componentId || '')) ? e.componentId : '',
    clipId: /^[A-Za-z0-9_-]{1,40}$/.test(String(e.clipId || '')) ? e.clipId : '',
    variant: /^[A-Za-z0-9_-]{1,40}$/.test(String(e.variant || '')) ? e.variant : '',
    experimentId: /^[A-Za-z0-9_-]{1,60}$/.test(String(e.experimentId || '')) ? e.experimentId : '',
    value: Number.isFinite(value) ? Math.max(0, Math.min(86400, Math.round(value * 10) / 10)) : null,
    device: ['mobile', 'tablet', 'desktop'].includes(e.device) ? e.device : '',
    provider: ['youtube', 'vimeo', 'wistia'].includes(e.provider) ? e.provider : '',   // an embedded video's provider (play / watch / seek)
    source: clip(e.source, 80),
  };
}

/**
 * Form box touches are `form_start` rows whose componentId is `ff-<form number>-<box name>`: the NAME of the box (lowercase letters,
 * digits, underscore), never anything typed. No new database column or event kind is needed.
 */
export const FIELD_COMPONENT_RE = /^ff-(\d{1,2})-([a-z][a-z0-9_]{0,31})$/;
export const fieldComponent = (formNo, name) => { const n = String(name ?? '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32); const f = Math.floor(Number(formNo)); return f >= 1 && f <= 99 && /^[a-z]/.test(n) ? `ff-${f}-${n}` : ''; };
export const parseFieldComponent = (id) => { const m = FIELD_COMPONENT_RE.exec(String(id || '')); return m ? { form: `form-${Number(m[1])}`, field: m[2] } : null; };

/** Same eventId twice (a retry, a keepalive resend) counts once. */
export function dedupeEvents(rows) {
  const seen = new Set();
  return (rows || []).filter((r) => { const k = r.eventId || `${r.session}|${r.kind}|${r.componentId || ''}|${r.ts}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

const bySession = (rows) => { const m = new Map(); rows.forEach((r) => { if (!m.has(r.session)) m.set(r.session, []); m.get(r.session).push(r); }); m.forEach((l) => l.sort((a, b) => a.ts - b.ts)); return m; };
// Events are dated by the server minus how long they waited in the browser, so a form start and a lead sent within a moment of
// each other can arrive out of order by a fraction of a second; a lead this close BEFORE the first form start still finishes that form.
const SKEW_MS = 2000;
const rate = (n, d) => (d > 0 ? Math.round((n / d) * 1000) / 10 : null);   // percent with one decimal; null when there is nothing to divide by

/**
 * Views vs eligible sessions (VP-091). A page view is one event; an ELIGIBLE session is one that recorded a view, so every
 * rate below divides by sessions that really loaded the page rather than by clicks that never had a page.
 */
export function visitorSummary(rowsIn) {
  const rows = dedupeEvents(rowsIn);
  const sessions = bySession(rows);
  const eligible = [...sessions.entries()].filter(([, l]) => l.some((r) => r.kind === 'view'));
  return { views: rows.filter((r) => r.kind === 'view').length, eligibleSessions: eligible.length, ignoredSessions: sessions.size - eligible.length };
}

export const FUNNEL_STEPS = Object.freeze([
  { kind: 'view', label: 'Viewed the page' }, { kind: 'play', label: 'Started the video' }, { kind: 'progress_50', label: 'Watched half' }, { kind: 'complete', label: 'Finished the video' }, { kind: 'cta_click', label: 'Clicked a button or booking link', match: (r) => r.kind === 'cta_click' || r.kind === 'booking_click' }, { kind: 'lead', label: 'Submitted the form' },
]);

/**
 * Ordered funnel over ONE cohort: sessions that viewed. A session reaches step N only if it reached steps 1..N-1 earlier
 * (by time). Booking/purchase steps count only integration-confirmed events, never clicks.
 */
export function funnel(rowsIn, steps = FUNNEL_STEPS) {
  const sessions = bySession(dedupeEvents(rowsIn));
  const cohort = [...sessions.values()].filter((l) => l.some((r) => r.kind === 'view'));
  let alive = cohort.map((l) => ({ l, at: -Infinity }));
  const out = [];
  steps.forEach((s, i) => {
    alive = alive.map(({ l, at }) => { const hit = l.find((r) => (s.match ? s.match(r) : r.kind === s.kind) && r.ts >= at); return hit ? { l, at: hit.ts } : null; }).filter(Boolean);
    out.push({ kind: s.kind, label: s.label, sessions: alive.length, rateOfPrevious: i === 0 ? null : rate(alive.length, out[i - 1].sessions), rateOfFirst: rate(alive.length, cohort.length) });
  });
  return { cohort: cohort.length, steps: out };
}

// ---------------------------------------------------------------------------------------------------------------
// watching

/** Merge overlapping [from,to] intervals. */
export function mergeIntervals(list) {
  const s = (list || []).filter((i) => i && i.to > i.from).map((i) => [i.from, i.to]).sort((a, b) => a[0] - b[0]);
  const out = [];
  s.forEach(([a, b]) => { const last = out[out.length - 1]; if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]); });
  return out.map(([from, to]) => ({ from, to }));
}

/**
 * Turn a player trace into the intervals that were actually WATCHED. Trace items: { type: 'play'|'pause'|'tick'|'seek'|'ended', t }.
 * Time only counts between a play and the next pause/seek/end, and only when the playhead advanced like normal playback
 * (a tick more than 2.5s ahead of the last one is a jump, not watching). A seek ends the current stretch and starts a
 * new one at its target.
 */
export function watchedIntervals(trace) {
  const out = []; let from = null; let last = null; let playing = false;
  const close = () => { if (from !== null && last !== null && last > from) out.push({ from, to: last }); from = null; last = null; };
  (trace || []).forEach((e) => {
    const t = Number(e.t); if (!Number.isFinite(t)) return;
    if (e.type === 'play') { close(); playing = true; from = t; last = t; }
    else if (e.type === 'tick') {
      if (!playing) return;
      if (from === null) { from = t; last = t; return; }          // resumed after a seek
      if (t - last > 2.5 || t < last) { close(); from = t; last = t; } else last = t;
    }
    else if (e.type === 'seek') { close(); }                       // the jump itself is not watching
    else if (e.type === 'pause' || e.type === 'ended') { if (from !== null && t >= last && t - last <= 2.5) last = t; close(); playing = false; }
  });
  close();
  return mergeIntervals(out);
}

/** Share of sessions that watched each `step`-second slot (drop-off = where the curve falls). */
export function retentionCurve(sessionIntervals, duration, step = 5) {
  const n = (sessionIntervals || []).length;
  if (!(duration > 0) || !n) return { sessions: n, points: [] };
  const points = [];
  for (let from = 0; from < duration; from += step) {
    const to = Math.min(duration, from + step);
    const watched = sessionIntervals.filter((iv) => iv.some((x) => x.from < to && x.to > from + (to - from) / 2)).length;
    points.push({ from, to, sessions: watched, percent: rate(watched, n) });
  }
  return { sessions: n, points };
}

/** The biggest single drop between neighbouring slots, only when there are enough sessions to mean something. */
export function biggestDropOff(curve, { minSessions = 20 } = {}) {
  if (!curve || curve.sessions < minSessions || curve.points.length < 2) return null;
  let best = null;
  for (let i = 1; i < curve.points.length; i += 1) { const d = (curve.points[i - 1].percent ?? 0) - (curve.points[i].percent ?? 0); if (d > 0 && (!best || d > best.drop)) best = { at: curve.points[i].from, drop: Math.round(d * 10) / 10 }; }
  return best;
}

// ---------------------------------------------------------------------------------------------------------------
// buttons, forms, scrolling, devices, sources

/**
 * Clicks per button id and page revision. `clickRate` ("click rate when shown") is the share of the visits that were SHOWN
 * the button (cue_shown) and also clicked it; it is null while no visit was recorded as shown, never a guess.
 */
export function ctaPerformance(rowsIn) {
  const rows = dedupeEvents(rowsIn);
  const map = new Map();
  rows.filter((r) => ['cta_click', 'cue_click', 'cue_shown'].includes(r.kind)).forEach((r) => {
    const key = `${r.componentId || 'page-button'}|${r.revision || 0}`;
    const e = map.get(key) || { componentId: r.componentId || 'page-button', revision: r.revision || 0, clicks: 0, sessions: new Set(), shown: new Set() };
    if (r.kind === 'cue_shown') e.shown.add(r.session); else { e.clicks += 1; e.sessions.add(r.session); }
    map.set(key, e);
  });
  return [...map.values()].map((e) => {
    const clickedWhenShown = [...e.sessions].filter((s) => e.shown.has(s)).length;
    return { componentId: e.componentId, revision: e.revision, clicks: e.clicks, uniqueSessions: e.sessions.size, shownSessions: e.shown.size, clickRate: rate(clickedWhenShown, e.shown.size) };
  }).sort((a, b) => b.clicks - a.clicks || b.shownSessions - a.shownSessions);
}

/**
 * Which player a coarse video event came from: an embedded video names its provider in the component id (`embed-youtube`), a video file has none.
 */
export const PLAYERS = Object.freeze([{ id: 'file', label: 'Video file' }, { id: 'youtube', label: 'YouTube' }, { id: 'vimeo', label: 'Vimeo' }, { id: 'wistia', label: 'Wistia' }]);
const playerOf = (r) => { const m = /^embed-(youtube|vimeo|wistia)$/.exec(String(r.componentId || '')); return m ? m[1] : 'file'; };
const VIDEO_KINDS = ['play', 'progress_25', 'progress_50', 'progress_75', 'complete', 'watch'];

/**
 * Video engagement per player (HTML5 file, YouTube, Vimeo, Wistia), in visits. A player that was played but never reported where the playhead was
 * (no milestone and no watched stretch) gets `milestones: null`: the dashboard says "unavailable" rather than showing zeros that were never measured.
 * Players nobody used are left out.
 */
export function playerReport(rowsIn) {
  const eligible = [...bySession(dedupeEvents(rowsIn)).values()].filter((l) => l.some((r) => r.kind === 'view'));
  return PLAYERS.map((p) => {
    const mine = eligible.map((l) => l.filter((r) => VIDEO_KINDS.includes(r.kind) && playerOf(r) === p.id));
    const n = (pred) => mine.filter((l) => l.some(pred)).length;
    const plays = n((r) => r.kind === 'play');
    const reported = mine.some((l) => l.some((r) => r.kind !== 'play'));
    const m = (k) => n((r) => r.kind === k);
    return { id: p.id, label: p.label, plays, positionReported: reported, milestones: plays && !reported ? null : [['progress_25', 25], ['progress_50', 50], ['progress_75', 75], ['complete', 100]].map(([k, percent]) => ({ percent, sessions: m(k), rateOfPlays: rate(m(k), plays) })) };
  }).filter((p) => p.plays > 0 || p.positionReported);
}

/**
 * What happened on each PERSONAL LINK (`contactId`), from stored events only (VP-101). It describes activity on the link, not a verified person:
 * someone else may have opened it, and a link opened by a prefetcher or the owner is not a viewer. Links with no recorded visit are absent (not opened).
 */
export function contactEngagement(rowsIn) {
  const out = {};
  const rows = dedupeEvents(rowsIn).filter((r) => r.contactId);
  const visited = new Set(rows.filter((r) => r.kind === 'view').map((r) => `${r.contactId}|${r.session}`));
  rows.forEach((r) => {
    const c = (out[r.contactId] = out[r.contactId] || { contactId: r.contactId, visits: 0, played: false, milestones: [], ctaClicks: 0, bookingClicks: 0, purchaseClicks: 0, leadSubmitted: false, lastSeen: 0 });
    c.lastSeen = Math.max(c.lastSeen, r.ts || 0);
    if (r.kind === 'play') c.played = true;
    const m = { progress_25: 25, progress_50: 50, progress_75: 75, complete: 100 }[r.kind];
    if (m && !c.milestones.includes(m)) c.milestones.push(m);
    if (r.kind === 'cta_click') { if (isPurchaseClick(r)) c.purchaseClicks += 1; else c.ctaClicks += 1; }
    if (r.kind === 'booking_click') c.bookingClicks += 1;
    if (r.kind === 'lead') c.leadSubmitted = true;
  });
  [...visited].forEach((k) => { out[k.split('|')[0]].visits += 1; });
  Object.values(out).forEach((c) => { c.milestones.sort((a, b) => a - b); });
  // a link whose only rows are not visits (no view recorded) was not opened
  return Object.fromEntries(Object.entries(out).filter(([, c]) => c.visits > 0));
}

/** The owner-facing words for one personal link's activity. Always about the LINK, never a named person (identity is not verified). */
export function engagementWords(e) {
  if (!e) return 'Link not opened yet';
  const parts = [`Link opened (${e.visits} visit${e.visits === 1 ? '' : 's'})`, e.played ? 'video played on this link' : 'video not played'];
  if (e.milestones.length) parts.push(`reached ${e.milestones.map((m) => (m === 100 ? 'the end' : `${m}%`)).join(', ')}`);
  if (e.ctaClicks) parts.push(`${e.ctaClicks} button click${e.ctaClicks === 1 ? '' : 's'}`);
  if (e.bookingClicks) parts.push(`${e.bookingClicks} booking link click${e.bookingClicks === 1 ? '' : 's'}`);
  if (e.purchaseClicks) parts.push(`${e.purchaseClicks} checkout link click${e.purchaseClicks === 1 ? '' : 's'}`);
  parts.push(e.leadSubmitted ? 'form sent' : 'no form sent');
  return parts.join(' · ');
}

/** Starts, server-accepted submissions and abandonment. Counts only; never any answer text. */
export function formReport(rowsIn) {
  const sessions = bySession(dedupeEvents(rowsIn));
  let started = 0; let completed = 0;
  sessions.forEach((l) => {
    const s = l.find((r) => r.kind === 'form_start'); const ok = l.find((r) => r.kind === 'lead');
    if (s) started += 1; if (ok && (!s || ok.ts + SKEW_MS >= s.ts)) completed += 1;
  });
  const viewers = [...sessions.values()].filter((l) => l.some((r) => r.kind === 'view')).length;
  const startedAndDone = [...sessions.values()].filter((l) => l.some((r) => r.kind === 'form_start') && l.some((r) => r.kind === 'lead')).length;
  return { viewers, started, completed, abandoned: Math.max(0, started - startedAndDone), conversionOfViewers: rate(completed, viewers), completionOfStarted: rate(startedAndDone, started), abandonmentOfStarted: rate(Math.max(0, started - startedAndDone), started) };
}

/**
 * Where visitors stop in each form. The browser records only how far a visitor got (the number of the box they reached, with
 * form_start rows), never what they typed. For every form: how many visits started it, how many reached each box, and how
 * many stopped at that box without sending (a `lead` after the first box means they finished).
 * @returns {{ forms: { componentId: string, started: number, sent: number, stopped: number, fields: { field: number, reached: number, reachedRate: number|null, stoppedHere: number }[] }[] }}
 */
export function formFieldReport(rowsIn) {
  const sessions = bySession(dedupeEvents(rowsIn));
  const forms = new Map();   // componentId -> [{ furthest, sent }]
  sessions.forEach((l) => {
    const sent = l.find((r) => r.kind === 'lead');
    const per = new Map();
    l.filter((r) => r.kind === 'form_start' && /^form-\d+$/.test(r.componentId || '')).forEach((r) => {
      const v = Math.max(1, Math.floor(Number(r.value)) || 1);
      const cur = per.get(r.componentId) || { furthest: 0, first: r.ts };
      cur.furthest = Math.max(cur.furthest, v); cur.first = Math.min(cur.first, r.ts); per.set(r.componentId, cur);
    });
    per.forEach((p, comp) => { if (!forms.has(comp)) forms.set(comp, []); forms.get(comp).push({ furthest: p.furthest, sent: !!sent && sent.ts + SKEW_MS >= p.first }); });
  });
  return {
    forms: [...forms.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map(([componentId, list]) => {
      const max = Math.max(...list.map((x) => x.furthest));
      const fields = Array.from({ length: max }, (_, i) => {
        const field = i + 1;
        return { field, reached: list.filter((x) => x.furthest >= field).length, reachedRate: rate(list.filter((x) => x.furthest >= field).length, list.length), stoppedHere: list.filter((x) => x.furthest === field && !x.sent).length };
      });
      return { componentId, started: list.length, sent: list.filter((x) => x.sent).length, stopped: list.filter((x) => !x.sent).length, fields };
    }),
  };
}

/**
 * Field-level abandonment (names and counts only). For every form: the visits that touched at least one box, how many sent the
 * form, and for the ones that did not, WHICH BOX WAS TOUCHED LAST before they left. `touched` is the number of visits that touched
 * the box at all. Rows without box-touch events give `{ forms: [] }`: nothing is guessed from the box-number report.
 * @returns {{ forms: { componentId: string, visits: number, sent: number, left: number, fields: { field: string, touched: number, leftHere: number, leftHereRate: number|null }[] }[] }}
 */
export function formFieldAbandonment(rowsIn) {
  const sessions = bySession(dedupeEvents(rowsIn));
  const forms = new Map();   // form -> [{ touched:Set, last, first, sent }]
  sessions.forEach((l) => {
    const sent = l.find((r) => r.kind === 'lead');
    const per = new Map();
    l.filter((r) => r.kind === 'form_start').forEach((r) => {
      const p = parseFieldComponent(r.componentId); if (!p) return;
      const cur = per.get(p.form) || { touched: new Set(), last: '', first: r.ts };
      cur.touched.add(p.field); cur.last = p.field; cur.first = Math.min(cur.first, r.ts); per.set(p.form, cur);
    });
    per.forEach((p, form) => { if (!forms.has(form)) forms.set(form, []); forms.get(form).push({ touched: p.touched, last: p.last, sent: !!sent && sent.ts + SKEW_MS >= p.first }); });
  });
  return {
    forms: [...forms.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map(([componentId, list]) => {
      const names = [...new Set(list.flatMap((x) => [...x.touched]))];
      const left = list.filter((x) => !x.sent);
      const fields = names.map((field) => {
        const leftHere = left.filter((x) => x.last === field).length;
        return { field, touched: list.filter((x) => x.touched.has(field)).length, leftHere, leftHereRate: rate(leftHere, left.length) };
      }).sort((a, b) => b.leftHere - a.leftHere || b.touched - a.touched || a.field.localeCompare(b.field));
      return { componentId, visits: list.length, sent: list.length - left.length, left: left.length, fields };
    }),
  };
}

/**
 * Timed button / hotspot / form / question cues of the interactive video: per cue, the visits it was SHOWN to, how many of those
 * clicked (or answered) it, and the click rate. The rate is null while nothing was recorded as shown, never a guess. A click
 * from a visit with no recorded "shown" is counted in `clicks` but not in the rate. `cues` (optional, from the page config:
 * [{ id, type, label }]) adds the cue's type and label; ids unknown to it are still reported by id.
 * @param {any[]} rowsIn
 * @param {{ cues?: { id: string, type?: string, label?: string }[] }} [o]
 * @returns {{ id: string, componentId: string, type: string, label: string, shown: number, clickedWhenShown: number, clicks: number, clickRate: number|null, auto: boolean }[]}
 */
export function cueReport(rowsIn, { cues = [] } = {}) {
  const rows = dedupeEvents(rowsIn);
  const meta = new Map((cues || []).filter((c) => c && c.id).map((c) => [`cue-${c.id}`, c]));
  const map = new Map();
  const entry = (id) => { if (!map.has(id)) map.set(id, { shown: new Set(), clicked: new Set(), clicks: 0 }); return map.get(id); };
  rows.forEach((r) => {
    const id = r.componentId || '';
    if (r.kind === 'cue_shown' && /^(cue-|video-button)/.test(id)) entry(id).shown.add(r.session);
    else if (r.kind === 'cue_click' && /^(cue-|answer-)/.test(id)) { const key = id.startsWith('answer-') ? `cue-${id.slice(7)}` : id; const e = entry(key); e.clicks += 1; e.clicked.add(r.session); }
    else if (r.kind === 'cta_click' && id === 'video-button') { const e = entry(id); e.clicks += 1; e.clicked.add(r.session); }
  });
  // `video-button` clicks also come from cue buttons (they count there under their own id), so it is listed only when it was shown
  return [...map.entries()].filter(([id, e]) => id !== 'video-button' || e.shown.size > 0).map(([componentId, e]) => {
    const m = meta.get(componentId);
    const clickedWhenShown = [...e.clicked].filter((s) => e.shown.has(s)).length;
    const type = m?.type || (componentId === 'video-button' ? 'cta' : '');
    return { id: componentId.replace(/^cue-/, ''), componentId, type, label: m?.label || '', shown: e.shown.size, clickedWhenShown, clicks: e.clicks, clickRate: rate(clickedWhenShown, e.shown.size), auto: type === 'form' };
  }).sort((a, b) => b.shown - a.shown || b.clicks - a.clicks || a.componentId.localeCompare(b.componentId));
}

/** The video cues saved in a page's design ({ id, type, label } only), so the cue report can name them. Never throws. */
export function cuesInPuck(puck) {
  /** @type {{ id: string, type: string, label: string }[]} */
  const out = []; const seen = new Set();
  const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 12 || out.length >= 60) return;
    if (Array.isArray(node)) { node.forEach((n) => walk(n, depth + 1)); return; }
    Object.entries(node).forEach(([k, v]) => {
      if (k === 'viewerCues' || k === 'cues') {
        let list = v; if (typeof v === 'string') { try { list = JSON.parse(v); } catch { list = []; } }
        sanitizeCues(list).forEach((c) => { if (!seen.has(c.id)) { seen.add(c.id); out.push({ id: c.id, type: c.type, label: c.label }); } });
      } else walk(v, depth + 1);
    });
  };
  try { walk(puck, 0); } catch { /* no cues */ }
  return out;
}

export function scrollDepth(rowsIn) {
  const sessions = bySession(dedupeEvents(rowsIn)); const viewers = [...sessions.values()].filter((l) => l.some((r) => r.kind === 'view'));
  return [25, 50, 75, 100].map((m) => { const n = viewers.filter((l) => l.some((r) => r.kind === `scroll_${m}`)).length; return { milestone: m, sessions: n, percent: rate(n, viewers.length) }; });
}

const countBy = (rows, f) => { const m = new Map(); rows.forEach((r) => { const k = f(r) || 'Unknown'; m.set(k, (m.get(k) || 0) + 1); }); return [...m.entries()].map(([name, sessions]) => ({ name, sessions })).sort((a, b) => b.sessions - a.sessions); };
const viewRows = (rowsIn) => dedupeEvents(rowsIn).filter((r) => r.kind === 'view');
export const deviceReport = (rows) => countBy(viewRows(rows), (r) => r.device);
export const sourceReport = (rows) => countBy(viewRows(rows), (r) => r.source || 'Direct or unknown');

// ---------------------------------------------------------------------------------------------------------------
// A/B tests

const hash32 = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16; return h >>> 0; };
/** Stable assignment: the same session always gets the same arm for the same experiment, split by weights. */
export function assignVariant(session, experimentId, arms) {
  const list = (arms || []).filter((a) => a && a.id && a.weight > 0);
  if (!list.length) return null;
  const total = list.reduce((s, a) => s + a.weight, 0);
  let x = (hash32(`${experimentId}:${session}`) / 0x100000000) * total;
  for (const a of list) { if (x < a.weight) return a.id; x -= a.weight; }
  return list[list.length - 1].id;
}

/** Wilson score interval for a proportion (95%). */
export function wilson(successes, n, z = 1.96) {
  if (!(n > 0)) return { low: null, high: null };
  const p = successes / n; const d = 1 + (z * z) / n; const c = p + (z * z) / (2 * n); const m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return { low: Math.round(((c - m) / d) * 1000) / 10, high: Math.round(((c + m) / d) * 1000) / 10 };
}

/**
 * Per-arm exposures, conversions and intervals. A "winner" is named only when BOTH arms have enough exposures and
 * conversions AND the 95% intervals do not overlap; otherwise `winner` is null with the reason. No lift is estimated.
 */
export function abReport(rowsIn, { experimentId, arms, goal = 'lead', minExposures = 100, minConversions = 10, experiments = [] } = {}) {
  // An exposure belongs to this experiment when it names it. A legacy exposure (no experimentId, only an arm id) is
  // attributed only when no OTHER experiment uses that arm id; otherwise it is ambiguous and left out rather than pooled.
  const others = (experiments || []).filter((x) => x && x.id !== experimentId);
  const ambiguous = (arm) => others.some((x) => (x.arms || []).some((a) => a.id === arm));
  const mine = (r) => (r.experimentId ? r.experimentId === experimentId : !ambiguous(r.variant));
  const sessions = bySession(dedupeEvents(rowsIn));
  const stats = new Map((arms || []).map((a) => [a.id, { id: a.id, exposures: 0, conversions: 0 }]));
  sessions.forEach((l) => {
    const exp = l.find((r) => r.kind === 'ab_exposure' && r.variant && stats.has(r.variant) && mine(r));
    if (!exp) return;
    const s = stats.get(exp.variant); s.exposures += 1;
    if (l.some((r) => r.kind === goal && r.ts >= exp.ts)) s.conversions += 1;
  });
  const list = [...stats.values()].map((s) => ({ ...s, rate: rate(s.conversions, s.exposures), interval: wilson(s.conversions, s.exposures) }));
  const enough = list.length >= 2 && list.every((s) => s.exposures >= minExposures && s.conversions >= minConversions);
  let winner = null; let note = '';
  if (list.length < 2) note = 'An experiment needs at least two variants.';
  else if (!enough) note = `Not enough data yet: each variant needs ${minExposures} visitors and ${minConversions} results. Keep the test running.`;
  else {
    const sorted = [...list].sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0));
    if (sorted[0].interval.low > sorted[1].interval.high) { winner = sorted[0].id; note = 'The ranges do not overlap. Review the result before you switch.'; } else note = 'The results are too close to call. Keep testing.';
  }
  return { experimentId, goal, arms: list, winner, note };
}

// ---------------------------------------------------------------------------------------------------------------
// recommendations (rule based, with their evidence)

/** Observations the owner can act on. Each one states the numbers behind it and the sample size; none promises a lift. */
export function recommendations({ funnelReport, retention, forms, scroll, devices, totalsOnly = false }) {
  const out = []; const n = funnelReport?.cohort || 0;
  if (n < 30) return [{ id: 'sample', text: `Only ${n} ${totalsOnly ? 'views' : 'visits'} so far. Reports become useful around 30 or more.`, evidence: { visits: n } }];
  const step = (k) => funnelReport.steps.find((s) => s.kind === k);
  if (step('play') && step('play').rateOfFirst < 30) out.push({ id: 'low-play', text: `${totalsOnly ? `Only ${step('play').rateOfFirst} plays per 100 views` : `Only ${step('play').rateOfFirst}% of visitors start the video`}. Try a clearer picture or a shorter first line above it.`, evidence: { visits: n, started: step('play').sessions } });
  const drop = biggestDropOff(retention);
  if (drop) out.push({ id: 'drop-off', text: `Most viewers stop around ${Math.round(drop.at)}s (${drop.drop} points fewer than the slot before). Look at what happens there.`, evidence: { at: drop.at, sessions: retention.sessions } });
  if (forms && forms.started >= 10 && forms.abandonmentOfStarted > 50) out.push({ id: 'form-abandon', text: `${forms.abandonmentOfStarted}% of people who start the form do not finish it. Try fewer required boxes.`, evidence: { started: forms.started } });
  const d100 = scroll?.find((s) => s.milestone === 50);
  if (d100 && d100.percent !== null && d100.percent < 25) out.push({ id: 'low-scroll', text: `Only ${d100.percent}% scroll halfway down. Put the most important section higher up.`, evidence: { visits: n } });
  const mobile = devices?.find((d) => d.name === 'mobile'); const total = (devices || []).reduce((s, d) => s + d.sessions, 0);
  if (mobile && total >= 30 && mobile.sessions / total > 0.5) out.push({ id: 'mobile-heavy', text: `${Math.round((mobile.sessions / total) * 100)}% of visits are on phones. Check the page in the mobile preview.`, evidence: { visits: total } });
  return out.length ? out : [{ id: 'none', text: 'No clear problems found with this much data.', evidence: { visits: n } }];
}

/** Consent gate for the browser collector: honours Do Not Track and an explicit opt-out. */
export const trackingAllowed = ({ doNotTrack = false, optedOut = false } = {}) => !doNotTrack && !optedOut;

/** A click on a hosted-checkout link. Stored as a `cta_click` whose component id starts with `purchase-` (the stored kinds are a fixed list), and reported on its own: it is never counted as a button click or a sale. */
export const PURCHASE_PREFIX = 'purchase-';
export const isPurchaseClick = (r) => r?.kind === 'cta_click' && String(r.componentId || '').startsWith(PURCHASE_PREFIX);

/**
 * The owner's headline numbers, counted from the stored events only (VP-091). A "unique visitor" is one visit session: the random id a
 * browser keeps for one visit (no cookie, no fingerprint, never tied to a person), so the same person coming back in a new session counts again.
 * Only sessions that recorded a view count, so an event with no page behind it never inflates a rate.
 *  - completion rate = visits that finished the video / visits that pressed play
 *  - lead conversion rate = visits with a server-stored lead / visits
 * Booking and purchase CLICKS are interest, counted apart from button clicks; bookings and purchases themselves are counted only from
 * integration-confirmed events (`booking_confirmed`, `purchase_confirmed`) and are never added to the conversions.
 */
export function performanceSummary(rowsIn) {
  const rows = dedupeEvents(rowsIn);
  const eligible = [...bySession(rows).values()].filter((l) => l.some((r) => r.kind === 'view'));
  const n = (pred) => eligible.filter((l) => l.some(pred)).length;
  const clicks = (pred) => eligible.reduce((t, l) => t + l.filter(pred).length, 0);
  const kind = (k) => (r) => r.kind === k;
  const visitors = eligible.length;
  const plays = n(kind('play')); const completes = n(kind('complete')); const leads = n(kind('lead'));
  const milestones = [['progress_25', 25], ['progress_50', 50], ['progress_75', 75], ['complete', 100]].map(([k, percent]) => { const sessions = n(kind(k)); return { percent, sessions, rateOfPlays: rate(sessions, plays) }; });
  return {
    pageViews: eligible.reduce((t, l) => t + l.filter(kind('view')).length, 0), uniqueVisitors: visitors,
    videoPlays: plays, completes, milestones,
    ctaClicks: clicks((r) => r.kind === 'cta_click' && !isPurchaseClick(r)), bookingClicks: clicks(kind('booking_click')), purchaseClicks: clicks(isPurchaseClick),
    leads, bookingsConfirmed: clicks(kind('booking_confirmed')), purchasesConfirmed: clicks(kind('purchase_confirmed')),
    playRate: rate(plays, visitors), completionRate: rate(completes, plays), leadConversionRate: rate(leads, visitors),
  };
}

