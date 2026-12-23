/**
 * Editing helpers for the visual cue timeline (Video Pages editor, "Interactive moments").
 *
 * Pure functions, no React. They read and write the SAME stored shape the player and its validator use: a JSON text
 * holding a list of cues `{ id, type, start, end, label, action?, x?, y?, ... }` (see enhance/interactive.js). The
 * validator there (`sanitizeCues`, `sanitizeAction`) stays the single source of truth for what a visitor will see:
 * `cueProblems` asks it, so the editor can never promise a moment the player would silently drop.
 *
 * The editor keeps unfinished moments (for example a button with no link yet) in the stored list, exactly as a
 * hand-typed list could; the player drops them until they are complete, and the editor says so in plain words.
 * Unknown properties on a cue are kept untouched, so older pages round-trip without losing anything.
 */
import { CUE_TYPES, MAX_CUES, sanitizeCues, sanitizeAction, anchorOf } from './interactive.js';

export const STEP = 0.1;                       // one arrow-key press, and the smallest cue length
export const BIG_STEP = 1;                     // Shift + arrow
export const MAX_JSON_CHARS = 20000;           // the player ignores longer text (parseJson in puck/interactiveLayer.jsx)
export const MAX_TIME = 86400;
/** Types with a time window the editor lets you resize. Chapters and end screens are single moments. */
export const WINDOW_TYPES = Object.freeze(['cta', 'hotspot', 'form', 'question']);
export const TYPE_NAMES = Object.freeze({ cta: 'Button', hotspot: 'Hotspot', form: 'Form', question: 'Question', chapter: 'Chapter', end: 'End screen' });
export const ACTION_TYPES = Object.freeze({ cta: ['link', 'scroll'], hotspot: ['link', 'scroll', 'seek'], end: ['link', 'scroll'] });

export const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const finite = (n) => Number.isFinite(Number(n));

/** The most a time may be: the clip length when it is known, else a day. */
export const limitOf = (duration) => (Number(duration) > 0 ? round1(Number(duration)) : MAX_TIME);
export const clampTime = (t, duration) => Math.max(0, Math.min(round1(finite(t) ? t : 0), limitOf(duration)));

/** @returns {{ cues: object[], error: string }} the stored text as a list; `error` says in words why it cannot be edited visually. */
export function parseCueText(value) {
  if (Array.isArray(value)) return checkList(value);
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s) return { cues: [], error: '' };
  if (s.length > MAX_JSON_CHARS) return { cues: [], error: `This text is longer than ${MAX_JSON_CHARS} characters, so the page ignores it. Shorten it in the Advanced box.` };
  let parsed;
  try { parsed = JSON.parse(s); } catch (e) { return { cues: [], error: `This is not valid JSON (${String(e?.message || 'parse error').slice(0, 120)}). The page ignores it until it is fixed in the Advanced box.` }; }
  return checkList(parsed);
}
function checkList(list) {
  if (!Array.isArray(list)) return { cues: [], error: 'This must be a list, written like [ { … }, { … } ]. The page ignores it until it is fixed in the Advanced box.' };
  const bad = list.findIndex((c) => !c || typeof c !== 'object' || Array.isArray(c));
  if (bad !== -1) return { cues: [], error: `Item ${bad + 1} is not a moment (an object with a "type" and a "start"). Fix it in the Advanced box.` };
  return { cues: list.map((c) => ({ ...c })), error: '' };
}

/** The list as the stored text. An empty list is stored as an empty string (the same as "none"). */
export function serializeCues(cues) {
  const list = Array.isArray(cues) ? cues : [];
  return list.length ? JSON.stringify(list) : '';
}

const startOf = (c) => (finite(c?.start) ? Number(c.start) : 0);
const endOf = (c) => (finite(c?.end) && Number(c.end) > startOf(c) ? Number(c.end) : 0);
/** Stable order by start time (ties keep their place). */
export const sortCues = (cues) => cues.map((c, i) => [c, i]).sort((a, b) => startOf(a[0]) - startOf(b[0]) || a[1] - b[1]).map((x) => x[0]);

/** The lowest unused id of the form `type-N` (ids are letters, digits, - and _). */
export function nextId(cues, type) {
  const used = new Set(cues.map((c) => String(c?.id ?? '')));
  for (let n = 1; n < 1000; n++) { const id = `${type}-${n}`; if (!used.has(id)) return id; }
  return `${type}-${Date.now()}`;
}

const DEFAULTS = {
  cta: { label: 'Book a call', action: { kind: 'scroll', value: '#lead' } },
  hotspot: { label: 'Look here', x: 0.5, y: 0.5, action: { kind: 'scroll', value: '#lead' } },
  form: { label: 'Get the free guide' },
  question: { label: 'Which fits you best?', choices: ['Option A', 'Option B'] },
  chapter: { label: 'New chapter' },
  end: { label: 'Thanks for watching' },
};

/** A new moment at `at` seconds. Buttons and hotspots get a 5 second window; the rest are single moments. */
export function makeCue(type, { at = 0, duration = 0, cues = [] } = {}) {
  if (!CUE_TYPES.includes(type)) throw new Error(`Unknown moment type: ${type}`);
  const lim = limitOf(duration);
  const base = JSON.parse(JSON.stringify(DEFAULTS[type]));
  let start = type === 'end' ? 0 : Math.min(clampTime(at, duration), Math.max(0, round1(lim - STEP)));
  let end = 0;
  if (type === 'cta' || type === 'hotspot') {
    end = round1(start + 5);
    if (end > lim) { end = lim; start = Math.max(0, round1(Math.min(start, lim - 1))); }
    if (end <= start) end = 0;
  }
  return { id: nextId(cues, type), type, start, end, ...base };
}

/** @returns {{ cues: object[], id: string, error: string }} */
export function addCue(cues, type, opts = {}) {
  if (cues.length >= MAX_CUES) return { cues, id: '', error: `A video can have at most ${MAX_CUES} moments. Delete one first.` };
  const cue = makeCue(type, { ...opts, cues });
  return { cues: sortCues([...cues, cue]), id: cue.id, error: '' };
}

/** A copy one second later (kept inside the clip), with its own id. */
export function duplicateCue(cues, id, duration = 0) {
  const src = cues.find((c) => c.id === id);
  if (!src) return { cues, id: '', error: 'Nothing is selected to duplicate.' };
  if (cues.length >= MAX_CUES) return { cues, id: '', error: `A video can have at most ${MAX_CUES} moments. Delete one first.` };
  const copy = JSON.parse(JSON.stringify(src));
  const len = endOf(src) ? endOf(src) - startOf(src) : 0;
  const lim = limitOf(duration);
  const start = src.type === 'end' ? startOf(src) : Math.max(0, Math.min(round1(startOf(src) + 1), round1(lim - Math.max(len, STEP))));
  copy.id = nextId(cues, String(src.type || 'cue'));
  copy.start = start;
  if (len) copy.end = round1(start + len); else if ('end' in copy) copy.end = 0;
  return { cues: sortCues([...cues, copy]), id: copy.id, error: '' };
}

export const deleteCue = (cues, id) => cues.filter((c) => c.id !== id);

/** Replace some fields of one cue. Times are rounded to 0.1 and kept inside the clip; an end before the start becomes "until the end". */
export function updateCue(cues, id, patch, duration = 0) {
  const lim = limitOf(duration);
  const next = cues.map((c) => {
    if (c.id !== id) return c;
    const m = { ...c, ...patch };
    if ('start' in patch) m.start = Math.min(clampTime(m.start, duration), Math.max(0, round1(lim - (m.type === 'end' ? 0 : STEP))));
    if ('end' in patch || 'start' in patch) {
      const e = finite(m.end) && Number(m.end) > 0 ? Math.min(round1(m.end), lim) : 0;
      m.end = e > m.start ? e : 0;
    }
    return m;
  });
  return 'start' in patch ? sortCues(next) : next;
}

/** Move a cue so it starts at `start`, keeping its length. A window is stopped at the end of the clip instead of being cut short. */
export function moveCue(cues, id, start, duration = 0) {
  const c = cues.find((x) => x.id === id);
  if (!c || c.type === 'end') return cues;
  const lim = limitOf(duration);
  const len = endOf(c) ? round1(endOf(c) - startOf(c)) : 0;
  const s = Math.max(0, Math.min(round1(finite(start) ? start : 0), round1(lim - Math.max(len, STEP))));
  return sortCues(cues.map((x) => (x.id === id ? { ...x, start: s, ...(len ? { end: round1(s + len) } : {}) } : x)));
}

/** Move one edge. The start cannot pass the end, the end stays at least 0.1 s after the start; both stay inside the clip. */
export function resizeCue(cues, id, edge, t, duration = 0) {
  const c = cues.find((x) => x.id === id);
  if (!c || !WINDOW_TYPES.includes(c.type)) return cues;
  const lim = limitOf(duration);
  const s = startOf(c); const e = endOf(c);
  if (edge === 'start') {
    const ns = Math.max(0, Math.min(round1(t), e ? round1(e - STEP) : round1(lim - STEP)));
    return sortCues(cues.map((x) => (x.id === id ? { ...x, start: ns } : x)));
  }
  const ne = Math.min(lim, Math.max(round1(t), round1(s + STEP)));
  return cues.map((x) => (x.id === id ? { ...x, end: ne > s ? ne : 0 } : x));
}

/**
 * Keyboard step. mode 'move' shifts the whole cue, 'end' and 'start' move one edge. An open-ended cue (no end) gets its end
 * created one second after its start the first time its end is moved.
 */
export function nudgeCue(cues, id, delta, mode = 'move', duration = 0) {
  const c = cues.find((x) => x.id === id);
  if (!c) return cues;
  if (mode === 'move') return moveCue(cues, id, startOf(c) + delta, duration);
  if (!WINDOW_TYPES.includes(c.type)) return cues;
  if (mode === 'start') return resizeCue(cues, id, 'start', startOf(c) + delta, duration);
  return resizeCue(cues, id, 'end', (endOf(c) || round1(startOf(c) + 1)) + delta, duration);
}

/** Where a cue sits on the strip: `open` cues stay up until the end of the clip, `point` cues are single moments. */
export function cueSpan(cue, duration) {
  const lim = limitOf(duration);
  if (cue.type === 'end') return { from: lim, to: lim, open: false, point: true, pinned: true };
  const from = Math.min(startOf(cue), lim);
  if (!WINDOW_TYPES.includes(cue.type)) return { from, to: from, open: false, point: true, pinned: false };
  const e = endOf(cue);
  return e ? { from, to: Math.min(e, lim), open: false, point: false, pinned: false } : { from, to: lim, open: true, point: false, pinned: false };
}

/**
 * Overlap handling for drawing: cues that share time go on separate rows (a row is reused once its last cue is over),
 * `minGap` is the least time a bar occupies so a tiny bar never hides another. Overlap itself is allowed (hotspots and a
 * button can show together), it is only stacked so nothing is hidden.
 * @returns {{ rows: Record<string, number>, count: number }}
 */
export function layoutRows(cues, duration, { minGap = 0 } = {}) {
  const rows = {}; const ends = [];
  const gap = minGap > 0 ? minGap : limitOf(duration) * 0.02;
  const items = cues.map((c, i) => ({ c, i, span: cueSpan(c, duration) })).sort((a, b) => a.span.from - b.span.from || a.i - b.i);
  items.forEach(({ c, span }) => {
    const to = Math.max(span.to, span.from + gap);
    let r = ends.findIndex((last) => last <= span.from);
    if (r === -1) { r = ends.length; ends.push(0); }
    ends[r] = to; rows[c.id] = r;
  });
  return { rows, count: Math.max(1, ends.length) };
}

/** Times of other cues that overlap this cue's window (for the "only one form shows at a time" note). */
export function overlapsOf(cues, id, duration = 0) {
  const me = cues.find((c) => c.id === id);
  if (!me || me.type === 'end') return [];
  const a = cueSpan(me, duration);
  return cues.filter((o) => o.id !== id && o.type !== 'end' && (() => { const b = cueSpan(o, duration); return a.from < Math.max(b.to, b.from + STEP) && b.from < Math.max(a.to, a.from + STEP); })());
}

/**
 * Plain-language reasons a moment will not reach visitors, or [] when the player would show it. The verdict comes
 * from the real validator; the reasons only explain it.
 */
export function cueProblems(cue, { duration = 0, cues = [] } = {}) {
  const out = [];
  if (!cue || !CUE_TYPES.includes(cue.type)) return ['This type of moment is not known, so the page ignores it.'];
  const label = String(cue.label ?? '').trim();
  const needsAction = cue.type === 'cta' || cue.type === 'hotspot';
  if (needsAction || cue.type === 'chapter') { if (!label) out.push(`Add ${cue.type === 'chapter' ? 'a chapter name' : 'the text people read'}.`); }
  if (needsAction) {
    const raw = cue.action;
    if (!sanitizeAction(raw)) out.push(actionHint(raw));
    else if (cue.type === 'cta' && sanitizeAction(raw).kind === 'seek') out.push('A button cannot jump in the video. Use a link or a page anchor (or use a hotspot).');
  }
  if (finite(cue.start) && Number(duration) > 0 && Number(cue.start) > Number(duration)) out.push(`It starts after the end of the video (${round1(duration)} s).`);
  if (!out.length && sanitizeCues([cue], { duration }).length === 0) out.push('The page ignores this moment.');
  if (!out.length && cue.type === 'form' && overlapsOf(cues, cue.id, duration).some((o) => o.type === 'form')) out.push('Another form is on screen at the same time. Only the first is shown.');
  return out;
}

/** Why an action is not accepted, in words. */
export function actionHint(raw) {
  const a = raw && typeof raw === 'object' ? raw : {};
  if (a.kind === 'link') return 'Use a link that starts with https://, mailto: or tel:.';
  if (a.kind === 'scroll') return 'Use a page anchor such as #lead (a # then letters, digits, - or _).';
  if (a.kind === 'seek') return 'Use a number of seconds (0 to 86400).';
  return 'Choose where the click goes: a link, a page anchor or a time in the video.';
}

/** The anchor, link or time of an action as a short label, for the bar's tooltip. */
export function actionSummary(action) {
  const a = sanitizeAction(action);
  if (!a) return '';
  return a.kind === 'seek' ? `jumps to ${a.value} s` : a.kind === 'scroll' ? `goes to ${anchorOf(a.value)}` : `opens ${a.value}`;
}

/** Number of moments the page ignores (for the summary line). */
export const problemCount = (cues, duration = 0) => cues.filter((c) => cueProblems(c, { duration, cues }).length).length;

/** The value of a time box: '' means none, otherwise rounded to 0.1. */
export const timeFromInput = (text) => { const s = String(text ?? '').trim().replace(',', '.'); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? round1(n) : NaN; };

/** Format seconds as m:ss.s for the readouts. */
export function formatTime(sec) {
  const t = Math.max(0, round1(sec));
  const m = Math.floor(t / 60); const s = round1(t - m * 60);
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

/** Ruler tick spacing so there are roughly 4 to 8 labelled ticks. */
export function tickStep(duration) {
  const d = limitOf(duration);
  for (const s of [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600]) if (d / s <= 8) return s;
  return 3600;
}
