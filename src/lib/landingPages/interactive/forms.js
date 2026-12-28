/**
 * Multi-step form definition: sanitising, conditional questions, per-step validation, progress and the personalised
 * thank-you. Pure functions (the React view lives in editor/MultiStepForm.jsx and uses the browser's Constraint
 * Validation API for the live check; validateStep here is the same rules for the final guard and for tests).
 *
 * Answers leave through the existing lead-capture path (handlers.onLead -> submitPageLead): no second lead store.
 * Each answer is keyed by its question label upper-cased ("COMPANY SIZE"), exactly like the other page forms, so the
 * owner's existing score rules (leadScoring.js: answer_is / answer_contains / field_filled ...) apply unchanged.
 */
import { fillTokens } from '../templates.js';

export const QUESTION_TYPES = Object.freeze(['text', 'email', 'tel', 'textarea', 'select', 'radio', 'checkbox']);
export const MAX_STEPS = 6;
export const MAX_QUESTIONS = 12; // lead-capture keeps at most 20 answers per lead
export const MAX_OPTIONS = 10;

const clip = (v, n) => String(v ?? '').replace(/\p{Cc}/gu, ' ').trim().slice(0, n);
const ID_RE = /[^A-Za-z0-9_-]/g;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const TEL_RE = /^[+()\d\s.\-x]{7,25}$/i;

function uniqueId(raw, prefix, taken) {
  let id = String(raw ?? '').replace(ID_RE, '').slice(0, 32) || `${prefix}${taken.size + 1}`;
  while (taken.has(id)) id += '_';
  taken.add(id);
  return id;
}

/** The answer key for a question: its label, upper-cased. */
export const answerLabel = (q) => clip(q?.label, 60).toUpperCase();
/** The {{token}} name a question's answer has in the thank-you: "First name" -> firstname. */
export const tokenName = (q) => clip(q?.label, 60).toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 40);

/** Keep only well-formed steps / questions. Returns null when no question survives. Never throws. */
export function sanitizeFormDef(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const stepIds = new Set();
  const qIds = new Set();
  let total = 0;
  const steps = [];
  for (const s of (Array.isArray(r.steps) ? r.steps : []).slice(0, MAX_STEPS)) {
    if (!s || typeof s !== 'object') continue;
    const questions = [];
    for (const q of (Array.isArray(s.questions) ? s.questions : [])) {
      if (total >= MAX_QUESTIONS) break;
      if (!q || typeof q !== 'object') continue;
      const label = clip(q.label, 80);
      if (!label) continue;
      const type = QUESTION_TYPES.includes(q.type) ? q.type : 'text';
      const options = ['select', 'radio'].includes(type)
        ? (Array.isArray(q.options) ? q.options : String(q.options ?? '').split(/\r?\n|,/)).map((o) => clip(o, 80)).filter(Boolean).slice(0, MAX_OPTIONS)
        : [];
      if (['select', 'radio'].includes(type) && options.length < 2) continue; // a choice needs choices
      const sIf = q.showIf && typeof q.showIf === 'object' ? q.showIf : null;
      total += 1;
      questions.push({
        id: uniqueId(q.id, 'q', qIds), label, type, options,
        required: !!q.required,
        placeholder: clip(q.placeholder, 80),
        qualify: !!q.qualify,
        showIf: sIf && clip(sIf.q, 32) ? { q: clip(sIf.q, 32).replace(ID_RE, ''), equals: clip(sIf.equals, 80) } : null,
      });
    }
    if (!questions.length) continue;
    steps.push({ id: uniqueId(s.id, 's', stepIds), title: clip(s.title, 80), questions });
  }
  if (!steps.length) return null;
  // A condition may only look at an EARLIER question (never itself or a later one), so the form can always be walked forward.
  const order = steps.flatMap((s) => s.questions.map((q) => q.id));
  steps.forEach((s) => s.questions.forEach((q) => {
    if (q.showIf && !(order.indexOf(q.showIf.q) >= 0 && order.indexOf(q.showIf.q) < order.indexOf(q.id))) q.showIf = null;
  }));
  return {
    id: String(r.id ?? 'form').replace(ID_RE, '').slice(0, 32) || 'form',
    title: clip(r.title, 100),
    submitLabel: clip(r.submitLabel, 40) || 'Send',
    thanks: clip(r.thanks, 300) || 'Thanks, {{firstname|there}}! We will be in touch.',
    steps,
  };
}

/** The questions of a step that apply, given the answers so far (conditional questions hide while their condition is false). */
export function visibleQuestions(def, step, values = {}) {
  const all = def?.steps?.flatMap((s) => s.questions) || [];
  const shown = (q, depth = 0) => {
    if (!q.showIf) return true;
    if (depth > 12) return false;
    const parent = all.find((p) => p.id === q.showIf.q);
    if (!parent || !shown(parent, depth + 1)) return false; // a hidden parent hides its children
    return String(values[q.showIf.q] ?? '').trim().toLowerCase() === q.showIf.equals.trim().toLowerCase();
  };
  return (step?.questions || []).filter((q) => shown(q));
}

/** The steps that still have something to ask (a step whose questions are all hidden is skipped). */
export function activeSteps(def, values = {}) {
  return (def?.steps || []).filter((s) => visibleQuestions(def, s, values).length > 0);
}

/** Validate one question's value. Returns '' when fine, else a short message. Same rules as the HTML attributes the view sets. */
export function checkQuestion(q, value) {
  const v = String(value ?? '').trim();
  if (q.type === 'checkbox') return q.required && v !== 'Yes' ? 'Please tick this box.' : '';
  if (!v) return q.required ? 'This answer is needed.' : '';
  if (q.type === 'email' && !EMAIL_RE.test(v)) return 'Enter a valid email address.';
  if (q.type === 'tel' && (!TEL_RE.test(v) || v.replace(/\D/g, '').length < 7)) return 'Enter a valid phone number.';
  if (['select', 'radio'].includes(q.type) && !q.options.includes(v)) return 'Choose one of the options.';
  if (v.length > (q.type === 'textarea' ? 1000 : 200)) return 'That answer is too long.';
  return '';
}

/** Validate the visible questions of one step. */
export function validateStep(def, step, values = {}) {
  const errors = {};
  for (const q of visibleQuestions(def, step, values)) {
    const msg = checkQuestion(q, values[q.id]);
    if (msg) errors[q.id] = msg;
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

/** Validate every visible question (the guard before sending). Returns the id of the first step with a problem, or -1. */
export function firstInvalidStep(def, values = {}) {
  const steps = activeSteps(def, values);
  for (let i = 0; i < steps.length; i += 1) if (!validateStep(def, steps[i], values).valid) return i;
  return -1;
}

/** Step progress as a whole percent: step 1 of 4 is 25%, the last step is 100%. */
export const progressPct = (index, total) => (total > 0 ? Math.round((Math.min(Math.max(index, 0), total - 1) + 1) / total * 100) : 0);

/** The lead's answers, keyed by label upper-cased, visible and non-empty only (a hidden conditional answer is never sent). */
export function leadAnswers(def, values = {}) {
  const out = {};
  for (const s of activeSteps(def, values)) {
    for (const q of visibleQuestions(def, s, values)) {
      const v = String(values[q.id] ?? '').trim();
      if (!v) continue;
      let key = answerLabel(q);
      for (let n = 2; key in out; n += 1) key = `${answerLabel(q)}_${n}`.slice(0, 64);
      out[key] = v.slice(0, 2000);
    }
  }
  return out;
}

/** Personalised thank-you text: {{firstname|there}} etc. come from the answers (plain text: the view renders it escaped). */
export function personalThanks(def, values = {}, tokens = {}) {
  const own = { ...tokens };
  for (const s of def?.steps || []) for (const q of s.questions) { const v = String(values[q.id] ?? '').trim(); if (v && tokenName(q)) own[tokenName(q)] = v.slice(0, 80); }
  if (!own.firstname && own.name) own.firstname = String(own.name).split(/\s+/)[0];
  return fillTokens(def?.thanks || '', own);
}
