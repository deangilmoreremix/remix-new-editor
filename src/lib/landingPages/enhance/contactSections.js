/**
 * VP-022 Automatic Contact Sections: the pure parts. One `ContactDetails` section on the page, filled ONLY from the contact details and locations the owner approved
 * (approvedView), through the same picker, `autoFilled` marker, apply / undo and "Refresh from approved profile" as the other automatic sections (extraSections.js).
 *
 *   contactCandidates(view, { prefer })   the approved details as pickable rows: phone (tel: link, national text), email (mailto:), address (+ a plain directions
 *                                         link), hours as published, contact page / form link, one card per branch (the matching branch first), social links
 *   contactRow(...)                       the row a candidate writes into the section
 *   contactJsonLd(data)                   schema.org LocalBusiness for exactly what the page shows (an automatically filled section still as filled), '' otherwise
 *   protectContactEmails(data)            the public route's step for a section the owner asked to protect: the address leaves the HTML and the data and is
 *                                         revealed only after a click (a scraper deterrent, not secrecy)
 *   revealEmail(enc)                      what the page's click-to-reveal button does
 *
 * THE SENDER'S OWN DESTINATIONS ARE NEVER HERE. The prospect business's details (this module) and the sender's booking link, buttons, lead-form destination, phone
 * and email (profilePatch.SENDER_OWNED_KEY) are two different things: row fields are named so that none matches that list, and nothing in this module reads a
 * button, a form or a link of the page. No embedded third-party map: a directions link is only a link, and it loads nothing until the visitor follows it.
 * Pure; no network, no model.
 */
import { httpsLink } from './profileBlocks.js';
import { validatePhone, countryHint, validateEmail } from './factUtils.js';
import { choosePrimary, addressKey, parseHours } from './locations.js';
import { hashId } from './businessProfile.js';
import { clean, tidy } from './textFit.js';

export const CONTACT_GROUPS = Object.freeze(['details', 'locations', 'social']);
export const CONTACT_GROUP_LABEL = Object.freeze({ details: 'Contact details', locations: 'Our locations', social: 'Follow us' });
export const CONTACT_KIND_WORD = Object.freeze({ phone: 'Phone', email: 'Email', address: 'Address', hours: 'Opening hours', page: 'Contact page', form: 'Contact form', location: 'Branch', social: 'Social' });
/** What the owner is told, in the picker and the editor, about whose details these are. */
export const CONTACT_SENDER_NOTE = 'These are the business\u2019s own details, found on its website and approved by you. Your own booking link, buttons and lead form are never changed by them.';

const list = (v) => (Array.isArray(v) ? v : []);
const val = (f) => (f && typeof f === 'object' && 'value' in f ? f.value : null);
const line = (v, n = 160) => tidy(clean(v, n));
const MAPS = 'https://www.google.com/maps/search/?api=1&query=';
const GROUP_OF = { phone: 'details', email: 'details', address: 'details', hours: 'details', page: 'details', form: 'details', location: 'locations', social: 'social' };
const NETWORK = { facebook: 'Facebook', instagram: 'Instagram', x: 'X', twitter: 'X', linkedin: 'LinkedIn', youtube: 'YouTube', tiktok: 'TikTok', pinterest: 'Pinterest', yelp: 'Yelp', google: 'Google', threads: 'Threads', whatsapp: 'WhatsApp' };

/** A directions link for an address: the approved map link when there is one, else a plain search link built from the approved address text. Never an embed. */
export const directionsFor = (address, mapUrl) => httpsLink(mapUrl) || (line(address, 200) ? httpsLink(`${MAPS}${encodeURIComponent(line(address, 200))}`) : '');

/** A phone as the page shows and dials it: national text, an E.164 dial link (extensions are shown, not dialled). '' when the number is not valid. */
function phoneOf(raw, country) {
  const r = validatePhone(raw, { country });
  if (!r.ok) return null;
  const dial = String(r.e164 || r.tel || '').split(';')[0].replace(/[^+\d]/g, '');
  if (!/^\+?\d{7,15}$/.test(dial)) return null;
  return { text: line(r.display, 40), dial, key: dial.replace(/\D/g, '') };
}

/**
 * The approved details of a profile as candidates, in the order they appear on the page.
 * @param {object} view  approvedView(profile)
 * @param {{prefer?:{locationId?:string, branch?:string, city?:string}}} [opts]  the page's chosen branch / city: its branch card comes first
 * @returns {{id:string, name:string, description:string, group:string, row:object, raw?:object}[]}
 */
export function contactCandidates(view, { prefer } = {}) {
  if (!view || typeof view !== 'object') return [];
  const biz = view.business || {};
  const country = countryHint(val(biz.address), view.website);
  const locs = list(view.locations).filter((l) => l && typeof l === 'object' && !l.rejected);
  const order = choosePrimary(locs, { locationId: view.locationId, ...(prefer || {}) });
  const cards = order.ordered.length >= 2;   // branch cards only for a business with several branches; one branch's details are plain rows
  const one = !cards && order.ordered.length === 1 ? order.ordered[0] : null;
  const out = []; const seenPhone = new Set(); const seenMail = new Set(); const seenAddr = new Set(); const seenHours = new Set();
  const push = (kind, id, row, name, extra = {}) => out.push({ id: `${kind.slice(0, 2)}-${id}`, name: line(name, 100), description: line(row.text || row.label, 160), group: GROUP_OF[kind], row: { kind, ...row }, ...extra });

  // Branch cards first so that a detail a card already shows is not repeated as a plain row.
  const cardRows = [];
  if (cards) {
    order.ordered.slice(0, 8).forEach((l, i) => {
      const name = line(l.name, 80) || line(l.city, 60) || `Branch ${i + 1}`;
      const ph = l.phone ? phoneOf(l.phone, country) : null;
      const hours = line(l.hours, 160);
      const to = directionsFor(l.address, l.mapUrl) || httpsLink(l.pageUrl);
      if (ph) seenPhone.add(ph.key);
      if (l.address) seenAddr.add(addressKey(l.address));
      if (hours) seenHours.add(hours.toLowerCase());
      const row = { label: name, text: line(l.address, 200), ...(hours ? { hours } : {}), ...(ph ? { phoneText: ph.text, dial: ph.dial } : {}), ...(to ? { to } : {}), ...(l === order.primary ? { note: 'Your nearest branch' } : {}) };
      if (!row.text && !row.phoneText && !row.hours) return;
      cardRows.push({ kind: 'location', id: String(l.id || hashId(`${name}|${l.address}`)).replace(/[^a-z0-9_-]/gi, '').slice(0, 40), row, name: `Branch: ${name}` });
    });
  }

  // ---- phone numbers: the one branch's, the business's main number, then the approved extra ones
  const phones = [...(one?.phone ? [{ v: one.phone, loc: one.name }] : []), ...(val(biz.phone) ? [{ v: val(biz.phone), loc: '' }] : []), ...list(view.contacts).filter((c) => c.kind === 'phone').map((c) => ({ v: c.value, loc: c.locationName || '' }))];
  phones.forEach(({ v, loc }) => {
    const p = phoneOf(v, country);
    if (!p || seenPhone.has(p.key)) return;
    seenPhone.add(p.key);
    push('phone', p.key.slice(-12), { label: loc ? line(loc, 40) : 'Phone', text: p.text, to: `tel:${p.dial}` }, `Phone: ${p.text}${loc ? ` (${line(loc, 40)})` : ''}`);
  });
  // ---- email addresses (a private person's address never gets here: approvedView holds it back until the owner confirms it is the business's)
  const mails = [...(val(biz.email) ? [{ v: val(biz.email), loc: '' }] : []), ...(one?.email ? [{ v: one.email, loc: one.name }] : []), ...list(view.contacts).filter((c) => c.kind === 'email').map((c) => ({ v: c.value, loc: c.locationName || '' }))];
  mails.forEach(({ v, loc }) => {
    const r = validateEmail(v);
    if (!r.ok) return;
    const key = r.value.toLowerCase();
    if (seenMail.has(key) || !httpsOrMail(`mailto:${r.value}`)) return;
    seenMail.add(key);
    push('email', hashId(key), { label: loc ? line(loc, 40) : 'Email', text: line(r.value, 120), to: `mailto:${r.value}` }, `Email: ${r.value}`);
  });
  // ---- address (with a directions link), then opening hours exactly as published
  const addrs = [...(one?.address ? [{ v: one.address, map: one.mapUrl, loc: one.name }] : []), ...(val(biz.address) ? [{ v: val(biz.address), map: '', loc: '' }] : []), ...list(view.contacts).filter((c) => c.kind === 'address').map((c) => ({ v: c.value, map: '', loc: c.locationName || '' }))];
  addrs.forEach(({ v, map, loc }) => {
    const text = line(v, 200); const key = addressKey(text);
    if (!text || !key || seenAddr.has(key)) return;
    seenAddr.add(key);
    push('address', hashId(key), { label: loc ? line(loc, 40) : 'Address', text, ...(directionsFor(text, map) ? { to: directionsFor(text, map) } : {}) }, `Address: ${text}`);
  });
  const hours = [...(one?.hours ? [one.hours] : []), ...(val(biz.hours) ? [val(biz.hours)] : []), ...list(view.contacts).filter((c) => c.kind === 'hours').map((c) => c.value)];
  hours.forEach((v) => {
    const text = line(v, 200); const key = text.toLowerCase();
    if (!text || seenHours.has(key)) return;
    seenHours.add(key);
    push('hours', hashId(key), { label: 'Opening hours', text }, `Hours: ${text}`);
  });
  // ---- the contact page and form links the business published
  list(view.contacts).filter((c) => c.kind === 'contact_page' || c.kind === 'contact_form').forEach((c) => {
    const to = httpsLink(c.value);
    if (!to) return;
    const kind = c.kind === 'contact_form' ? 'form' : 'page';
    push(kind, hashId(to), { label: line(c.label, 40) || (kind === 'form' ? 'Send us a message' : 'Contact page'), text: kind === 'form' ? 'Send us a message' : 'Contact us online', to }, `${kind === 'form' ? 'Contact form' : 'Contact page'}: ${to.replace(/^https:\/\//, '').slice(0, 60)}`);
  });
  cardRows.forEach((c) => push('location', c.id, c.row, c.name));
  // ---- social profiles the owner approved (https only; each opens in a new tab with rel noopener)
  Object.entries(view.socialProfiles || {}).slice(0, 8).forEach(([k, u]) => {
    const to = httpsLink(u); const net = NETWORK[String(k).toLowerCase()] || line(String(k).replace(/^./, (c) => c.toUpperCase()), 24);
    if (!to || !net) return;
    push('social', String(k).replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 20), { label: net, text: net, to }, `${net} page`);
  });
  return out;
}
const httpsOrMail = (v) => /^mailto:[^\s"'<>()\\`,;?]+@[^\s"'<>()\\`,;?]+$/i.test(v) && v.length <= 254;

/** The business name shown at the top of the section (approved only). */
export const contactName = (view) => line(val(view?.business?.name), 120);

// ---------------------------------------------------------------------------------------------------------------
// schema.org LocalBusiness

const ldSafe = (json) => json.replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const DAY_NAME = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

/** openingHoursSpecification from hours text, only when EVERY part is unambiguous (locations.parseHours); [] otherwise (the text is still shown, nothing is guessed). */
export function hoursSpec(text) {
  const parsed = parseHours(text);
  if (!parsed) return [];
  const groups = new Map();
  parsed.days.filter((d) => !d.closed).forEach((d) => { const k = `${d.open}-${d.close}`; groups.set(k, [...(groups.get(k) || []), d]); });
  return [...groups.values()].map((ds) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: ds.map((d) => DAY_NAME[d.day]), opens: ds[0].open, closes: ds[0].close }));
}

const contactStillAuto = (props, helpers) => helpers.isAuto(props);

/** The ContactDetails sections of a page whose rows are still exactly what the automatic fill wrote (a hand-edited one is not the approved text any more). */
function autoContactSections(data, { allComponents, readMarker, isStillAuto }) {
  return allComponents(data).filter((c) => c.type === 'ContactDetails' && readMarker(c.props)?.kind === 'contact' && contactStillAuto(c.props, { isAuto: isStillAuto }));
}

/**
 * LocalBusiness JSON-LD for the contact section(s) as drawn (pass the data after hidden sections are removed). '' when no automatically filled section shows a telephone,
 * email or address. Only what the section shows is in it: a protected email is left out, hours only when they parse without doubt, social links as sameAs.
 * `<`, `>`, `&` and line separators are escaped so no value can end the script element.
 */
export function contactJsonLdFor(data, helpers) {
  const secs = autoContactSections(data, helpers);
  const nodes = [];
  secs.forEach((c) => {
    const name = line(c.props.name, 120);
    const rows = list(c.props.items);
    const protect = c.props.protect === 'yes';
    const pick = (k) => rows.filter((r) => r?.kind === k);
    const tel = pick('phone').map((r) => String(r.to || '').replace(/^tel:/, '')).filter((t) => /^\+?\d{7,15}$/.test(t));
    const mail = protect ? [] : pick('email').map((r) => String(r.to || '').replace(/^mailto:/, '')).filter(Boolean);
    const addr = pick('address').map((r) => line(r.text, 200)).filter(Boolean);
    const hrs = pick('hours').map((r) => line(r.text, 200)).filter(Boolean);
    const sameAs = pick('social').map((r) => httpsLink(r.to)).filter(Boolean);
    const maps = pick('address').map((r) => httpsLink(r.to)).filter(Boolean);
    const spec = hrs.length === 1 ? hoursSpec(hrs[0]) : [];
    if (name && (tel.length || mail.length || addr.length)) {
      nodes.push({ '@type': 'LocalBusiness', name, ...(tel[0] ? { telephone: tel[0] } : {}), ...(mail[0] ? { email: mail[0] } : {}), ...(addr[0] ? { address: { '@type': 'PostalAddress', streetAddress: addr[0] } } : {}), ...(maps[0] ? { hasMap: maps[0] } : {}), ...(spec.length ? { openingHoursSpecification: spec } : {}), ...(sameAs.length ? { sameAs } : {}) });
    }
    pick('location').forEach((r) => {
      const ln = line(r.label, 100); const dial = String(r.dial || '').replace(/[^+\d]/g, '');
      if (!name || !ln || !(r.text || dial)) return;
      const sp = r.hours ? hoursSpec(r.hours) : [];
      nodes.push({ '@type': 'LocalBusiness', name: `${name} ${ln}`.slice(0, 160), parentOrganization: { '@type': 'Organization', name }, ...(dial && /^\+?\d{7,15}$/.test(dial) ? { telephone: dial } : {}), ...(r.text ? { address: { '@type': 'PostalAddress', streetAddress: line(r.text, 200) } } : {}), ...(sp.length ? { openingHoursSpecification: sp } : {}) });
    });
  });
  if (!nodes.length) return '';
  return ldSafe(JSON.stringify({ '@context': 'https://schema.org', '@graph': nodes }));
}

// ---------------------------------------------------------------------------------------------------------------
// click-to-reveal email (anti-scrape), decided on the server

const toHex = (s) => Array.from(String(s)).reverse().map((ch) => ch.charCodeAt(0).toString(16).padStart(4, '0')).join('');
/** Decode what `protectContactEmails` wrote (reverse order, 4 hex digits a character). '' for anything that is not exactly that. */
export function revealEmail(enc) {
  const s = String(enc || '');
  if (!/^(?:[0-9a-f]{4}){3,120}$/.test(s)) return '';
  const out = (s.match(/.{4}/g) || []).map((h) => String.fromCharCode(parseInt(h, 16))).reverse().join('');
  return validateEmail(out).ok ? validateEmail(out).value : '';
}

/**
 * For every ContactDetails section the owner set to `protect: 'yes'`: each email row loses its address and its mailto link and keeps only `enc`. Applied by the public
 * route before the page is serialised, so the address is not in the HTML or in the page data a scraper reads; the editor and the owner's saved page keep the real address.
 */
export function protectContactEmails(data) {
  if (!data || !Array.isArray(data.content)) return data;
  const walk = (comps) => comps.map((c) => {
    if (!c || typeof c !== 'object') return c;
    let props = c.props;
    if (c.type === 'ContactDetails' && props?.protect === 'yes') {
      props = { ...props, items: list(props.items).map((r) => {
        if (r?.kind === 'email') { const addr = validateEmail(String(r.to || '').replace(/^mailto:/i, '') || r.text).value || validateEmail(r.text).value; return addr ? { kind: 'email', label: r.label, text: '', enc: toHex(addr) } : { kind: 'email', label: r.label, text: '' }; }
        return r;
      }) };
    }
    return props === c.props ? c : { ...c, props };
  });
  return { ...data, content: walk(data.content) };
}

