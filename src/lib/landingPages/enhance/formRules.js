/**
 * Lead forms: conditional fields, steps, progressive profiling, qualification, scoring, attribution and duplicate
 * handling (VP-069..079). These are the rules the existing form components and the lead route share, so the browser
 * and the server cannot disagree about what a valid submission is.
 *
 * Field (extends the existing { key, label, type, required }):
 *   showIf  { key, op, value }   only shown (and only required) while the rule holds for the current answers
 *   step    1..4                 multi-step grouping; fields without a step are on step 1
 *   options [{ label, value }]   for `select` fields (qualification: budget, timeframe, service)
 */
import { prefillFor } from '../templates.js';

export const FIELD_TYPES = Object.freeze(['text', 'email', 'tel', 'textarea', 'select', 'checkbox']);
export const SHOW_OPS = Object.freeze(['equals', 'notEquals', 'in', 'exists', 'notExists', 'contains']);
export const MAX_STEPS = 4;
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const PHONE = /^\+?[\d\s().-]{5,25}$/;

/** Bound a form definition from stored data: known types, unique keys, rules that refer to earlier fields only. */
export function normalizeFields(raw) {
  const seen = new Set(); const out = [];
  (Array.isArray(raw) ? raw : []).slice(0, 16).forEach((f) => {
    const key = clip(f?.key, 40).replace(/[^a-z0-9_]/gi, '').toLowerCase();
    if (!key || seen.has(key) || !clip(f?.label, 80)) return;
    const type = FIELD_TYPES.includes(f?.type) ? f.type : 'text';
    const field = { key, label: clip(f.label, 80), type, required: !!f.required, step: Math.max(1, Math.min(MAX_STEPS, Math.floor(Number(f.step)) || 1)) };
    if (type === 'select') field.options = (Array.isArray(f.options) ? f.options : []).slice(0, 12).map((o) => ({ label: clip(o?.label, 60), value: clip(o?.value ?? o?.label, 60) })).filter((o) => o.label && o.value);
    if (type === 'select' && !field.options.length) return;
    if (f.showIf && typeof f.showIf === 'object' && seen.has(String(f.showIf.key)) && SHOW_OPS.includes(f.showIf.op)) field.showIf = { key: String(f.showIf.key), op: f.showIf.op, value: Array.isArray(f.showIf.value) ? f.showIf.value.map((v) => clip(v, 60)).slice(0, 12) : clip(f.showIf.value, 60) };
    if (f.placeholder) field.placeholder = clip(f.placeholder, 80);
    seen.add(key); out.push(field);
  });
  return out;
}

const norm = (v) => String(v ?? '').trim().toLowerCase();
function holds(rule, answers) {
  const actual = answers?.[rule.key];
  switch (rule.op) {
    case 'exists': return norm(actual) !== '';
    case 'notExists': return norm(actual) === '';
    case 'equals': return norm(actual) === norm(Array.isArray(rule.value) ? rule.value[0] : rule.value);
    case 'notEquals': return norm(actual) !== norm(Array.isArray(rule.value) ? rule.value[0] : rule.value);
    case 'in': return (Array.isArray(rule.value) ? rule.value : [rule.value]).map(norm).includes(norm(actual));
    case 'contains': return norm(rule.value) !== '' && norm(actual).includes(norm(rule.value));
    default: return false;
  }
}

/** Fields that apply to the answers given so far. A field whose rule refers to a hidden field is hidden too. */
export function visibleFields(fields, answers) {
  const shown = new Set(); const out = [];
  (fields || []).forEach((f) => {
    const dep = f.showIf;
    if (!dep || (shown.has(dep.key) && holds(dep, answers))) { shown.add(f.key); out.push(f); }
  });
  return out;
}

/**
 * Validate one submission against the form definition. Only VISIBLE fields can be required; answers to hidden fields
 * are dropped (so stale answers from a changed branch are never stored).
 * @returns {{ok:boolean, errors:Record<string,string>, clean:Record<string,string>}}
 */
export function validateAnswers(fields, answers, { onlyStep = 0 } = {}) {
  const errors = {}; const clean = {};
  const vis = visibleFields(fields, answers).filter((f) => !onlyStep || f.step === onlyStep);
  vis.forEach((f) => {
    const raw = answers?.[f.key];
    const v = f.type === 'textarea' ? String(raw ?? '').trim().slice(0, 1000) : clip(raw, 300);
    if (!v) { if (f.required) errors[f.key] = `${f.label} is required`; return; }
    if (f.type === 'email' && !EMAIL.test(v)) { errors[f.key] = 'Enter a valid email'; return; }
    if (f.type === 'tel' && !PHONE.test(v)) { errors[f.key] = 'Enter a valid phone number'; return; }
    if (f.type === 'select' && !f.options.some((o) => o.value === v)) { errors[f.key] = 'Choose one of the options'; return; }
    if (f.type === 'checkbox' && !['true', 'yes', 'on', '1'].includes(norm(v))) { if (f.required) errors[f.key] = `${f.label} is required`; return; }
    clean[f.key] = v;
  });
  return { ok: Object.keys(errors).length === 0, errors, clean };
}

// ---------------------------------------------------------------------------------------------------------------
// steps and progressive profiling

/** Group visible fields by step for the back/next UI. Empty steps are skipped; numbering is continuous. */
export function stepsOf(fields, answers = {}) {
  const vis = visibleFields(fields, answers);
  const used = [...new Set(vis.map((f) => f.step))].sort((a, b) => a - b);
  return used.map((s, i) => ({ index: i, step: s, fields: vis.filter((f) => f.step === s) }));
}

/**
 * Progressive profiling: ask only for what the visitor's own personal link does not already tell us. Only name-like
 * fields can be known this way (the same rule prefillFor applies); an anonymous visitor is asked everything.
 * Nothing is inferred from the device or browser.
 */
export function profileFields(fields, tokens = {}) {
  const known = (f) => !!(tokens && Object.keys(tokens).length && prefillFor(f.key, tokens));
  return { ask: (fields || []).filter((f) => !known(f)), known: (fields || []).filter(known).map((f) => ({ key: f.key, value: prefillFor(f.key, tokens) })) };
}

/** Standard optional qualification questions the owner can add with one click. All optional; none is required. */
export const QUALIFICATION_PRESETS = Object.freeze({
  budget: { key: 'budget', label: 'Budget', type: 'select', required: false, options: [{ label: 'Under $1,000', value: 'under-1k' }, { label: '$1,000 – $5,000', value: '1k-5k' }, { label: '$5,000 – $20,000', value: '5k-20k' }, { label: 'Over $20,000', value: 'over-20k' }, { label: 'Not sure yet', value: 'unsure' }] },
  timeframe: { key: 'timeframe', label: 'When do you want to start?', type: 'select', required: false, options: [{ label: 'As soon as possible', value: 'asap' }, { label: 'Within a month', value: 'month' }, { label: 'In 1–3 months', value: 'quarter' }, { label: 'Just exploring', value: 'exploring' }] },
  service: { key: 'service', label: 'What are you interested in?', type: 'select', required: false, options: [{ label: 'One-time project', value: 'project' }, { label: 'Ongoing service', value: 'ongoing' }, { label: 'A quote', value: 'quote' }] },
});

// ---------------------------------------------------------------------------------------------------------------
// scoring (explicit owner rules only)

/**
 * rules: [{ id, key, op, value, points, reason? }]. The score is the sum of rules that hold for what the lead SAID.
 * It measures how complete and how well-matched the answers are to the owner's own criteria; it is not a prediction
 * of purchase intent, and the reasons are always shown beside the number.
 */
export function scoreLead(rules, answers, { bands = { medium: 30, high: 60 } } = {}) {
  const list = (Array.isArray(rules) ? rules : []).slice(0, 20).filter((r) => r && SHOW_OPS.includes(r.op) && r.key);
  const reasons = []; let score = 0; let max = 0;
  list.forEach((r) => {
    const pts = Math.max(-100, Math.min(100, Math.round(Number(r.points)) || 0));
    if (pts > 0) max += pts;
    if (holds(r, answers)) { score += pts; reasons.push({ id: r.id || r.key, points: pts, reason: clip(r.reason, 120) || `${r.key} ${r.op} ${Array.isArray(r.value) ? r.value.join('/') : r.value ?? ''}`.trim() }); }
  });
  const band = score >= bands.high ? 'high' : score >= bands.medium ? 'medium' : 'low';
  return { score, max, band, reasons };
}

// ---------------------------------------------------------------------------------------------------------------
// attribution and duplicates

const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
const SAFE_TAG = /^[A-Za-z0-9 _.+%-]{1,80}$/;
/**
 * Marketing source for a lead: allow-listed campaign tags and the referring SITE (host only; its path and query are
 * dropped because they can hold names or email addresses). Tags that look like an email address or a long number
 * are discarded.
 */
export function sanitizeAttribution({ search = '', referrer = '' } = {}) {
  const out = {};
  let params; try { params = new URLSearchParams(String(search).slice(0, 2000)); } catch { params = new URLSearchParams(); }
  UTM.forEach((k) => {
    const v = (params.get(k) || '').trim();
    if (v && SAFE_TAG.test(v) && !/@/.test(v) && !/\d{7,}/.test(v)) out[k.slice(4)] = v.slice(0, 80);
  });
  try { const u = new URL(String(referrer)); if (/^https?:$/.test(u.protocol) && u.hostname.includes('.')) out.referrerHost = u.hostname.toLowerCase().replace(/^www\./, '').slice(0, 100); } catch { /* none */ }
  return out;
}
/** Traffic source bucket for reports: campaign tag first, then referring site, else direct/unknown. */
export function sourceBucket(attr) {
  if (attr?.source) return `${attr.source}${attr.medium ? ` / ${attr.medium}` : ''}`;
  if (attr?.referrerHost) return attr.referrerHost;
  return 'Direct or unknown';
}

/**
 * A repeat of the SAME submission (a double click, a retry after a timeout) is dropped; a genuine second inquiry from
 * the same person later is kept. A submission id the browser made once per form load is the primary key; as a
 * fallback, identical answers from the same page/kind within `windowMs` count as one.
 * @param {{submissionId?:string, kind:string, contactId?:string|null, data:Record<string,string>, at:number}[]} recent
 */
export function isDuplicateSubmission(recent, candidate, { windowMs = 60_000 } = {}) {
  const sig = (x) => JSON.stringify([x.kind, x.contactId || null, Object.entries(x.data || {}).sort(([a], [b]) => a.localeCompare(b))]);
  return (recent || []).some((r) => {
    if (candidate.submissionId && r.submissionId === candidate.submissionId) return true;
    return Math.abs((candidate.at ?? Date.now()) - (r.at ?? 0)) <= windowMs && sig(r) === sig(candidate);
  });
}

/** A fresh opaque id for one form instance (browser or test). */
export const newSubmissionId = (rand = () => globalThis.crypto.getRandomValues(new Uint8Array(12))) => Array.from(rand(), (b) => b.toString(16).padStart(2, '0')).join('');
export const SUBMISSION_ID_RE = /^[a-f0-9]{24}$/;

// ---------------------------------------------------------------------------------------------------------------
// the "Form and scoring" panel's questions on the public form

/**
 * The questions the owner switched on in the "Form and scoring" panel (`config.qualification.fields`, plus any preset key listed in
 * `presets`), cleaned the way the form needs them. Scoring rules are NOT part of the result.
 */
export function qualificationQuestions(q) {
  const cfg = q && typeof q === 'object' ? q : {};
  const own = Array.isArray(cfg.fields) ? cfg.fields : [];
  const have = new Set(own.map((f) => String(f?.key || '')));
  const presets = (Array.isArray(cfg.presets) ? cfg.presets : []).filter((k) => Object.prototype.hasOwnProperty.call(QUALIFICATION_PRESETS, k) && !have.has(k)).map((k) => QUALIFICATION_PRESETS[k]);
  return normalizeFields([...own, ...presets]);
}

/** What the public page may carry to the browser: the questions only. The owner's scoring rules never leave the server. */
export function publicQualification(q) {
  const fields = qualificationQuestions(q);
  return fields.length ? { fields } : null;
}

/** The form's own boxes followed by the qualification questions it does not already ask (matched by key). The form's boxes are never changed or reordered. */
export function withQualification(fields, q) {
  const asked = new Set((fields || []).map((f) => String(f.key)));
  const extra = qualificationQuestions(q).filter((f) => !asked.has(f.key));
  return extra.length ? [...fields, ...extra] : fields;
}
