/* eslint-disable no-irregular-whitespace -- ported verbatim from OpenHiggsBolt (intentional NBSP handling) */
/**
 * Interactive video model (VP-057..068). Pure data + helpers; the player UI is puck/interactiveLayer.jsx.
 *
 * A page's video slot keeps its existing single timed button (viewerCtaAt/Label/Url). New pages may also carry
 * `viewerCues`: a versioned list of cues. `cuesFor(props)` returns the list to use and turns the legacy button into
 * a cue, so old pages play exactly as before and the two never double up.
 *
 *   cue = { id, type, start, end, label, action?, x?, y?, clipId?, choices?, consent?, answer? }
 *   type   cta | hotspot | form | question | chapter | end
 *   action { kind: 'link' | 'scroll' | 'seek', value }   link = https/mailto/tel, scroll = '#lead' style anchor, seek = seconds
 */
import { safeUrl, ctaHref } from '../templates.js';

export const CUE_VERSION = 1;
export const CUE_TYPES = Object.freeze(['cta', 'hotspot', 'form', 'question', 'chapter', 'end']);
export const MAX_CUES = 24;
export const PLAYBACK_RATES = Object.freeze([0.75, 1, 1.25, 1.5, 2]);

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo; };
const slug = (v, fallback) => { const s = clip(v, 40).replace(/[^A-Za-z0-9_-]/g, ''); return s || fallback; };

/** "#lead" style anchors only (letters, digits, - and _). */
export const anchorOf = (v) => (/^#[A-Za-z][A-Za-z0-9_-]{0,40}$/.test(String(v || '').trim()) ? String(v).trim() : '');

/** @returns {{kind:string, value:string}|null} a validated action, or null when it is not safe */
export function sanitizeAction(raw) {
  const a = raw && typeof raw === 'object' ? raw : {};
  if (a.kind === 'link') { const v = safeUrl(a.value); return v ? { kind: 'link', value: v } : null; }
  if (a.kind === 'scroll') { const v = anchorOf(a.value); return v ? { kind: 'scroll', value: v } : null; }
  if (a.kind === 'seek') { const n = Number(a.value); return Number.isFinite(n) && n >= 0 && n <= 86400 ? { kind: 'seek', value: String(Math.round(n * 10) / 10) } : null; }
  return null;
}

/** Where a click goes, as an href (or '' for a seek, which is handled by the player). */
export function hrefOf(action) {
  if (!action) return '';
  if (action.kind === 'link') return ctaHref('link', action.value);
  if (action.kind === 'scroll') return anchorOf(action.value);
  return '';
}

/**
 * Validate a cue list: unknown types, missing labels, unsafe actions and out-of-range times are dropped; times are
 * bounded to the clip when its duration is known; the list is ordered by start time; ids are unique and stable.
 */
export function sanitizeCues(raw, { duration = 0 } = {}) {
  const dur = Number(duration) > 0 ? Number(duration) : 0;
  const hi = dur || 86400;
  const seen = new Set();
  const out = [];
  (Array.isArray(raw) ? raw : []).slice(0, MAX_CUES * 2).forEach((c, i) => {
    if (!c || typeof c !== 'object' || !CUE_TYPES.includes(c.type)) return;
    const label = clip(c.label, 80);
    const start = num(c.start, 0, hi);
    let end = c.end === undefined || c.end === null || c.end === '' ? 0 : num(c.end, 0, hi);
    if (end && end <= start) end = 0;
    const action = sanitizeAction(c.action);
    if (['cta', 'hotspot'].includes(c.type) && (!label || !action)) return;     // a button with no words or no safe destination does nothing
    if (c.type === 'chapter' && !label) return;
    if (c.type === 'cta' && action?.kind === 'seek') return;
    let id = slug(c.id, `cue${i + 1}`); while (seen.has(id)) id = `${id}-${seen.size}`; seen.add(id);
    const cue = { id, type: c.type, start, end, label, ...(action ? { action } : {}) };
    if (c.type === 'hotspot') { cue.x = num(c.x, 0, 1); cue.y = num(c.y, 0, 1); cue.ariaLabel = clip(c.ariaLabel, 120) || label; }
    if (c.type === 'question') Object.assign(cue, questionOptions(c));
    if (c.clipId) cue.clipId = slug(c.clipId, '');
    out.push(cue);
  });
  return out.slice(0, MAX_CUES).sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
}

// ---------------------------------------------------------------------------------------------------------------
// questions: answer controls and the answer sent to the lead endpoint

export const QUESTION_LIMITS = Object.freeze({ choices: 6, choiceLength: 60, consentLength: 200, answerLength: 500, keys: 12 });
const LEAD_KEY = /^[A-Za-z0-9 _.-]{1,64}$/;

/**
 * Optional answer settings of a question cue (all backward compatible: a question with none of them gets a short
 * text box). `choices` = up to 6 answer buttons, `consent` = text of an explicit consent box that must be ticked,
 * `answer` = 'choice' | 'text' | 'none' ('none' keeps the old text plus Continue).
 */
export function questionOptions(c = {}) {
  const raw = typeof c.choices === 'string' ? c.choices.split('|') : c.choices;
  const choices = [...new Set((Array.isArray(raw) ? raw : []).map((x) => clip(x, QUESTION_LIMITS.choiceLength)).filter(Boolean))].slice(0, QUESTION_LIMITS.choices);
  const consent = clip(c.consent, QUESTION_LIMITS.consentLength);
  const answer = c.answer === 'none' ? 'none' : choices.length ? 'choice' : 'text';
  return { answer, ...(choices.length ? { choices } : {}), ...(consent ? { consent } : {}) };
}

/** The key an answer is saved under: the question's words limited to what the lead endpoint accepts. */
export function answerKeyOf(label) {
  const k = clip(String(label ?? '').replace(/[^A-Za-z0-9 _.-]+/g, ' '), 64);
  return LEAD_KEY.test(k) ? k : 'Answer';
}

/** Keep only fields the lead endpoint takes: safe key, string value up to 500 chars, at most 12 keys. */
export function limitLeadFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields && typeof fields === 'object' ? fields : {})) {
    if (Object.keys(out).length >= QUESTION_LIMITS.keys) break;
    if (!LEAD_KEY.test(k) || typeof v !== 'string') continue;
    const val = v.trim().slice(0, QUESTION_LIMITS.answerLength);
    if (val) out[k] = val;
  }
  return out;
}

/**
 * The lead fields for a viewer's answer, or { error } when it cannot be sent (nothing answered, an answer that is
 * not one of the choices, or a required consent that is not ticked). Never carries anything but the answer,
 * the consent and the question text.
 */
export function buildAnswerLead(cue, { answer = '', consent = false } = {}) {
  const opts = cue?.type === 'question' ? questionOptions(cue) : null;
  if (!opts || opts.answer === 'none') return { error: 'This question takes no answer' };
  const text = clip(answer, QUESTION_LIMITS.answerLength);
  if (!text) return { error: 'Choose or type an answer' };
  if (opts.choices && !opts.choices.includes(text)) return { error: 'Choose one of the answers' };
  if (opts.consent && !consent) return { error: 'Please tick the box to send your answer' };
  const fields = { [answerKeyOf(cue.label)]: text, ...(opts.consent ? { Consent: 'Yes' } : {}), message: `Video question: ${clip(cue.label, 200)}` };
  return { fields: limitLeadFields(fields) };
}

/** The legacy single timed button as a cue (version 0 -> 1 migration). */
export function migrateLegacyCue(p = {}) {
  const at = Number(p.viewerCtaAt);
  const action = sanitizeAction({ kind: anchorOf(p.viewerCtaUrl) ? 'scroll' : 'link', value: p.viewerCtaUrl });
  const label = clip(p.viewerCtaLabel, 80);
  if (!(at > 0) || !label || !action) return [];
  return [{ id: 'legacy-cta', type: 'cta', start: at, end: 0, label, action }];
}

/** The cues a player should use for these slot props: the new list when set, else the migrated legacy button. */
export function cuesFor(props = {}, { duration = 0 } = {}) {
  const list = sanitizeCues(props.viewerCues, { duration });
  const legacy = migrateLegacyCue(props);
  const hasCta = list.some((c) => c.type === 'cta');
  return sanitizeCues([...(hasCta ? [] : legacy), ...list], { duration });
}

/**
 * Cues showing at time `t`. A cue with no `end` stays up once reached; `end` removes it again. After the video ends
 * only `end` cues show (and replay clears them because `ended` goes false). Seeking backwards removes later cues,
 * because everything is derived from `t`, not remembered.
 */
export function activeCues(cues, t, { ended = false } = {}) {
  const now = Number(t) || 0;
  if (ended) return cues.filter((c) => c.type === 'end');
  return cues.filter((c) => c.type !== 'end' && c.type !== 'chapter' && now >= c.start && (!c.end || now < c.end));
}

// ---------------------------------------------------------------------------------------------------------------
// chapters, transcript

export const chaptersOf = (cues) => cues.filter((c) => c.type === 'chapter').sort((a, b) => a.start - b.start);
export function currentChapter(chapters, t) {
  let cur = null;
  (chapters || []).forEach((c) => { if ((Number(t) || 0) >= c.start) cur = c; });
  return cur;
}
/** The time a chapter button seeks to, kept inside the page's own start/stop window. */
export function seekTarget(time, { startAt = 0, endAt = 0, duration = 0 } = {}) {
  const hi = endAt || duration || Infinity;
  return Math.max(startAt || 0, Math.min(Number(time) || 0, Number.isFinite(hi) ? Math.max(0, hi - 0.1) : Number.MAX_SAFE_INTEGER));
}

/** WebVTT text -> [{ t, text }] (cue start in seconds). Tags and cue settings are removed; bad blocks are skipped. */
export function parseVtt(text) {
  const out = [];
  String(text ?? '').replace(/\r/g, '').replace(/^﻿/, '').split(/\n{2,}/).forEach((block) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i === -1) return;
    const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?\s*-->/.exec(lines[i]);
    if (!m) return;
    const t = (Number(m[1] || 0) * 3600) + (Number(m[2]) * 60) + Number(m[3]) + Number((m[4] || '0').padEnd(3, '0')) / 1000;
    const body = lines.slice(i + 1).join(' ').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    if (body) out.push({ t: Math.round(t * 10) / 10, text: clip(body, 300) });
  });
  return out.slice(0, 300);
}
export const activeTranscriptIndex = (items, t) => { let idx = -1; (items || []).forEach((it, i) => { if ((Number(t) || 0) >= it.t) idx = i; }); return idx; };

// ---------------------------------------------------------------------------------------------------------------
// branching and playlists

const playableUrl = (u) => (/^https:\/\/[^\s"'<>()\\]+\.(mp4|webm|mov|m4v)(\?[^\s"'<>()\\]*)?$/i.test(String(u || '').trim()) ? String(u).trim() : '');
export const BRANCH_LIMITS = Object.freeze({ nodes: 12, choices: 4 });

/**
 * A bounded graph of clips and choices. Rejects: more than 12 clips or 4 choices, unplayable or non-https clips,
 * choices that point nowhere, unreachable clips, and loops (a choice may not lead back to a clip already on the way,
 * unless it is marked `restart`, which means "start over" and is allowed once per path on purpose).
 * @returns {{valid:boolean, errors:string[], graph:object|null}}
 */
export function validateBranching(raw) {
  const errors = [];
  const g = raw && typeof raw === 'object' ? raw : {};
  const nodes = (Array.isArray(g.nodes) ? g.nodes : []).slice(0, BRANCH_LIMITS.nodes + 1).map((n, i) => ({
    id: slug(n?.id, `n${i + 1}`), title: clip(n?.title, 80), url: playableUrl(n?.url), poster: /^https:\/\//i.test(n?.poster || '') ? clip(n.poster, 2048) : '',
    choices: (Array.isArray(n?.choices) ? n.choices : []).slice(0, BRANCH_LIMITS.choices + 1).map((c) => ({ label: clip(c?.label, 60), to: slug(c?.to, ''), restart: !!c?.restart })),
  }));
  if (!nodes.length) return { valid: false, errors: ['Add at least one clip'], graph: null };
  if (nodes.length > BRANCH_LIMITS.nodes) errors.push(`Use at most ${BRANCH_LIMITS.nodes} clips`);
  const ids = new Set(nodes.map((n) => n.id));
  if (ids.size !== nodes.length) errors.push('Clip ids must be unique');
  const start = slug(g.start, nodes[0].id);
  if (!ids.has(start)) errors.push('The first clip does not exist');
  nodes.forEach((n) => {
    if (!n.url) errors.push(`“${n.title || n.id}” needs a playable https video`);
    if (n.choices.length > BRANCH_LIMITS.choices) errors.push(`“${n.title || n.id}” has more than ${BRANCH_LIMITS.choices} choices`);
    n.choices.forEach((c) => { if (!c.label) errors.push(`A choice in “${n.title || n.id}” has no label`); if (!ids.has(c.to)) errors.push(`A choice in “${n.title || n.id}” leads nowhere`); });
  });
  if (!errors.length) {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const reached = new Set(); const stack = [];
    const visit = (id) => {
      if (stack.includes(id)) { errors.push(`There is a loop through “${byId.get(id).title || id}”`); return; }
      if (reached.has(id)) return;
      reached.add(id); stack.push(id);
      byId.get(id).choices.filter((c) => !c.restart).forEach((c) => visit(c.to));
      stack.pop();
    };
    visit(start);
    // reached is filled as the walk goes; a clip no path leads to is an orphan
    nodes.forEach((n) => { if (!reached.has(n.id)) errors.push(`“${n.title || n.id}” cannot be reached`); });
    nodes.forEach((n) => n.choices.filter((c) => c.restart).forEach((c) => { if (c.to !== start) errors.push('“Start over” must go back to the first clip'); }));
  }
  return { valid: errors.length === 0, errors: [...new Set(errors)], graph: errors.length ? null : { start, nodes } };
}

/** The clip to play after a choice; falls back to the clip it came from when the target is unknown. */
export function resolveChoice(graph, fromId, choiceIndex) {
  const node = graph?.nodes?.find((n) => n.id === fromId);
  const choice = node?.choices?.[choiceIndex];
  const to = graph?.nodes?.find((n) => n.id === choice?.to);
  return to || node || null;
}

/** An ordered clip list for a playlist section: only playable https clips, bounded. */
export function sanitizePlaylist(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, 12).map((c, i) => ({ id: slug(c?.id, `clip${i + 1}`), url: playableUrl(c?.url), title: clip(c?.title, 80), poster: /^https:\/\//i.test(c?.poster || '') ? clip(c.poster, 2048) : '' })).filter((c) => c.url);
}
export const nextClip = (list, i) => (i + 1 < list.length ? i + 1 : -1);

// ---------------------------------------------------------------------------------------------------------------
// browser features (detected, never assumed)

/** Native Picture-in-Picture: only when the browser offers it and the video allows it. */
export function pipAvailable(doc = globalThis.document, video = null) {
  if (!doc || doc.pictureInPictureEnabled !== true) return false;
  return video ? !video.disablePictureInPicture && typeof video.requestPictureInPicture === 'function' : true;
}
/** Must be called from a click/tap handler (a user gesture). Resolves false instead of throwing. */
export async function togglePip(video, doc = globalThis.document) {
  try {
    if (doc?.pictureInPictureElement) { await doc.exitPictureInPicture(); return false; }
    if (!pipAvailable(doc, video)) return false;
    await video.requestPictureInPicture();
    return true;
  } catch { return false; }
}
export const prefersReducedMotion = (win = globalThis.window) => !!win?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
/** Quality choices exist only when a stream really exposes levels (e.g. HLS). A plain MP4 has none. */
export const qualityOptions = (levels) => (Array.isArray(levels) && levels.length > 1 ? levels.map((l, i) => ({ index: i, label: clip(l?.height ? `${l.height}p` : l?.name, 20) || `Level ${i + 1}` })) : []);
