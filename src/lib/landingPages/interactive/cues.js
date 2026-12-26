/**
 * Interactive video cues for a published page: timed buttons, hotspots over the picture, timed lead forms, chapters,
 * choose-your-path branching, an end screen, a playlist and clickable captions.
 *
 * Stored in the page config under `interactive` (classic pages) or the editor data's root props `interactive` (editable
 * pages). Everything is an allow-listed field, text is clipped and always rendered as text (never HTML), and every link
 * must be https (the same safeUrl the rest of the page uses, narrowed to https). The config is PUBLIC: nothing private
 * (webhooks, e-mail addresses, list ids) belongs in it.
 *
 * Timing is pure: a cue is active when start <= t < end (end 0 = until the video ends), so a seek, a replay or a jump from
 * a branch always lands on the right state with nothing to undo.
 */
import { safeUrl } from '../templates.js';
import { sanitizeFormDef } from './forms.js';
import { questionOptions } from '../enhance/interactive.js';

export const MAX = Object.freeze({ ctas: 8, hotspots: 12, forms: 3, questions: 4, chapters: 30, branches: 6, choices: 4, captions: 400, playlist: 12 });
const MAX_SECONDS = 86400;

const clip = (v, n) => String(v ?? '').replace(/\p{Cc}/gu, ' ').trim().slice(0, n);
const secs = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(Math.min(n, MAX_SECONDS) * 10) / 10 : 0; };
const pct = (v, lo = 0, hi = 100) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.min(hi, Math.max(lo, n)) * 10) / 10 : lo; };
/** https links only: interactive cues never open http, mailto, tel or script URLs. */
export const httpsUrl = (v) => { const u = safeUrl(v); return /^https:\/\//i.test(u) ? u : ''; };
const ID_RE = /[^A-Za-z0-9_-]/g;

function ids(prefix) {
  const taken = new Set();
  return (raw) => {
    let id = String(raw ?? '').replace(ID_RE, '').slice(0, 40) || `${prefix}${taken.size + 1}`;
    while (taken.has(id)) id += '_';
    taken.add(id);
    return id;
  };
}

const list = (v, max) => (Array.isArray(v) ? v.slice(0, max * 3) : []);

/** Keep only well-formed cues. Returns null when nothing survives, so a page without cues has no `interactive` key at all. */
export function sanitizeInteractive(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  if (!r) return null;
  const out = {};

  const ctaId = ids('c');
  const ctas = [];
  for (const c of list(r.ctas, MAX.ctas)) {
    const label = clip(c?.label, 60); const url = httpsUrl(c?.url);
    if (!label || !url || ctas.length >= MAX.ctas) continue;
    ctas.push({ id: ctaId(c?.id), label, url, start: secs(c?.start), end: secs(c?.end) > secs(c?.start) ? secs(c?.end) : 0, style: c?.style === 'secondary' ? 'secondary' : 'primary' });
  }
  if (ctas.length) out.ctas = ctas;

  const hotId = ids('h');
  const hotspots = [];
  for (const h of list(r.hotspots, MAX.hotspots)) {
    const label = clip(h?.label, 60); const url = httpsUrl(h?.url);
    if (!label || !url || hotspots.length >= MAX.hotspots) continue;
    const x = pct(h?.x); const y = pct(h?.y);
    const w = Math.min(pct(h?.w, 2, 100), 100 - x) || 2; const hh = Math.min(pct(h?.h, 2, 100), 100 - y) || 2;
    hotspots.push({ id: hotId(h?.id), label, url, start: secs(h?.start), end: secs(h?.end) > secs(h?.start) ? secs(h?.end) : 0, x, y, w: Math.max(2, w), h: Math.max(2, hh) });
  }
  if (hotspots.length) out.hotspots = hotspots;

  const formId = ids('f');
  const forms = [];
  for (const f of list(r.forms, MAX.forms)) {
    if (forms.length >= MAX.forms) break;
    const fid = formId(f?.id);
    const def = sanitizeFormDef({ ...(f?.form && typeof f.form === 'object' ? f.form : {}), id: fid });
    if (def) forms.push({ id: fid, start: secs(f?.start), pause: f?.pause !== false, form: def });
  }
  if (forms.length) out.forms = forms;

  // VP-064 Interactive questions: a question over the video with answer buttons or a short text box and an optional consent
  // tick. The answer goes to the page's lead route (the same path as every form), never into analytics.
  const qId = ids('q');
  const questions = [];
  for (const q of list(r.questions, MAX.questions)) {
    const label = clip(q?.label, 120);
    if (!label || questions.length >= MAX.questions) continue;
    const opts = questionOptions({ choices: Array.isArray(q?.choices) ? q.choices : String(q?.choices ?? '').split(/\r?\n|\|/), consent: q?.consent, answer: q?.answer });
    questions.push({ id: qId(q?.id), label, start: secs(q?.start), pause: q?.pause !== false, ...opts });
  }
  if (questions.length) out.questions = questions;

  const chId = ids('ch');
  const chapters = [];
  for (const c of list(r.chapters, MAX.chapters)) {
    const title = clip(c?.title, 80);
    if (!title || chapters.length >= MAX.chapters) continue;
    chapters.push({ id: chId(c?.id), t: secs(c?.t), title });
  }
  chapters.sort((a, b) => a.t - b.t);
  if (chapters.length) out.chapters = chapters;

  const brId = ids('b');
  const branches = [];
  for (const b of list(r.branches, MAX.branches)) {
    const prompt = clip(b?.prompt, 100);
    const choices = list(b?.choices, MAX.choices).map((c) => ({ label: clip(c?.label, 60), to: secs(c?.to) })).filter((c) => c.label).slice(0, MAX.choices);
    if (!prompt || choices.length < 2 || branches.length >= MAX.branches) continue;
    branches.push({ id: brId(b?.id), prompt, start: secs(b?.start), choices });
  }
  if (branches.length) out.branches = branches;

  const e = r.endScreen && typeof r.endScreen === 'object' ? r.endScreen : null;
  if (e) {
    const title = clip(e.title, 80); const text = clip(e.text, 200); const ctaLabel = clip(e.ctaLabel, 60); const ctaUrl = httpsUrl(e.ctaUrl);
    if (title || text || (ctaLabel && ctaUrl)) out.endScreen = { title, text, ctaLabel: ctaLabel && ctaUrl ? ctaLabel : '', ctaUrl: ctaLabel && ctaUrl ? ctaUrl : '', replayLabel: clip(e.replayLabel, 40) || 'Watch again' };
  }

  const plId = ids('p');
  const playlist = [];
  for (const p of list(r.playlist, MAX.playlist)) {
    const title = clip(p?.title, 80); const url = httpsUrl(p?.url);
    if (!title || !url || playlist.length >= MAX.playlist) continue;
    playlist.push({ id: plId(p?.id), title, url, poster: httpsUrl(p?.poster) });
  }
  if (playlist.length) out.playlist = playlist;

  const captions = [];
  for (const c of list(r.captions, MAX.captions)) {
    const text = clip(c?.text, 200);
    const start = secs(c?.start);
    if (!text || captions.length >= MAX.captions) continue;
    captions.push({ start, end: secs(c?.end) > start ? secs(c?.end) : start + 4, text });
  }
  captions.sort((a, b) => a.start - b.start);
  if (captions.length) out.captions = captions;

  return Object.keys(out).length ? out : null;
}

export const hasInteractive = (i) => !!i && typeof i === 'object' && Object.keys(i).length > 0;

// ---------------------------------------------------------------------------------------------------- timing

/** A cue with `end` 0 stays until the video ends. */
export const cueEnd = (c) => (c && c.end > c.start ? c.end : Infinity);

/** True while the playhead is inside the cue: start <= t < end. Pure, so seek and replay need no bookkeeping. */
export const isActiveAt = (c, t) => !!c && Number.isFinite(t) && t >= c.start && t < cueEnd(c);

/** The cues of a list that are on screen at time t, in list order. */
export const activeAt = (cues, t) => (Array.isArray(cues) ? cues.filter((c) => isActiveAt(c, t)) : []);

/** The chapter the playhead is in (the last one that started), or null before the first. */
export function chapterAt(chapters, t) {
  let cur = null;
  for (const c of chapters || []) if (c.t <= t + 1e-6) cur = c; else break;
  return cur;
}

/** The earliest cue (any kind with a start) that begins after t, for "next up" hints and tests. */
export function nextStart(interactive, t) {
  const starts = ['ctas', 'hotspots', 'forms', 'questions', 'branches'].flatMap((k) => (interactive?.[k] || []).map((c) => c.start)).filter((s) => s > t);
  return starts.length ? Math.min(...starts) : null;
}

/** A timed form or branch that begins between the previous and the current time (a normal tick forward, not a seek back). */
export const crossed = (cue, prev, now) => !!cue && Number.isFinite(prev) && Number.isFinite(now) && prev < cue.start && now >= cue.start && now - prev < 2.5;

/** Clamp a time to the video: a branch or chapter that points past the end lands on the end, not on NaN. */
export const clampTime = (t, duration) => { const n = Math.max(0, Number(t) || 0); return Number.isFinite(duration) && duration > 0 ? Math.min(n, Math.max(0, duration - 0.05)) : n; };

// ---------------------------------------------------------------------------------------------------- captions (WebVTT)

const stamp = (s) => { const t = Math.max(0, s); const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); const sec = (t % 60).toFixed(3).padStart(6, '0'); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${sec}`; };

/** WebVTT text for the captions list (also what a downloadable subtitle file would hold). */
export function buildVtt(captions) {
  return `WEBVTT\n\n${(captions || []).map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${String(c.text).replace(/-->/g, '->').replace(/\n+/g, ' ')}`).join('\n\n')}\n`;
}

const readStamp = (s) => { const p = String(s).trim().split(':').map(Number); if (p.some((n) => !Number.isFinite(n))) return null; return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : null; };

/** Parse WebVTT text into captions (text only, tags stripped). Bad blocks are skipped. */
export function parseVtt(text) {
  const out = [];
  for (const block of String(text || '').replace(/\r/g, '').split(/\n{2,}/)) {
    const lines = block.split('\n').filter(Boolean);
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) continue;
    const [a, b] = lines[at].split('-->').map((x) => readStamp(x.trim().split(/\s+/)[0]));
    const body = lines.slice(at + 1).join(' ').replace(/<[^>]*>/g, '').trim();
    if (a == null || b == null || !body) continue;
    out.push({ start: secs(a), end: secs(b), text: clip(body, 200) });
    if (out.length >= MAX.captions) break;
  }
  return out;
}

/** The caption on screen at time t (the last one that started and has not ended), or null. */
export const captionAt = (captions, t) => { let cur = null; for (const c of captions || []) if (t >= c.start && t < c.end) cur = c; return cur; };
