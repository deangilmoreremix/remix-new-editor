/**
 * Sales and conversion building blocks (VP-081..090). Typed data only: prices come from the owner, the calculator is a
 * small expression tree (never eval), a countdown has one real deadline, and no payment details are ever handled.
 */
import { ctaHref, isCalendarUrl } from '../templates.js';
import { CHECKOUT_HOSTS } from './checkoutHosts.js';

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// ---------------------------------------------------------------------------------------------------------------
// design categories (VP-081..083)

export const DESIGN_CATEGORIES = Object.freeze([
  { id: 'vsl', label: 'Video sales letter', hint: 'Long page built around one video, then proof and a clear offer' },
  { id: 'demo', label: 'Product demonstration', hint: 'Video next to features, steps and a call to action' },
  { id: 'proposal', label: 'Service proposal', hint: 'What you will do, for whom, and how to say yes' },
  { id: 'one-screen', label: 'One-screen page', hint: 'Video and a form, nothing else' },
  { id: 'local', label: 'Local business', hint: 'Industry pages for local services' },
  { id: 'general', label: 'General', hint: 'Everything else' },
]);

const typesOf = (data) => { const out = new Set(); const walk = (l) => (Array.isArray(l) ? l : []).forEach((c) => { if (c?.type) out.add(c.type); Object.values(c?.props || {}).forEach((v) => { if (Array.isArray(v) && v[0]?.type && v[0]?.props) walk(v); }); }); walk(data?.content); return out; };
const count = (data) => { let n = 0; const walk = (l) => (Array.isArray(l) ? l : []).forEach((c) => { n += 1; Object.values(c?.props || {}).forEach((v) => { if (Array.isArray(v) && v[0]?.type && v[0]?.props) walk(v); }); }); walk(data?.content); return n; };

/** Category of an existing design, from its name, id and the sections it holds. Deterministic; the picker lets people filter by it. */
export function categorizeTemplate(t) {
  const id = String(t?.id || ''); const name = String(t?.name || '').toLowerCase(); const types = typesOf((t?.puckData || t?.editorData)); const size = count((t?.puckData || t?.editorData));
  if (/one-screen|short/.test(`${id} ${name}`)) return 'one-screen';
  if (/long|full landing|full page|worker full|neon full/.test(`${id} ${name}`) || (size >= 14 && types.has('QuoteCard') && types.has('FaqCard'))) return 'vsl';
  if (/demo|analytics|results|enterprise|lead|reach|persona|agency|creator|spark|mono|poster|neon/.test(id) && (types.has('StepsCard') || types.has('FeaturesCard') || types.has('Showcase'))) return 'demo';
  if (/pro|business|agency|enterprise/.test(id) && types.has('ContactBand')) return 'proposal';
  if (/^(?:puck|editable)-(pc|pd|pa-local|local|pb-shop)/.test(id)) return 'local';
  return 'general';
}
export function categorizeAll(templates) {
  const groups = Object.fromEntries(DESIGN_CATEGORIES.map((c) => [c.id, []]));
  (templates || []).forEach((t) => groups[categorizeTemplate(t)].push(t.id));
  return groups;
}

// ---------------------------------------------------------------------------------------------------------------
// pricing (VP-084)

const CURRENCY = /^[A-Z]{3}$/;
/** Up to four packages with a real price, currency and terms. A package without a price is shown as "Contact us", never as a number. */
export function sanitizePackages(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, 12).map((p, i) => {
    const price = typeof p?.price === 'number' ? p.price : Number(String(p?.price ?? '').replace(/[^0-9.]/g, ''));
    const hasPrice = p?.price !== '' && p?.price != null && Number.isFinite(price) && price >= 0 && price < 1e9;
    const currency = CURRENCY.test(String(p?.currency || '').toUpperCase()) ? String(p.currency).toUpperCase() : '';
    const name = clip(p?.name, 60);
    if (!name) return null;
    return {
      id: clip(p?.id, 30).replace(/[^A-Za-z0-9_-]/g, '') || `pkg${i + 1}`, name, price: hasPrice && currency ? price : null, currency: hasPrice && currency ? currency : '',
      interval: ['once', 'month', 'year'].includes(p?.interval) ? p.interval : 'once', terms: clip(p?.terms, 160),
      features: (Array.isArray(p?.features) ? p.features : []).map((f) => clip(f, 80)).filter(Boolean).slice(0, 8), url: checkoutHref(p?.url), highlighted: !!p?.highlighted,
    };
  }).filter(Boolean).slice(0, 4);
}
export function formatPrice(pkg, locale = 'en-US') {
  if (!pkg || pkg.price == null) return 'Contact us';
  let s; try { s = new Intl.NumberFormat(locale, { style: 'currency', currency: pkg.currency, maximumFractionDigits: pkg.price % 1 ? 2 : 0 }).format(pkg.price); } catch { s = `${pkg.currency} ${pkg.price}`; }
  return pkg.interval === 'month' ? `${s} / month` : pkg.interval === 'year' ? `${s} / year` : s;
}

// ---------------------------------------------------------------------------------------------------------------
// checkout and conversion actions (VP-086, 087, 090)

/** Hosted checkout providers that handle the payment themselves. The page only links to them. */
export { CHECKOUT_HOSTS };
/**
 * A safe link to a checkout page: https, no credentials, no payment data in the URL, and either a known hosted
 * provider or a host the owner approved (`extraHosts`). Returns '' otherwise, so a bad link shows no button.
 */
export function checkoutHref(url, { extraHosts = [] } = {}) {
  const href = ctaHref('link', url);
  if (!/^https:\/\//i.test(href)) return '';
  let u; try { u = new URL(href); } catch { return ''; }
  if (u.username || u.password) return '';
  if (/(^|[?&])(card|cvv|cvc|pan|number|password|token|secret)=/i.test(u.search)) return '';
  const host = u.hostname.toLowerCase();
  const ok = [...CHECKOUT_HOSTS, ...extraHosts.map((h) => String(h).toLowerCase())].some((h) => host === h || host.endsWith(`.${h}`));
  return ok ? href : '';
}

/**
 * What happens after a form is sent. Allowed: show a message, scroll, download, open the booking calendar, redirect to
 * an https page. Refused: anything that sends email/SMS by itself, redirects back to the page it is on (a loop), or
 * uses a non-https destination.
 */
export function sanitizeAfterSubmit(raw, { pageUrl = '' } = {}) {
  const a = raw && typeof raw === 'object' ? raw : {};
  const message = clip(a.message, 200) || 'Thanks! We will be in touch.';
  if (a.kind === 'redirect') {
    const href = ctaHref('link', a.url);
    if (!/^https:\/\//i.test(href)) return { kind: 'message', message, rejected: 'The redirect address must start with https://' };
    try {
      const to = new URL(href); const here = pageUrl ? new URL(pageUrl) : null;
      if (here && to.origin === here.origin && to.pathname.replace(/\/$/, '') === here.pathname.replace(/\/$/, '')) return { kind: 'message', message, rejected: 'That would send visitors back to this same page.' };
    } catch { return { kind: 'message', message, rejected: 'Not a valid address' }; }
    return { kind: 'redirect', url: href, message };
  }
  if (a.kind === 'calendar') return isCalendarUrl(a.url) ? { kind: 'calendar', url: String(a.url).trim(), message } : { kind: 'message', message, rejected: 'Use a booking link from a supported calendar service' };
  if (a.kind === 'download') { const href = ctaHref('download', a.url); return href ? { kind: 'download', url: href, message } : { kind: 'message', message, rejected: 'The download must be an https link' }; }
  if (a.kind === 'scroll') return /^#[A-Za-z][A-Za-z0-9_-]{0,40}$/.test(String(a.value || '')) ? { kind: 'scroll', value: a.value, message } : { kind: 'message', message, rejected: 'Not a valid section' };
  return { kind: 'message', message };
}

// ---------------------------------------------------------------------------------------------------------------
// conversion action rules (VP-090): "when this answer is X, send the visitor here"

export const RULE_OPS = Object.freeze([
  { value: 'is', label: 'is' }, { value: 'is_not', label: 'is not' }, { value: 'contains', label: 'contains' }, { value: 'has_answer', label: 'has any answer' },
]);
export const MAX_AFTER_RULES = 5;
const RULE_KEY = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
const normAnswer = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Up to five rules, each with a form-box key, a test, and where to send the visitor (a thank-you button or an https redirect). Rules that are incomplete or unsafe are dropped, never half-kept. */
export function sanitizeAfterRules(raw, { pageUrl = '' } = {}) {
  const out = [];
  (Array.isArray(raw) ? raw : []).forEach((r, i) => {
    if (out.length >= MAX_AFTER_RULES || !r || typeof r !== 'object') return;
    const key = clip(r.key, 40); if (!RULE_KEY.test(key)) return;
    const op = RULE_OPS.some((o) => o.value === r.op) ? r.op : 'is';
    const value = clip(r.value, 80); if (op !== 'has_answer' && !value) return;
    const action = r.action === 'redirect' ? 'redirect' : 'button';
    const dest = sanitizeAfterSubmit({ kind: 'redirect', url: r.url }, { pageUrl });
    if (dest.kind !== 'redirect') return;
    out.push({ id: clip(r.id, 30).replace(/[^A-Za-z0-9_-]/g, '') || `rule${i + 1}`, key, op, value: op === 'has_answer' ? '' : value, action, url: dest.url, buttonText: clip(r.buttonText, 40) || 'Continue' });
  });
  return out;
}

/** The first rule whose test holds for what the visitor typed (answers keyed by box key), or null. Comparisons ignore case and extra spaces; nothing is inferred from anything the visitor did not type. */
export function matchAfterRule(rules, answers) {
  const a = answers && typeof answers === 'object' ? answers : {};
  for (const r of Array.isArray(rules) ? rules : []) {
    const have = normAnswer(a[r.key]); const want = normAnswer(r.value);
    const ok = r.op === 'has_answer' ? have !== '' : r.op === 'is_not' ? have !== want : r.op === 'contains' ? want !== '' && have.includes(want) : have === want && want !== '';
    if (ok) return r;
  }
  return null;
}

/** Thank-you text with the visitor's own first name only when it is known, never a half-filled sentence. */
export function thankYouText(template, tokens = {}) {
  const name = clip(tokens.firstname, 40);
  const t = String(template || 'Thanks{{ name}}! We will be in touch.');
  return t.replace(/\{\{\s*name\s*\}\}/g, name ? `, ${name}` : '').replace(/\{\{[^}]*\}\}/g, '').replace(/\s{2,}/g, ' ').trim();
}

// ---------------------------------------------------------------------------------------------------------------
// countdown (VP-085)

/**
 * One real deadline. Once passed it stays expired: there is no automatic reset or rolling deadline, which would be a
 * fake-urgency pattern. `timeZone` is only used to display the deadline in words.
 */
export function countdownState(countdown, now = Date.now(), timeZone = '') {
  const end = Date.parse(countdown?.endsAt || '');
  if (!countdown?.enabled || !Number.isFinite(end)) return { state: 'off' };
  const ms = end - now;
  if (ms <= 0) return { state: 'expired', endsAt: new Date(end).toISOString(), label: 'This offer has ended' };
  const s = Math.floor(ms / 1000);
  let when = ''; try { when = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', ...(timeZone ? { timeZone } : {}) }).format(new Date(end)); } catch { /* ignore */ }
  return { state: 'running', endsAt: new Date(end).toISOString(), remainingMs: ms, parts: { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 }, when };
}

// ---------------------------------------------------------------------------------------------------------------
// savings calculator (VP-088)

const OPS = ['add', 'sub', 'mul', 'div', 'min', 'max'];
const MAX_NODES = 40;
/**
 * calculator = { inputs: [{ key, label, min, max, step, default, unit? }], result: { label, unit, expr }, assumptions: string[] }
 * expr = number | { in: 'key' } | { op: 'add'|'sub'|'mul'|'div'|'min'|'max', args: [expr, expr, ...] }
 * Validation refuses unknown inputs/ops, depth beyond 6, more than 40 nodes, and requires at least one assumption line.
 */
export function sanitizeCalculator(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const inputs = (Array.isArray(r.inputs) ? r.inputs : []).slice(0, 6).map((i) => {
    const min = Number.isFinite(Number(i?.min)) ? Number(i.min) : 0; const max = Number.isFinite(Number(i?.max)) && Number(i.max) > min ? Number(i.max) : min + 100;
    const def = Math.max(min, Math.min(max, Number.isFinite(Number(i?.default)) ? Number(i.default) : min));
    const key = clip(i?.key, 20).replace(/[^a-z0-9_]/gi, '');
    return key && clip(i?.label, 60) ? { key, label: clip(i.label, 60), min, max, step: Number(i?.step) > 0 ? Number(i.step) : 1, default: def, unit: clip(i?.unit, 12) } : null;
  }).filter(Boolean);
  const keys = new Set(inputs.map((i) => i.key));
  let nodes = 0;
  const expr = (e, depth = 0) => {
    nodes += 1;
    if (nodes > MAX_NODES || depth > 6) return null;
    if (typeof e === 'number') return Number.isFinite(e) && Math.abs(e) < 1e9 ? e : null;
    if (e && typeof e === 'object' && typeof e.in === 'string') return keys.has(e.in) ? { in: e.in } : null;
    if (e && typeof e === 'object' && OPS.includes(e.op) && Array.isArray(e.args) && e.args.length >= 2 && e.args.length <= 6) {
      const args = e.args.map((a) => expr(a, depth + 1));
      return args.every((a) => a !== null) ? { op: e.op, args } : null;
    }
    return null;
  };
  const result = expr(r.result?.expr);
  const assumptions = (Array.isArray(r.assumptions) ? r.assumptions : []).map((a) => clip(a, 160)).filter(Boolean).slice(0, 5);
  if (!inputs.length || result === null || !assumptions.length) return null;
  return { inputs, result: { label: clip(r.result?.label, 80) || 'Estimated saving', unit: clip(r.result?.unit, 12), expr: result, decimals: Math.max(0, Math.min(2, Math.floor(Number(r.result?.decimals)) || 0)) }, assumptions };
}

/** Evaluate with the visitor's numbers (clamped to each input's range). Division by zero gives null, never Infinity. */
export function runCalculator(calc, values = {}) {
  if (!calc) return null;
  const v = Object.fromEntries(calc.inputs.map((i) => { const n = Number(values[i.key]); return [i.key, Math.max(i.min, Math.min(i.max, Number.isFinite(n) ? n : i.default))]; }));
  const go = (e) => {
    if (typeof e === 'number') return e;
    if (e.in) return v[e.in];
    const a = e.args.map(go);
    if (a.some((x) => x === null)) return null;
    switch (e.op) {
      case 'add': return a.reduce((x, y) => x + y);
      case 'sub': return a.reduce((x, y) => x - y);
      case 'mul': return a.reduce((x, y) => x * y);
      case 'div': return a.slice(1).some((y) => y === 0) ? null : a.reduce((x, y) => x / y);
      case 'min': return Math.min(...a);
      case 'max': return Math.max(...a);
      default: return null;
    }
  };
  const out = go(calc.result.expr);
  return out === null || !Number.isFinite(out) ? null : { value: Number(out.toFixed(calc.result.decimals)), inputs: v };
}

// ---------------------------------------------------------------------------------------------------------------
// proposal acknowledgment (VP-089)

export const ACK_NOTICE = 'This records that you read this proposal and agree to proceed. It is not a legally binding electronic signature.';
export const hashText = (text) => { let h = 0x811c9dc5; const s = String(text); for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };

/** The record stored with the lead: who ticked the box, which version of the proposal text, and when. Needs explicit consent and a name. */
export function makeAcknowledgment({ name, consent, proposalText, version = 1, now = Date.now() }) {
  const n = clip(name, 80);
  if (consent !== true) return { ok: false, error: 'Tick the box to confirm' };
  if (n.length < 2) return { ok: false, error: 'Type your name' };
  return { ok: true, answers: { 'ACKNOWLEDGED BY': n, 'ACKNOWLEDGED AT': new Date(now).toISOString(), 'PROPOSAL VERSION': String(version), 'PROPOSAL TEXT ID': hashText(proposalText || ''), 'NOTICE': ACK_NOTICE.slice(0, 160) } };
}
