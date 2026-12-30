// apps/video-outreach/src/lib/outreach/research/personalize.js
//
// Research-backed personalization: which researched facts a script, subject, thumbnail or page MAY use, and the text built from them.
// (VO-S01..S12, VO-C06..C08, VO-L07, VO-L10, and the readiness check VO-P12 / VO-C10.)
//
// The rule that governs everything here: a researched fact is used only after the user approved it or typed it themselves.
// A missing, unapproved, expired or uncertain fact is never guessed; the text falls back to safe, generic wording, and the result says which
// facts it used and which it left out, so nothing in a message is unexplained.
import { fillTemplate, contactValues, tokensIn } from '../draft.js';
import { TTL_MS } from './profile.js';
import { itemValues, ITEM_TOKEN_LABELS } from './selectedItem.js';
import { varValues, VAR_TOKEN_LABELS } from './approvedVars.js';

/** Facts a script can use, and the {{token}} that carries each one. */
/** The longest customer quote a script will carry. Longer quotes are not used (never cut short). */
export const TESTIMONIAL_MAX = 200;
export const RESEARCH_TOKENS = Object.freeze({ businessname: 'the business’s name', product: 'a product', service: 'a service', city: 'the location’s city', location: 'the location', offer: 'their published offer', industry: 'the industry', testimonial: 'a customer quote you have permission to use', ...ITEM_TOKEN_LABELS, ...VAR_TOKEN_LABELS });
const CONTACT_TOKENS = Object.freeze({ firstname: 'first name', lastname: 'last name', company: 'company', website: 'website', jobtitle: 'job title', email: 'email' });

const text = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

/**
 * The offer end the owner typed, as the ISO instant that is stored. THE RULE (one for the whole chain: Research input, variant builder, page and public contact answer):
 * a bare date (`2026-12-30`, what the field asks for) means the offer lasts through that whole UTC day, so it is stored as 23:59:59.999Z of that day; a full timestamp
 * with a time (`2026-12-30T12:00:00Z`) ends at exactly that instant. '' when it is not a readable date.
 */
export function offerEndFromInput(value) {
  const x = String(value ?? '').trim();
  const t = /^\d{4}-\d{2}-\d{2}$/.test(x) ? Date.parse(`${x}T23:59:59.999Z`) : Date.parse(x);
  return Number.isFinite(t) ? new Date(t).toISOString() : '';
}

/** A published offer is usable only when approved AND still in date (a future end date, or the user re-confirmed it within a day). */
export function offerUsable(rec, now = Date.now()) {
  const a = rec?.approved || {};
  if (!text(a.offer)) return { ok: false, reason: 'no approved offer' };
  if (a.offerExpiresAt) return Date.parse(a.offerExpiresAt) > now ? { ok: true } : { ok: false, reason: 'the offer has ended' };
  if (a.offerConfirmedAt && now - Date.parse(a.offerConfirmedAt) < TTL_MS.offers) return { ok: true };
  return { ok: false, reason: 'the offer has no end date and was not confirmed in the last day' };
}

/**
 * The value of each research token for one prospect: the user's own override first, then an approved value. Nothing unapproved appears.
 * @returns {{ values:Record<string,string>, left:{token:string, reason:string}[] }}
 */
export function researchValues(rec, { now = Date.now() } = {}) {
  const o = rec?.overrides || {}; const a = rec?.approved || {};
  const pick = (k) => text(o[k]) || text(a[k]);
  const values = {}; const left = [];
  const set = (token, v, why) => { if (v) values[token] = v; else left.push({ token, reason: why }); };
  set('businessname', pick('businessName'), 'no approved business name');
  set('product', pick('product'), 'no approved product');
  set('service', pick('service'), 'no approved service');
  set('industry', pick('industry'), 'no industry chosen');
  // A customer's quote is text only when you chose it AND permission for that exact quote is still ticked. Withdrawing permission removes it.
  const quote = text(a.testimonialQuote); const quoteId = a.testimonialQuoteId;
  // A customer's words are used whole or not at all: cutting a quote short can change what they said.
  if (quote && quoteId && a.testimonialPermission?.[quoteId] && quote.length <= TESTIMONIAL_MAX) values.testimonial = quote;
  else left.push({ token: 'testimonial', reason: !quote ? 'no quote chosen for use' : quote.length > TESTIMONIAL_MAX ? `that quote is longer than ${TESTIMONIAL_MAX} characters and is not cut short; choose a shorter one` : 'permission for that quote was withdrawn' });
  const loc = pick('location'); const city = pick('city');
  set('location', loc, 'no approved location'); set('city', city, 'no approved city');
  // An offer the user typed is theirs to vouch for, but an end date they set that has passed still removes it. An approved researched offer needs a date or a same-day confirmation.
  const typed = text(o.offer); const ended = a.offerExpiresAt && Date.parse(a.offerExpiresAt) <= now;
  if (typed && !ended) values.offer = typed;
  else if (!typed && offerUsable(rec, now).ok) values.offer = text(a.offer);
  else left.push({ token: 'offer', reason: ended ? 'the offer has ended' : offerUsable(rec, now).reason || 'no offer' });
  // The chosen product / service (VO-05): its description, price and links, only after the user chose the item.
  const it = itemValues(rec, { now }); Object.assign(values, it.values); left.push(...it.left);
  // Approved business variables (VO-10): price, headline, call-to-action text, booking and purchase links, phone, email, address, brand colour. An explicitly approved
  // link beats the chosen item's own link of the same token (it was approved for exactly this); nothing unapproved is ever added.
  const av = varValues(rec, { now }); Object.assign(values, av.values);
  for (const l of av.left) { if (!(l.token in values) && !left.some((x) => x.token === l.token)) left.push(l); }
  return { values, left };
}

/**
 * Build text from a template with the contact's own fields plus approved research. `fallbacks` is the existing greeting fallback map.
 * A token with no value falls back to its generic wording; a sentence that depends on a missing research fact is dropped whole.
 * @returns {{ text:string, used:{token:string,value:string,from:'contact'|'research'}[], left:{token:string,reason:string}[] }}
 */
export function buildText(template, contact, rec, { fallbacks = {}, now = Date.now() } = {}) {
  const rv = researchValues(rec, { now });
  const base = contactValues(contact);
  const values = { ...base, ...rv.values };
  const used = []; const left = [];
  const sentences = String(template || '').split(/(?<=[.!?])\s+/);
  const kept = [];
  for (const s of sentences) {
    const toks = [...new Set(tokensIn(s).map((t) => t.toLowerCase()))];
    const missingResearch = toks.filter((t) => RESEARCH_TOKENS[t] && !text(values[t]));
    if (missingResearch.length) { for (const t of missingResearch) left.push({ token: t, reason: rv.left.find((x) => x.token === t)?.reason || 'not available' }); continue; }
    for (const t of toks) if (text(values[t])) used.push({ token: t, value: text(values[t]), from: RESEARCH_TOKENS[t] ? 'research' : 'contact' });
    kept.push(s);
  }
  return { text: fillTemplate(kept.join(' '), values, fallbacks), used, left };
}

// ---------------------------------------------------------------- deterministic templates (no AI, no invented claims)

export const SCRIPT_TEMPLATES = Object.freeze({
  intro: { id: 'intro', label: 'Introduction', text: 'Hi {{firstName}}, I made this short video for {{company}}.' },
  product: { id: 'product', label: 'Product', text: 'Hi {{firstName}}, I made this short video for {{company}}. I noticed {{product}} and had an idea for how a video could show it off.' },
  service: { id: 'service', label: 'Service', text: 'Hi {{firstName}}, I made this short video for {{company}}. I had an idea for how a video could explain {{service}}.' },
  industry: { id: 'industry', label: 'Industry', text: 'Hi {{firstName}}, I made this short video for {{company}}. I work with {{industry}} businesses.' },
  testimonial: { id: 'testimonial', label: 'Customer quote', text: 'Hi {{firstName}}, I made this short video for {{company}}. I saw a customer say: \u201c{{testimonial}}\u201d.' },
  location: { id: 'location', label: 'Location', text: 'Hi {{firstName}}, I made this short video for {{company}}. I put it together with your {{city}} customers in mind.' },
  // VO-05: the product or service you chose on the research card, described in the words its own page used. No price is spoken: prices change and are for you to say.
  productDetail: { id: 'productDetail', label: 'Chosen product', text: 'Hi {{firstName}}, I made this short video for {{company}}. I noticed {{product}}: {{productDescription}} I had an idea for how a video could show it off.' },
  serviceDetail: { id: 'serviceDetail', label: 'Chosen service', text: 'Hi {{firstName}}, I made this short video for {{company}}. I noticed {{service}}: {{serviceDescription}} I had an idea for how a video could explain it.' },
  offer: { id: 'offer', label: 'Offer', text: 'Hi {{firstName}}, I made this short video for {{company}}. I saw you are running {{offer}} and thought a video could help people notice it.' },
  // Reviewed starting points by kind of business. They name no result and make no claim about the recipient; a line that needs a missing detail is left out.
  trades: { id: 'trades', label: 'Trades and home services', text: 'Hi {{firstName}}, I made this short video for {{company}}. A short video of a finished job can show homeowners in {{city}} what working with you looks like.' },
  food: { id: 'food', label: 'Restaurants and food', text: 'Hi {{firstName}}, I made this short video for {{company}}. A short video can show people in {{city}} the food and the room before they visit.' },
  property: { id: 'property', label: 'Property and real estate', text: 'Hi {{firstName}}, I made this short video for {{company}}. A short walk-through video can help people in {{city}} get a feel for a place before they visit.' },
  professional: { id: 'professional', label: 'Professional services', text: 'Hi {{firstName}}, I made this short video for {{company}}. A short video introduction can help new clients get to know the people behind {{company}}.' },
  health: { id: 'health', label: 'Health and clinics', text: 'Hi {{firstName}}, I made this short video for {{company}}. A short, friendly video can help new patients know what to expect before their first visit.' },
  retail: { id: 'retail', label: 'Shops and retail', text: 'Hi {{firstName}}, I made this short video for {{company}}. A short video can show shoppers in {{city}} what is on your shelves right now.' },
  fitness: { id: 'fitness', label: 'Fitness and wellness', text: 'Hi {{firstName}}, I made this short video for {{company}}. A short video can help people in {{city}} picture a first class with you.' },
  beauty: { id: 'beauty', label: 'Salons and beauty', text: 'Hi {{firstName}}, I made this short video for {{company}}. A short video can show new clients in {{city}} the space and the work.' },
  auto: { id: 'auto', label: 'Automotive', text: 'Hi {{firstName}}, I made this short video for {{company}}. A short video can show drivers in {{city}} how your team looks after a car.' },
  education: { id: 'education', label: 'Education and training', text: 'Hi {{firstName}}, I made this short video for {{company}}. A short video can help people see what a course with you is like before they sign up.' },
});

/** Which reviewed script suits an industry you approved (a word in the industry text). Returns a template id or ''. Never guesses from the business name. */
const INDUSTRY_WORDS = [
  ['trades', /plumb|electric|hvac|heating|cooling|roof|landscap|paint|carpent|contractor|cleaning|pest|handyman|remodel|construction/i],
  ['food', /restaurant|cafe|caf\u00e9|coffee|bakery|catering|bar\b|pizza|food|diner|bistro/i],
  ['property', /real estate|realtor|property|estate agent|letting|mortgage/i],
  ['professional', /law|attorney|legal|account|bookkeep|consult|financ|insurance|architect|agency/i],
  ['health', /dental|dentist|clinic|medical|doctor|physio|therap|chiropract|health|veterin/i],
  ['retail', /shop|store|retail|boutique|florist|jewel|furniture/i],
  ['fitness', /gym|fitness|yoga|pilates|personal train|wellness|martial/i],
  ['beauty', /salon|barber|beauty|spa\b|nail|hair|makeup/i],
  ['auto', /auto|car\b|mechanic|tyre|tire|garage|body shop|dealership/i],
  ['education', /school|tutor|training|academy|course|college|education|lesson/i],
];
export const suggestScriptId = (industry) => { const t = String(industry || ''); if (!t.trim()) return ''; const hit = INDUSTRY_WORDS.find(([, re]) => re.test(t)); return hit ? hit[0] : ''; };
export const CLOSINGS = Object.freeze([
  { id: 'simple', text: 'If it is useful, reply to this and we can talk it through.' },
  { id: 'book', text: 'If you would like to talk it through, you can pick a time below.' },
  { id: 'later', text: 'No pressure at all. I am happy to answer questions whenever suits you.' },
]);

/** Subject-line suggestions. Each uses only the contact's own name/company or an approved fact, never a claim about the recipient. */
export function subjectSuggestions(contact, rec, { now = Date.now(), fallbacks = {} } = {}) {
  const forms = ['A short video for {{company}}', '{{firstName}}, a quick idea for {{company}}', 'Something I made for {{company}}'];
  const withProduct = ['An idea for {{product}} at {{company}}'];
  const rv = researchValues(rec, { now });
  const all = [...forms, ...(rv.values.product ? withProduct : [])];
  return all.map((t) => buildText(t, contact, rec, { fallbacks, now }).text).filter((s, i, a) => s && !/\{\{/.test(s) && a.indexOf(s) === i);
}

/** CTA suggestions. The SENDER's configured destination is always first and is never changed; suggestions only vary the wording. */
export function ctaSuggestions(sender = {}) {
  const url = text(sender.ctaUrl); const label = text(sender.ctaLabel) || 'Book a call';
  if (!url) return { primary: null, wording: [], note: 'Set a booking or contact link in the sender settings first.' };
  return { primary: { label, url }, wording: [label, 'See how it would look', 'Talk it through'].filter((v, i, a) => a.indexOf(v) === i), note: 'The destination stays your own link.' };
}

/** What the prospect's own business offers is context, never the sender's price: a sender's proposal is built from sender settings only. */
export function senderProposal(sender = {}, accepted = []) {
  const items = (accepted || []).map((s) => text(s)).filter(Boolean).slice(0, 6);
  return { title: text(sender.offerTitle) || '', price: text(sender.offerPrice) || '', items, fromSender: true };
}

// ---------------------------------------------------------------- readiness (completeness only; never purchase intent)

/**
 * Whether what a chosen template needs is available for this prospect. A score of 100 means "nothing is missing", not "likely to buy".
 * @returns {{ have:string[], missing:{field:string,why:string}[], score:number, total:number, complete:boolean }}
 */
export function readiness(template, contact, rec, { now = Date.now(), needsBackground = false } = {}) {
  const need = [...new Set(tokensIn(template).map((t) => t.toLowerCase()))];
  const rv = researchValues(rec, { now });
  const c = contactValues(contact);
  const have = []; const missing = [];
  for (const t of need) {
    if (RESEARCH_TOKENS[t]) (rv.values[t] ? have : missing).push(rv.values[t] ? t : { field: t, why: rv.left.find((x) => x.token === t)?.reason || 'not available' });
    else if (CONTACT_TOKENS[t]) (text(c[t]) ? have : missing).push(text(c[t]) ? t : { field: t, why: `no ${CONTACT_TOKENS[t]} on the contact (a generic fallback is used)` });
  }
  if (needsBackground) {
    const ok = !!(rec?.selectedBackground || text(contact?.backgroundImage) || text(contact?.website));
    (ok ? have : missing).push(ok ? 'background' : { field: 'background', why: 'no website or image to use as the background' });
  }
  const total = have.length + missing.length;
  return { have, missing, score: total ? Math.round((have.length / total) * 100) : 100, total, complete: missing.length === 0 };
}

/** Campaign counts for the readiness dashboard, taken from the real records only (VO-C10). */
export function readinessCounts(contacts, research, template, { now = Date.now(), needsBackground = false } = {}) {
  let ready = 0; let partial = 0; let notStarted = 0; let blocked = 0;
  for (const c of contacts || []) {
    const rec = research?.[String(c.id)];
    if (!rec) { notStarted += 1; continue; }
    if (rec.status === 'failed' || rec.status === 'blocked') { blocked += 1; continue; }
    const r = readiness(template, c, rec, { now, needsBackground });
    if (r.complete) ready += 1; else partial += 1;
  }
  return { total: (contacts || []).length, ready, partial, notStarted, blocked };
}
