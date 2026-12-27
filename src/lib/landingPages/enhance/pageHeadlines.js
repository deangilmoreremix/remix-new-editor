/**
 * VP-015 Automatic Page Headlines: headline, subheadline and button-text candidates for the page's EXISTING text boxes, written
 * from owner-approved facts only. Deterministic and free: fixed formulas, no model, no network.
 *
 *   headlineCandidates(profile, puck, { objective, now })  -> { slots, held, note }
 *   planHeadline(puck, slot, candidate, { baseline, lastApplied }) -> { path, old, next, userTyped }
 *   applyHeadline(puck, slot, candidate, opts)  -> { data, change, previous }     (one reviewable, undoable change)
 *   undoHeadline(puck, change)                  -> { data, restored }
 *
 * Rules, all enforced here and covered by tests:
 *  - Facts come from approvedView(profile): business name, approved tagline and description, the first approved service and product,
 *    the primary approved location, a LIVE offer (not expired, not upcoming), a published aggregate rating (needs its count and source).
 *    An unapproved fact is never read.
 *  - Every candidate says which formula made it and where its words came from ("from: Approved tagline"). A candidate without a fact
 *    behind it (the button wording that follows the page goal) says so.
 *  - No superlatives, rankings, guarantees or invented scarcity ("best", "#1", "limited time", "only 3 left"), even when the
 *    site's own words contain them: such a candidate is held back and listed in `held` with the reason. No number appears that is
 *    not in the source fact. The formulas add punctuation only, never numbers, dates, plurals, articles or currency.
 *  - Each slot has a length limit that fits the box the design gives it (taken from the design's own text); a longer candidate is
 *    shortened at a word boundary and marked `shortened`, or left out. Lengths count what a person sees (grapheme clusters).
 *  - Names are cleaned: markup, {{tokens}} and [[accents]] removed, whitespace collapsed, ALL-CAPS Latin names turned into
 *    Title Case (short words such as "PLC" stay), non-Latin names are never recased.
 *  - Applying writes only to a text box the design already has (Hero headline / subhead / first button, else the menu bar or form button)
 *    and is a single change that can be undone. Text the person typed (anything that is neither the design's own starting text nor
 *    the last candidate applied) is never replaced without `confirmed: true`. Links are never touched.
 */
import { approvedView } from './approvedView.js';
import { getAt, findComponent, componentsOf } from './profilePatch.js';
import { choosePrimary } from './locations.js';
import { offerIsLive } from './factUtils.js';
import { aggregateShowable, ratingText } from './testimonials.js';
import { hasClaim, glyphLen, clamp, clean, tidy, tidyName, sentenceStart, fitText, lead } from './textFit.js';

export { hasClaim, tidyName, fitText };

export const SLOT_ORDER = Object.freeze(['headline', 'subheadline', 'cta']);
export const SLOT_LABEL = Object.freeze({ headline: 'Headline', subheadline: 'Subheadline', cta: 'Button text' });
const OBJECTIVE_LABEL = Object.freeze({ leads: 'capture leads', bookings: 'get bookings', awareness: 'introduce the business', sales: 'sell products' });
const GENERIC_CTA = Object.freeze({
  leads: ['Get in touch', 'Contact us', 'Send a message'],
  bookings: ['Book now', 'Book a visit', 'Make a booking'],
  sales: ['Shop now', 'See our products', 'Browse now'],
  awareness: ['Learn more', 'Watch the video', 'See how it works'],
});


/** The text boxes this page already has for each slot, with the limit the design's own text implies. */
export function headlineSlots(puck) {
  const out = {};
  const hero = componentsOf(puck).find((c) => c.type === 'Hero');
  const nav = componentsOf(puck).find((c) => c.type === 'NavBar');
  const len = (path) => glyphLen(tidy(clean(getAt(puck, path), 300)));
  if (hero) {
    const id = hero.props.id;
    if (typeof hero.props.headline === 'string') out.headline = { slot: 'headline', path: `${id}#headline`, limit: clamp(Math.round(len(`${id}#headline`) * 1.3), 48, 90), box: 'Hero headline' };
    if (typeof hero.props.subhead === 'string') out.subheadline = { slot: 'subheadline', path: `${id}#subhead`, limit: clamp(Math.round(len(`${id}#subhead`) * 1.4), 90, 200), box: 'Hero description' };
    const first = Array.isArray(hero.props.buttons) ? hero.props.buttons[0] : null;
    if (first && typeof first.label === 'string') out.cta = { slot: 'cta', path: `${id}#buttons[0].label`, limit: 28, box: 'Hero button' };
    else if (typeof hero.props.submitLabel === 'string' && hero.props.showForm !== 'no') out.cta = { slot: 'cta', path: `${id}#submitLabel`, limit: 24, box: 'Form button' };
  }
  if (!out.cta && nav && typeof nav.props.ctaLabel === 'string' && nav.props.ctaLabel) out.cta = { slot: 'cta', path: `${nav.props.id}#ctaLabel`, limit: 22, box: 'Menu bar button' };
  Object.values(out).forEach((s) => { s.current = clean(getAt(puck, s.path), 300); });
  return out;
}

/** What the approved profile can say, in one place. */
export function headlineFacts(profile, { now = Date.now(), prefer } = {}) {
  let view = null;
  try { view = approvedView(profile); } catch { view = null; }
  const v = view || {};
  const biz = v.business || {};
  const name = tidyName(biz.name?.value);
  const tagline = tidy(clean(biz.tagline?.value, 300));
  const description = tidy(clean(biz.description?.value, 600));
  const service = (v.services || []).map((s) => ({ s, text: tidy(clean(s?.name, 80)) })).find((x) => x.text);
  const product = (v.products || []).map((s) => ({ s, text: tidy(clean(s?.name, 80)) })).find((x) => x.text);
  const services = (v.services || []).map((s) => tidy(clean(s?.name, 60))).filter(Boolean).slice(0, 4);
  const products = (v.products || []).map((s) => tidy(clean(s?.name, 60))).filter(Boolean).slice(0, 4);
  let loc = null; try { const r = choosePrimary(v.locations || [], prefer || {}); loc = r.primary || r.ordered[0] || null; } catch { loc = null; }
  const city = tidy(clean(loc?.city, 60)) || '';
  const address = tidy(clean(loc?.address, 120));
  const offer = (v.offers || []).filter((o) => { try { return offerIsLive(o, now); } catch { return false; } }).map((o) => ({ o, text: tidy(clean(o?.name, 100)) })).find((x) => x.text);
  const rating = (v.ratings || []).find((r) => { try { return aggregateShowable(r) && typeof r.value === 'number'; } catch { return false; } });
  const siteHeadline = (v.headlines || []).map((h) => ({ h, text: tidy(clean(h?.text, 200)) })).find((x) => x.text);
  const selling = (v.sellingPoints || []).map((x) => ({ x, text: tidy(clean(x?.text, 160)) })).find((x) => x.text);
  return { name, tagline, description, service, product, services, products, city, address, offer, rating, siteHeadline, selling, any: !!(name || tagline || description || service || product || offer) };
}

const cand = (slot, id, text, formula, from, extra = {}) => ({ slot, id, text, formula, from, sourceKind: extra.generic ? 'generic' : 'fact', itemIds: extra.itemIds || [], ...extra });

/** Raw (unfitted) candidates per slot, in priority order. Each gets its text built from facts only. */
function formulas(f, objective) {
  const H = []; const S = []; const C = [];
  const dash = ' — ';
  if (f.tagline) H.push(cand('headline', 'h-tagline', f.tagline.replace(/[.。]+$/u, ''), '{tagline}', 'Approved tagline'));
  if (f.siteHeadline) H.push(cand('headline', 'h-site', f.siteHeadline.text.replace(/[.。]+$/u, ''), '{headline found on your website}', 'Headline from your website (approved)', { itemIds: [f.siteHeadline.h.id].filter(Boolean) }));
  if (f.service && f.city) H.push(cand('headline', 'h-service-place', `${sentenceStart(f.service.text)}${dash}${f.city}`, '{service} — {city}', `Approved service "${f.service.text}" and approved location "${f.city}"`, { itemIds: [f.service.s.id].filter(Boolean) }));
  if (f.name && f.service) H.push(cand('headline', 'h-name-service', `${f.name}${dash}${f.service.text}`, '{business} — {service}', `Business name and approved service "${f.service.text}"`, { itemIds: [f.service.s.id].filter(Boolean) }));
  if (f.product && f.name) H.push(cand('headline', 'h-product-name', `${sentenceStart(f.product.text)}${dash}${f.name}`, '{product} — {business}', `Approved product "${f.product.text}" and business name`, { itemIds: [f.product.s.id].filter(Boolean) }));
  if (f.offer) H.push(cand('headline', 'h-offer', f.offer.o.discount && !f.offer.text.toLowerCase().includes(String(f.offer.o.discount).toLowerCase()) ? `${f.offer.text}${dash}${tidy(clean(f.offer.o.discount, 40))}` : f.offer.text, '{live offer}', `Live offer "${f.offer.text}"`, { itemIds: [f.offer.o.id].filter(Boolean) }));
  if (f.name && f.city) H.push(cand('headline', 'h-name-place', `${f.name} · ${f.city}`, '{business} · {city}', `Business name and approved location "${f.city}"`));
  if (f.name) H.push(cand('headline', 'h-name', f.name, '{business}', 'Business name'));

  if (f.description) S.push(cand('subheadline', 's-description', f.description, '{description}', 'Approved description', { lead: true }));
  if (f.tagline && f.siteHeadline == null) S.push(cand('subheadline', 's-tagline', f.tagline, '{tagline}', 'Approved tagline'));
  if (f.services.length) S.push(cand('subheadline', 's-services', f.services.join(', '), '{service}, {service}, …', `Approved services (${f.services.length})`));
  if (f.products.length && (objective === 'sales' || !f.services.length)) S.push(cand('subheadline', 's-products', f.products.join(', '), '{product}, {product}, …', `Approved products (${f.products.length})`));
  if (f.rating) { const where = tidy(clean(f.rating.sourceName, 60)); const n = f.rating.reviewCount ?? f.rating.ratingCount; S.push(cand('subheadline', 's-rating', `${ratingText(f.rating)} · ${where || 'published rating'} (${n})`, '{rating} · {source} ({count})', `Published rating: ${ratingText(f.rating)}, ${where}, ${n} ratings`, { itemIds: [f.rating.id].filter(Boolean) })); }
  if (f.name && (f.address || f.city)) S.push(cand('subheadline', 's-place', `${f.name} · ${f.address || f.city}`, '{business} · {address or city}', 'Business name and approved location'));
  if (f.selling) S.push(cand('subheadline', 's-selling', f.selling.text.replace(/[.。]+$/u, ''), '{selling point}', 'Approved selling point', { itemIds: [f.selling.x.id].filter(Boolean) }));

  if (f.offer) C.push(cand('cta', 'c-offer', 'See the offer', 'fixed wording + a live offer exists', `Live offer "${f.offer.text}"`, { itemIds: [f.offer.o.id].filter(Boolean) }));
  (GENERIC_CTA[objective] || GENERIC_CTA.leads).forEach((t, i) => C.push(cand('cta', `c-goal-${i}`, t, 'wording for the page goal', `Your page goal: ${OBJECTIVE_LABEL[objective] || OBJECTIVE_LABEL.leads} (no business fact used)`, { generic: true })));
  return { headline: H, subheadline: S, cta: C };
}

/**
 * @param {object} profile  the reviewed business profile
 * @param {object} puck     the page's Puck data (the existing text boxes decide which slots exist and their length limits)
 * @param {{objective?:string, now?:number, prefer?:object}} [opts]
 * @returns {{slots:Record<string,{slot:string,path:string,box:string,limit:number,current:string,candidates:object[]}>, held:object[], note:string, facts:object}}
 */
export function headlineCandidates(profile, puck, { objective = 'leads', now = Date.now(), prefer } = {}) {
  const f = headlineFacts(profile, { now, prefer });
  const boxes = headlineSlots(puck);
  const raw = formulas(f, objective);
  const slots = {}; const held = [];
  SLOT_ORDER.forEach((slot) => {
    const box = boxes[slot];
    if (!box) return;
    const seen = new Set(); const list = [];
    for (const c of raw[slot]) {
      const fitted = c.lead ? { text: lead(c.text, box.limit), shortened: false } : fitText(c.text, box.limit);
      let text = fitted.text;
      if (slot === 'cta') text = tidy(text);
      if (!text) continue;
      const claim = hasClaim(text);
      if (claim) { held.push({ slot, id: c.id, text, from: c.from, reason: `Left out: it uses "${claim}", a claim that is not backed by your data.` }); continue; }
      const nums = (text.match(/\d+/g) || []); const srcNums = new Set((String(c.text).match(/\d+/g) || []));
      if (nums.some((n) => !srcNums.has(n))) continue;   // defensive: a number that is not in the source words is never allowed
      const key = text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({ ...c, text, shortened: fitted.shortened || c.lead === true && text !== tidy(c.text), length: glyphLen(text), limit: box.limit, fits: glyphLen(text) <= box.limit });
      if (list.length >= 5) break;
    }
    slots[slot] = { ...box, candidates: list };
  });
  const enough = !!(f.tagline || f.description || f.service || f.product || f.offer || f.city || f.rating || f.siteHeadline);
  const note = !f.any ? 'Approve your business name, a tagline or a service to get headline ideas. Nothing is made up without facts.' : !enough ? 'Only wording for your page goal is available. Approve a tagline, a service or a location for more ideas.' : '';
  return { slots, held, note, facts: { name: f.name, city: f.city } };
}

/** Is the current text something the person typed (neither the design's starting text nor a candidate we applied)? */
export function isUserTyped(current, { baseline = '', lastApplied = '' } = {}) {
  const cur = tidy(clean(current, 400));
  if (!cur) return false;
  return cur !== tidy(clean(baseline, 400)) && cur !== tidy(clean(lastApplied, 400));
}

/**
 * What applying one candidate would change, without changing anything.
 * @param {object} puck @param {string} slot @param {{text:string,from?:string,formula?:string}} candidate
 * @param {{baseline?:object, lastApplied?:string}} [opts]
 */
export function planHeadline(puck, slot, candidate, { baseline, lastApplied = '' } = {}) {
  const box = headlineSlots(puck)[slot];
  if (!box || !candidate?.text) return null;
  const old = getAt(puck, box.path);
  const baseValue = baseline === undefined ? undefined : getAt(baseline, box.path);
  const typed = baseline === undefined ? false : isUserTyped(old, { baseline: baseValue, lastApplied });
  return { slot, path: box.path, box: box.box, old: old ?? '', next: candidate.text, userTyped: typed, from: candidate.from, formula: candidate.formula };
}

const clone = (v) => JSON.parse(JSON.stringify(v ?? null));
function setPath(data, path, value) {
  const [id, rest] = String(path).split('#');
  const holder = findComponent(data, id);
  if (!holder?.props || !rest) return false;
  const keys = rest.split(/\.|\[|\]/).filter(Boolean);
  let o = holder.props;
  for (let i = 0; i < keys.length - 1; i += 1) { if (o[keys[i]] == null) return false; o = o[keys[i]]; }
  o[keys[keys.length - 1]] = value;
  return true;
}

/**
 * Write one candidate into its existing text box. Refuses (reason 'typed') when the person typed the current text and `confirmed` is not true.
 * @param {object} puck @param {string} slot @param {{text:string,from?:string,formula?:string}} candidate
 * @param {{baseline?:object, lastApplied?:string, confirmed?:boolean}} [opts]
 * @returns {{data:object, applied:boolean, reason?:string, change?:any, previous:object}}
 */
export function applyHeadline(puck, slot, candidate, { baseline, lastApplied = '', confirmed = false } = {}) {
  const plan = planHeadline(puck, slot, candidate, { baseline, lastApplied });
  if (!plan) return { data: puck, applied: false, reason: 'no-box', previous: puck };
  if (plan.userTyped && !confirmed) return { data: puck, applied: false, reason: 'typed', change: plan, previous: puck };
  const data = clone(puck);
  if (!setPath(data, plan.path, plan.next)) return { data: puck, applied: false, reason: 'no-box', previous: puck };
  return { data, applied: true, change: { slot, path: plan.path, old: plan.old, next: plan.next, from: plan.from }, previous: puck };
}

/** Put the old text back. If the text was edited again after applying, it is left alone (restored:false). */
export function undoHeadline(puck, change) {
  if (!change) return { data: puck, restored: false };
  if (tidy(clean(getAt(puck, change.path), 400)) !== tidy(clean(change.next, 400))) return { data: puck, restored: false };
  const data = clone(puck);
  return { data, restored: setPath(data, change.path, change.old) };
}
