/**
 * Rule-based lead scoring. The page owner writes the rules; this module only adds them up and says which fired.
 * It is NOT a prediction of purchase or any outcome: the UI must call it "Score from your rules".
 * Pure functions, no network, no storage.
 */
export const SCORE_LABEL = 'Score from your rules';
export const SCORE_NOTE = 'Points you set yourself for each answer. It is not a forecast of who will buy.';

export const RULE_TYPES = Object.freeze({
  answer_is: 'A field’s answer is',
  answer_contains: 'A field’s answer contains',
  field_filled: 'A field has any answer',
  business_email: 'Email is a business domain',
  phone_provided: 'A phone number was given',
  quote_requested: 'Asked for a quote or booking',
  video_reply: 'Sent a video reply',
});
/** The answer key the Leads tab adds (value "yes") to a lead that also sent a video reply; the rule above reads it. */
export const VIDEO_REPLY_KEY = 'Video reply';
export const MAX_RULES = 20;
export const MAX_POINTS = 50; // per rule, either sign
export const MAX_SCORE = 100;

/** Webmail / throwaway providers that do not count as a "business domain". */
export const FREE_EMAIL_DOMAINS = Object.freeze(['gmail.com', 'googlemail.com', 'yahoo.com', 'ymail.com', 'hotmail.com', 'outlook.com', 'live.com', 'msn.com', 'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'mail.com', 'yandex.com', 'zoho.com']);

const NEEDS_FIELD = new Set(['answer_is', 'answer_contains', 'field_filled']);
const NEEDS_VALUE = new Set(['answer_is', 'answer_contains']);
const clip = (v, n) => String(v ?? '').replace(/\p{Cc}/gu, ' ').trim().slice(0, n);
const norm = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]+/g, '');
const EMAIL_RE = /^[^\s@]{1,64}@([^\s@]{1,190}\.[^\s@]{2,})$/;

/** Keep only well-formed rules: known type, points clamped to a whole number in [-50, 50], bounded text, at most 20 rules. Never throws. */
export function sanitizeScoreRules(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  const seen = new Set();
  for (const r of list) {
    if (out.length >= MAX_RULES) break;
    if (!r || typeof r !== 'object' || !Object.prototype.hasOwnProperty.call(RULE_TYPES, r.type)) continue;
    const pts = Math.round(Number(r.points));
    if (!Number.isFinite(pts) || pts === 0) continue;
    const field = clip(r.field, 60);
    const value = clip(r.value, 120);
    if (NEEDS_FIELD.has(r.type) && !field) continue;
    if (NEEDS_VALUE.has(r.type) && !value) continue;
    let id = clip(r.id, 40).replace(/[^A-Za-z0-9_-]/g, '') || `r${out.length + 1}`;
    while (seen.has(id)) id += '_';
    seen.add(id);
    out.push({ id, type: r.type, points: Math.max(-MAX_POINTS, Math.min(MAX_POINTS, pts)), ...(NEEDS_FIELD.has(r.type) ? { field } : {}), ...(NEEDS_VALUE.has(r.type) ? { value } : {}) });
  }
  return out;
}

const entriesOf = (answers) => (answers && typeof answers === 'object' && !Array.isArray(answers) ? Object.entries(answers).map(([k, v]) => [k, String(v ?? '').trim()]) : []);
const fieldAnswers = (entries, field) => { const f = norm(field); return entries.filter(([k]) => f && norm(k).includes(f)).map(([, v]) => v).filter(Boolean); };
const emailIn = (entries) => entries.map(([, v]) => v).find((v) => EMAIL_RE.test(v)) || '';
const phoneLike = (v) => { const d = String(v).replace(/\D/g, ''); return d.length >= 7 && d.length <= 15 && /^[+()\d\s.\-x]+$/i.test(v); };
const YES = /^(y|yes|true|1|ok|sure|please)\b/i;

/** Plain-language sentence for a rule (what it checks and what it is worth). */
export function describeRule(rule) {
  const p = `${rule.points > 0 ? '+' : ''}${rule.points}`;
  switch (rule.type) {
    case 'answer_is': return `${rule.field} is “${rule.value}” (${p})`;
    case 'answer_contains': return `${rule.field} contains “${rule.value}” (${p})`;
    case 'field_filled': return `${rule.field} was answered (${p})`;
    case 'business_email': return `Email is a business domain (${p})`;
    case 'phone_provided': return `Phone number provided (${p})`;
    case 'quote_requested': return `Asked for a quote or booking (${p})`;
    case 'video_reply': return `Sent a video reply (${p})`;
    default: return '';
  }
}

function fires(rule, entries) {
  switch (rule.type) {
    case 'answer_is': return fieldAnswers(entries, rule.field).some((v) => v.toLowerCase() === rule.value.toLowerCase());
    case 'answer_contains': return fieldAnswers(entries, rule.field).some((v) => v.toLowerCase().includes(rule.value.toLowerCase()));
    case 'field_filled': return fieldAnswers(entries, rule.field).length > 0;
    case 'business_email': {
      const m = EMAIL_RE.exec(emailIn(entries));
      return !!m && !FREE_EMAIL_DOMAINS.includes(m[1].toLowerCase());
    }
    case 'phone_provided': return entries.some(([k, v]) => v && (/PHONE|MOBILE|TEL|CELL/.test(norm(k))) && phoneLike(v));
    case 'video_reply': return entries.some(([k, v]) => k === VIDEO_REPLY_KEY && v === 'yes');
    case 'quote_requested': return entries.some(([k, v]) => v && /QUOTE|ESTIMATE|BOOK|APPOINTMENT|CONSULT|DEMO/.test(norm(k)) && !/^(n|no|false|0|none)\b/i.test(v) && (YES.test(v) || v.length > 1))
      || entries.some(([, v]) => /\b(quote|estimate|book(ing)?|appointment)\b/i.test(v) && v.length < 400);
    default: return false;
  }
}

/**
 * Score one lead's answers against the owner's rules.
 * @returns {{ score: number, reasons: {ruleId:string, text:string, points:number}[] }} score is clamped to 0..100; reasons list only rules that fired.
 */
export function scoreLead(answers, rules) {
  const clean = sanitizeScoreRules(rules);
  const entries = entriesOf(answers);
  const reasons = [];
  let total = 0;
  for (const rule of clean) {
    let hit = false;
    try { hit = fires(rule, entries); } catch { hit = false; }
    if (hit) { reasons.push({ ruleId: rule.id, text: describeRule(rule), points: rule.points }); total += rule.points; }
  }
  return { score: Math.max(0, Math.min(MAX_SCORE, total)), reasons };
}

/** Short text for a table cell or CSV: "+10 Phone number provided; ...". */
export const reasonsText = (reasons) => (reasons || []).map((r) => r.text).join('; ');
