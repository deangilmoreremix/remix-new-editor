// src/lib/outreach/research/approvedVars.js
//
// VO-10 slice B: APPROVED business variables. Nine facts a script, message, overlay or personal page may carry, each only after the user approved it or typed it:
//   price, headline, call-to-action text, booking link, purchase link, phone, email, address, brand colour.
//
// Rules (each has a test):
//   - Nothing is used until a person approved (or typed) that exact value. A rejected, revoked, invalid or missing value is simply absent: in drafts it shows the
//     existing "[add: ...]" gap marker, in a published page variant the field is not there at all. Nothing is guessed, completed or invented.
//   - Every value keeps where it came from: the page address and the time it was read (a typed value says "typed").
//   - Every decision is kept as a short trail (newest first, at most VAR_TRAIL_MAX per field): when, approved / rejected / revoked, which research revision, the note.
//   - Values live in rec.approved.vars (beside the other approved values), so a new scan of the same website never touches them (state.begin keeps `approved`).
//   - Strict validation here AND again in prospectPage.js / the server's sanitizeVariant: links are https and carry no secret, a phone or email is validated
//     before the server builds a phone / email link from it, a colour is #rrggbb, text has its HTML removed and a length cap.
// Pure: no network, no storage, no clock unless passed in.
import { safeUrl, TTL_MS } from './profile.js';
import { approve } from './state.js';
import { isCalendarUrl } from '../../landingPages/enhance/calendarHosts.js';
import { CHECKOUT_HOSTS } from '../../landingPages/enhance/checkoutHosts.js';

// RNE has no review/approvals.js or research/itemShape.js, so the two small helpers this file needs live here.
/** The research revision a decision was made against: the website the scan read and when. */
export const profileRevisionOf = (researchRec) => (researchRec?.snapshot?.at ? `${researchRec.snapshot.ref || researchRec.identity || ''}@${researchRec.snapshot.at}` : '');
/** A visible gap in generated text. */
const gap = (name) => `[add: ${name}]`;

export const VAR_TRAIL_MAX = 10;

/** field -> { token, label, gap, page } ; `token` is the {{token}} the field fills, `page` the page-variant key it feeds. */
export const VAR_FIELDS = Object.freeze({
  price: { token: 'price', label: 'Price', gap: 'a price', page: 'price' },
  headline: { token: 'headline', label: 'Headline', gap: 'a headline', page: 'subhead' },
  cta: { token: 'ctatext', label: 'Call-to-action text', gap: 'call-to-action text', page: 'ctaLabel' },
  bookingLink: { token: 'bookinglink', label: 'Booking link', gap: 'a booking link', page: 'bookingUrl' },
  purchaseLink: { token: 'purchaselink', label: 'Purchase link', gap: 'a purchase link', page: 'purchaseUrl' },
  phone: { token: 'businessphone', label: 'Phone', gap: 'a phone number', page: 'contact.phone' },
  email: { token: 'businessemail', label: 'Email', gap: 'an email address', page: 'contact.email' },
  address: { token: 'businessaddress', label: 'Address', gap: 'an address', page: 'contact.address' },
  brandColor: { token: 'brandcolor', label: 'Brand colour', gap: 'a brand colour', page: 'accent' },
});
export const VAR_KEYS = Object.freeze(Object.keys(VAR_FIELDS));
/** token -> label, merged into RESEARCH_TOKENS (a sentence needing one is left out when it is missing). */
export const VAR_TOKEN_LABELS = Object.freeze(Object.fromEntries(VAR_KEYS.map((k) => [VAR_FIELDS[k].token, `the approved ${VAR_FIELDS[k].label.toLowerCase()}`])));
const FIELD_OF_TOKEN = Object.freeze(Object.fromEntries(VAR_KEYS.map((k) => [VAR_FIELDS[k].token, k])));

// ---------------------------------------------------------------- validation (the same rules are re-applied wherever a value is used)

/** Text with HTML removed, whitespace collapsed and a length cap. */
// eslint-disable-next-line no-control-regex -- control characters are exactly what is being stripped
export const plain = (v, n) => String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/[<>`]/g, '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const SECRET_IN_URL = /[?&#](token|key|secret|sig|signature|auth|password|apikey|api_key|access_token)=/i;
const link = (u) => { const s = String(u ?? '').trim(); if (s.length > 2048 || /[\s"'<>()\\`]/.test(s)) return ''; const x = safeUrl(s); return x && /^https:\/\//i.test(x) && !SECRET_IN_URL.test(x) && !/[\s"'<>()\\`]/.test(x) ? x : ''; };
const digitsOf = (v) => String(v ?? '').replace(/\D/g, '');

/** The digits to dial for an approved phone ('+' kept when typed with one); '' when it is not a plausible number. */
export function dialOf(phone) {
  const raw = String(phone ?? '').trim();
  if (!/^\+?[\d\s().-]{7,30}$/.test(raw)) return '';
  const d = digitsOf(raw);
  return d.length >= 7 && d.length <= 15 ? `${raw.startsWith('+') ? '+' : ''}${d}` : '';
}
const EMAIL = /^[^\s@<>"'`()\\,;:]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

const CHECKS = {
  price: (v) => { const t = plain(v, 40); return /\d/.test(t) ? t : ''; },
  headline: (v) => { const t = plain(v, 160); return t.length >= 3 ? t : ''; },
  cta: (v) => { const t = plain(v, 60); return t.length >= 2 ? t : ''; },
  bookingLink: link,
  purchaseLink: link,
  phone: (v) => (dialOf(v) ? plain(v, 30) : ''),
  email: (v) => { const t = String(v ?? '').trim(); return t.length <= 120 && EMAIL.test(t) ? t : ''; },
  address: (v) => { const t = plain(v, 200); return t.length >= 5 ? t : ''; },
  brandColor: (v) => (/^#[0-9a-f]{6}$/i.test(String(v ?? '').trim()) ? String(v).trim().toLowerCase() : ''),
};
/** @returns {{ok:true, value:string}|{ok:false, reason:string}} */
export function validateVar(field, raw) {
  const check = CHECKS[field];
  if (!check) return { ok: false, reason: 'not a variable you can approve' };
  const value = check(raw);
  return value ? { ok: true, value } : { ok: false, reason: `that is not a usable ${VAR_FIELDS[field].label.toLowerCase()}` };
}

/**
 * What a page can do with a link: 'calendar' (a supported booking service), 'checkout' (a hosted checkout) or ''. The page only ever swaps an existing link of the same
 * kind (variants.js), so a business's own /book or /cart address is good for a script but is never put in a page variant.
 */
export function pageLinkKind(url) {
  const u = link(url); if (!u) return '';
  if (isCalendarUrl(u)) return 'calendar';
  const host = new URL(u).hostname.toLowerCase();
  return CHECKOUT_HOSTS.some((h) => host === h || host.endsWith(`.${h}`)) ? 'checkout' : '';
}

// ---------------------------------------------------------------- storing decisions

const varsOf = (rec) => (rec?.approved?.vars && typeof rec.approved.vars === 'object' ? rec.approved.vars : {});
const short = (v) => plain(v, 80);

/**
 * Record one decision about one field. `input` is the candidate: { value, sourceUrl, readAt } (researched) or { value, typed:true }.
 * The decision joins the field's trail (newest first, capped); the current value/decision are kept at the top of the entry.
 */
function decide(research, contactId, field, decision, input, { now = new Date().toISOString(), note = '' } = {}) {
  const rec = research?.[String(contactId)];
  if (!rec) return { research, ok: false, reason: 'no research for this prospect' };
  if (!VAR_FIELDS[field]) return { research, ok: false, reason: 'unknown variable' };
  const prev = varsOf(rec)[field];
  const candidate = input && typeof input === 'object' ? input : {};
  const typed = candidate.typed === true;
  // A revoke keeps the value it revokes; approve / reject judge the candidate that is shown.
  const rawValue = decision === 'revoked' ? (prev?.value ?? '') : candidate.value;
  const v = validateVar(field, rawValue);
  if (!v.ok) return { research, ok: false, reason: v.reason };
  const sourceUrl = typed ? '' : decision === 'revoked' ? (prev?.sourceUrl || '') : link(candidate.sourceUrl);
  if (!typed && decision !== 'revoked' && !sourceUrl) return { research, ok: false, reason: 'a researched value needs the page it was read from; type it instead' };
  const readAt = typed ? '' : decision === 'revoked' ? (prev?.readAt || '') : (Number.isFinite(Date.parse(candidate.readAt)) ? new Date(candidate.readAt).toISOString() : '');
  const method = decision === 'revoked' ? (prev?.method || 'typed') : typed ? 'typed' : 'researched';
  const revision = profileRevisionOf(rec);
  const entry = { decision, at: now, revision, value: short(v.value), method, ...(sourceUrl ? { sourceUrl } : {}), ...(readAt ? { readAt } : {}), ...(note ? { note: String(note).slice(0, 300) } : {}) };
  const trail = [entry, ...(Array.isArray(prev?.trail) ? prev.trail : [])].slice(0, VAR_TRAIL_MAX);
  const next = { value: v.value, method, sourceUrl, readAt, decision, at: now, revision, ...(note ? { note: String(note).slice(0, 300) } : {}), trail };
  return { research: approve(research, contactId, { vars: { ...varsOf(rec), [field]: next } }, { now }), ok: true, reason: '' };
}
export const approveVar = (research, contactId, field, input, opts) => decide(research, contactId, field, 'approved', input, opts);
export const rejectVar = (research, contactId, field, input, opts) => decide(research, contactId, field, 'rejected', input, opts);
/** Take an approval back: the value stays on the trail but is no longer used. */
export function revokeVar(research, contactId, field, opts) {
  const cur = varsOf(research?.[String(contactId)])[field];
  if (!cur || cur.decision !== 'approved') return { research, ok: false, reason: 'nothing approved to take back' };
  return decide(research, contactId, field, 'revoked', null, opts);
}

/** The trail of one field, newest first (at most VAR_TRAIL_MAX). Each entry: { decision, at, revision, value, method, sourceUrl?, readAt?, note? }. */
export const varTrail = (rec, field) => (Array.isArray(varsOf(rec)[field]?.trail) ? varsOf(rec)[field].trail.slice(0, VAR_TRAIL_MAX) : []);

// ---------------------------------------------------------------- what may be used

/** Is this field usable right now? A researched price must have been read within TTL_MS.prices; a typed one does not expire. */
function usable(rec, field, now) {
  const cur = varsOf(rec)[field];
  if (!cur || cur.decision !== 'approved') return { ok: false, reason: cur?.decision === 'rejected' ? 'you rejected it' : cur?.decision === 'revoked' ? 'you took the approval back' : `no approved ${VAR_FIELDS[field].label.toLowerCase()}` };
  const v = validateVar(field, cur.value);
  if (!v.ok) return { ok: false, reason: v.reason };
  if (field === 'price' && cur.method !== 'typed') {
    const age = now - Date.parse(cur.readAt);
    if (!Number.isFinite(age) || age < 0 || age > TTL_MS.prices) return { ok: false, reason: 'the price was read more than a day ago; type it, or scan again and approve it again' };
  }
  return { ok: true, value: v.value, cur };
}

/**
 * Token values from approved variables, why any are left out, and where each came from.
 * @returns {{ values:Record<string,string>, left:{token:string,reason:string}[], sources:Record<string,{typed:boolean,url:string,readAt:string}> }}
 */
export function varValues(rec, { now = Date.now() } = {}) {
  const values = {}; const left = []; const sources = {};
  for (const field of VAR_KEYS) {
    const { token } = VAR_FIELDS[field];
    const u = usable(rec, field, now);
    if (u.ok) { values[token] = u.value; sources[token] = { typed: u.cur.method === 'typed', url: u.cur.sourceUrl || '', readAt: u.cur.readAt || '' }; } else left.push({ token, reason: u.reason });
  }
  return { values, left, sources };
}
export const isVarToken = (token) => token in FIELD_OF_TOKEN;
/** Where one variable token's value came from ({typed, url, readAt}), or null when it is not an approved variable. */
export const varTokenSource = (rec, token, { now = Date.now() } = {}) => varValues(rec, { now }).sources[token] || null;

/**
 * Candidates the latest scan offers for each field, each with its page and read time, so a person can approve one. Nothing is chosen here.
 * @returns {Record<string, {value:string, sourceUrl:string, readAt:string, label?:string}[]>}
 */
export function varCandidates(profile) {
  const out = Object.fromEntries(VAR_KEYS.map((k) => [k, []]));
  const p = profile || {};
  const push = (field, fact, value, label = '') => {
    const v = validateVar(field, value);
    if (!v.ok || !fact?.sourceUrl) return;
    if (!out[field].some((c) => c.value.toLowerCase() === v.value.toLowerCase())) out[field].push({ value: v.value, sourceUrl: fact.sourceUrl, readAt: fact.discoveredAt || '', ...(label ? { label } : {}) });
  };
  for (const f of [...(p.products || []), ...(p.services || [])]) { if (f?.value?.price) push('price', f, f.value.price, f.value.name); }
  for (const f of p.headlines || []) push('headline', f, f.value?.text);
  for (const f of p.ctas || []) {
    push('cta', f, f.value?.text);
    if (f.value?.intent === 'booking') push('bookingLink', f, f.value?.url, f.value?.text);
    if (f.value?.intent === 'purchase') push('purchaseLink', f, f.value?.url, f.value?.text);
  }
  for (const f of p.services || []) push('bookingLink', f, f.value?.bookingUrl, f.value?.name);
  for (const f of p.products || []) push('purchaseLink', f, f.value?.purchaseUrl, f.value?.name);
  for (const f of p.contacts || []) { if (f?.value?.kind === 'phone') push('phone', f, f.value.value); if (f?.value?.kind === 'email') push('email', f, f.value.value); }
  for (const f of p.locations || []) push('address', f, f.value?.address, f.value?.name);
  for (const f of p.brand?.colors || []) push('brandColor', f, f.value);
  return out;
}

/** What a newer scan changed: an approved researched value the profile no longer offers. Nothing is changed (the approval stays); the person decides. */
export function varDrift(rec, profile) {
  const cands = varCandidates(profile); const out = [];
  for (const [field, cur] of Object.entries(varsOf(rec))) {
    if (cur?.decision !== 'approved' || cur.method === 'typed') continue;
    if (!cands[field]?.some((c) => c.value.toLowerCase() === String(cur.value).toLowerCase())) out.push({ field, value: cur.value });
  }
  return out;
}

// ---------------------------------------------------------------- the page variant

/**
 * The fields an approved-variable set contributes to ONE prospect's page variant (already validated; the server and prospectPage.js check again).
 * Every field comes ONLY from an approved variable: the chosen product / service's own price and links stay in scripts (VO-05), a page gets them only after they are approved here too.
 * @returns {{ fields:object, included:string[], omitted:{what:string,why:string}[] }}
 */
export function variantFields(rec, { now = Date.now() } = {}) {
  const { values: v, sources } = varValues(rec, { now });
  const fields = {}; const included = []; const omitted = [];
  if (v.price) { const s = sources.price; fields.price = v.price; fields.priceMethod = s.typed ? 'typed' : 'researched'; if (!s.typed) fields.priceReadAt = s.readAt; included.push('price'); }
  if (v.headline) { fields.subhead = v.headline; included.push('business headline'); }
  if (v.ctatext) { fields.ctaLabel = v.ctatext; included.push('button text'); }
  if (v.bookinglink) { if (pageLinkKind(v.bookinglink) === 'calendar') { fields.bookingUrl = v.bookinglink; included.push('booking link'); } else omitted.push({ what: 'booking link', why: 'not a supported calendar service, so the page keeps its own button (it is still used in scripts)' }); }
  if (v.purchaselink) { if (pageLinkKind(v.purchaselink) === 'checkout') { fields.purchaseUrl = v.purchaselink; included.push('purchase link'); } else omitted.push({ what: 'purchase link', why: 'not a supported hosted checkout, so the page keeps its own button (it is still used in scripts)' }); }
  if (v.brandcolor) { fields.accent = v.brandcolor; included.push('brand colour'); }
  const contact = {};
  if (v.businessphone) contact.phone = v.businessphone;
  if (v.businessemail) contact.email = v.businessemail;
  if (v.businessaddress) contact.address = v.businessaddress;
  for (const k of Object.keys(contact)) included.push(k === 'phone' ? 'phone' : k === 'email' ? 'email' : 'address');
  if (Object.keys(contact).length) fields.contact = contact;
  return { fields, included, omitted };
}

/** Re-validate a `variantFields` result (what prospectPage.js does with whatever it is handed). Anything invalid is dropped. */
export function cleanVariantFields(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  const put = (key, field, val) => { const c = validateVar(field, val); if (c.ok) out[key] = c.value; };
  put('price', 'price', r.price);
  if (out.price) { if (r.priceMethod === 'typed') out.priceMethod = 'typed'; else if (r.priceMethod === 'researched' && Number.isFinite(Date.parse(r.priceReadAt))) { out.priceMethod = 'researched'; out.priceReadAt = new Date(r.priceReadAt).toISOString(); } else delete out.price; } put('subhead', 'headline', r.subhead); put('ctaLabel', 'cta', r.ctaLabel);
  if (pageLinkKind(r.bookingUrl) === 'calendar') put('bookingUrl', 'bookingLink', r.bookingUrl);
  if (pageLinkKind(r.purchaseUrl) === 'checkout') put('purchaseUrl', 'purchaseLink', r.purchaseUrl);
  put('accent', 'brandColor', r.accent);
  const c = r.contact && typeof r.contact === 'object' ? r.contact : {};
  const contact = {};
  for (const [k, field] of [['phone', 'phone'], ['email', 'email'], ['address', 'address']]) { const x = validateVar(field, c[k]); if (x.ok) contact[k] = x.value; }
  if (Object.keys(contact).length) out.contact = contact;
  return out;
}

// ---------------------------------------------------------------- drafts: the text, with a visible gap

/**
 * One line per variable for the message pack: the approved value with its sources, or the "[add: ...]" gap. Nothing unapproved appears.
 * @returns {{ text:string, sources:{label:string,url:string}[], missing:string[] }}
 */
export function variableLines(rec, { now = Date.now() } = {}) {
  const { values, sources } = varValues(rec, { now });
  const lines = []; const src = []; const missing = [];
  for (const field of VAR_KEYS) {
    const { token, label, gap: g } = VAR_FIELDS[field];
    if (values[token]) {
      lines.push(`${label}: ${values[token]}`);
      const s = sources[token];
      src.push(s.typed ? { label: 'Typed by you', url: '' } : { label: 'From their website', url: s.url });
    } else { lines.push(`${label}: ${gap(g)}`); missing.push(g); }
  }
  return { text: lines.join('\n'), sources: src, missing };
}
