/**
 * Small pure helpers for the facts of Task 03 (VP-007 videos, VP-008 offers, VP-009 contact details).
 * Imports only the dependency-free embedProviders.js, so businessProfile.js, savedProfile.js and the editor can all use them without a cycle.
 *
 *   classifyVideoUrl(url)       what kind of video address it is (hosted file / embed provider), or null
 *   videoPlayerSource(video)    the address the page's own video player can play, or '' (a file the player plays, or an embed address with its title / source page / picture)
 *   validatePhone(raw, {country})  { ok, value, display, tel, error, e164, national, country, valid, warning }   never adds a country code that was not published;
 *                               with a country hint (countryHint) a number is checked and formatted by libphonenumber-js (MIT, "min" metadata)
 *   countryHint(...texts)       a two-letter country from a web address's country domain or an address's country name / postal code, or ''
 *   validateEmail(raw)          { ok, value, personal, error }
 *   offerStatus(offer, now)     'expired' | 'upcoming' | 'active' | 'undated'
 *   offerStatusLabel(offer, now)  the words the review and the page use for that state ("Ended 2026-12-31", "Starts 2027-01-05", "No end date published")
 *   offerDuplicateKeys(offer)   the keys under which two offers count as the same one (same title + terms, or same source + discount)
 *   contactDisplay(contact)     the text a contact detail is shown with
 */

import { parsePhoneNumberFromString } from 'libphonenumber-js/min';
import { EMBED_PROVIDER_IDS, parseEmbed, withEmbedMeta } from './embedProviders.js';

const clip = (v, n = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// ---------------------------------------------------------------------------------------------------------------
// videos

const FILE_EXT = /\.(mp4|webm|mov|m4v|ogv|m3u8)(?:[?#]|$)/i;
/** Files the published page's player (a plain <video>, with hls.js for .m3u8) can play. */
const PLAYABLE_EXT = /\.(mp4|webm|mov|m4v|m3u8)(?:[?#]|$)/i;
/**
 * Embed providers the page's video player plays inside itself (click-to-load facade + each provider's own player API; see
 * puck/embedPlayer.jsx). Recognition and address building live in embedProviders.js, the only place that decides what may be embedded.
 */
export const PLAYER_EMBED_PROVIDERS = EMBED_PROVIDER_IDS;
export const EMBED_PROVIDERS = EMBED_PROVIDER_IDS;

/** @returns {{ kind:'file'|'embed', provider:string, key:string, playableFile:boolean, https:boolean }|null} */
export function classifyVideoUrl(input) {
  let u;
  try { u = new URL(String(input ?? '').trim()); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol) || !u.hostname || u.username || u.password) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const path = u.pathname || '';
  const https = u.protocol === 'https:';
  const e = parseEmbed(input);
  if (e) return { kind: 'embed', provider: e.provider, key: e.key, playableFile: false, https: e.https };
  if (FILE_EXT.test(path)) return { kind: 'file', provider: '', key: `${host}${path}`, playableFile: PLAYABLE_EXT.test(path) && https, https };
  return null;
}

/**
 * The address to put in the page's video player for an approved video, or '' when the player cannot play it (a file format it
 * does not play, or an http embed). Those are offered as a link instead.
 */
export function videoPlayerSource(video) {
  const c = classifyVideoUrl(video?.url);
  if (!c || !c.https) return '';
  if (c.kind === 'file') return c.playableFile ? String(video.url) : '';
  return PLAYER_EMBED_PROVIDERS.includes(c.provider) ? withEmbedMeta(video.url, { title: video.title, sourcePage: video.sourcePage, thumbnail: video.thumbnail }) : '';
}

export const PROVIDER_LABEL = Object.freeze({ youtube: 'YouTube', vimeo: 'Vimeo', wistia: 'Wistia' });
/** "Video file", "YouTube embed", ... for the review. */
export function videoKindLabel(video) {
  if (video?.kind === 'embed') return `${PROVIDER_LABEL[video.provider] || 'Embedded'} embed`;
  return 'Video file';
}

// ---------------------------------------------------------------------------------------------------------------
// phone numbers

const EXT = /\s*(?:ext\.?|extension|x)\s*(\d{1,6})\s*$/i;

/**
 * A phone number as a person would read it. Valid: only digits, spaces and + ( ) - . characters, 7 to 15 digits, a leading + only
 * at the start, no run of one repeated digit. `value` is the number as published (whitespace tidied); `display` groups a North
 * American number and otherwise keeps the published grouping; `tel` is the dialling form for a tel: link. No country code is added.
 * @returns {{ok:true,value:string,display:string,tel:string,error:''}|{ok:false,value:string,display:'',tel:'',error:string}}
 */
export function validatePhone(raw, opts = {}) {
  const bad = (error) => ({ ok: false, value: clip(raw, 60), display: '', tel: '', error, e164: '', national: '', country: '', valid: false, warning: '' });
  let s = clip(raw, 60);
  if (!s) return bad('Enter a phone number');
  s = s.replace(/^tel:/i, '').replace(/%20/g, ' ').replace(/%2B/gi, '+');
  const ext = EXT.exec(s);
  const main = ext ? s.slice(0, ext.index).trim() : s;
  if (/[^\d\s+().-]/.test(main)) return bad('A phone number can only have digits, spaces and + ( ) - .');
  if (/\+/.test(main.slice(1))) return bad('The + can only be at the start of the number');
  const digits = main.replace(/\D/g, '');
  if (digits.length < 7) return bad('That phone number is too short');
  if (digits.length > 15) return bad('That phone number is too long');
  if (/^(\d)\1+$/.test(digits)) return bad('That does not look like a real phone number');
  if (main.startsWith('+') && digits.startsWith('0')) return bad('A number starting with + needs a country code that does not begin with 0');
  const plus = main.startsWith('+');
  const tidy = main.replace(/\s+/g, ' ').trim();
  let display = tidy;
  const nanp = plus ? (digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : '') : (digits.length === 10 ? digits : '');
  if (nanp && /^[2-9]\d{2}[0-9]\d{6}$/.test(nanp)) display = `${plus ? '+1 ' : ''}(${nanp.slice(0, 3)}) ${nanp.slice(3, 6)}-${nanp.slice(6)}`;
  const value = ext ? `${tidy} ext. ${ext[1]}` : tidy;
  // libphonenumber-js: a number with a + (or with a country hint) must be possible for its country (length rules); `valid` is the stricter pattern check,
  // reported as a warning only, so a real but unusual number is never blocked.
  const country = /^[A-Za-z]{2}$/.test(String(opts.country || '')) ? String(opts.country).toUpperCase() : '';
  const parsed = plus || country ? parseSafe(main, country) : null;
  let e164 = ''; let national = ''; let found = ''; let valid = false; let warning = '';
  if (parsed) {
    if (!parsed.isPossible()) return bad(country && !plus ? `That does not look like a phone number for ${country}` : 'That phone number has the wrong number of digits for its country code');
    e164 = parsed.number; found = parsed.country || country; national = parsed.formatNational(); valid = parsed.isValid();
    if (!valid) warning = 'This number is not in a format phone companies use. Check it before you approve it.';
    // At home (the business's own country) a number is read nationally; from abroad it keeps its international form.
    if (country && (parsed.country === country || (parsed.countryCallingCode === '1' && ['US', 'CA'].includes(country)))) display = national;
    else if (plus && !nanp) display = parsed.formatInternational();
    else if (!plus && !nanp) display = national;
  } else if (!plus && nanp && /^[2-9]\d{2}[0-9]\d{6}$/.test(nanp)) { e164 = `+1${nanp}`; national = display; found = ''; }
  return { ok: true, value, display: ext ? `${display} ext. ${ext[1]}` : display, tel: `${country && !plus && e164 ? e164 : `${plus ? '+' : ''}${digits}`}${ext ? `;ext=${ext[1]}` : ''}`, error: '', e164, national: ext && national ? `${national} ext. ${ext[1]}` : national, country: found, valid, warning };
}

function parseSafe(text, country) { try { return parsePhoneNumberFromString(text, country || undefined) || null; } catch { return null; } }

// country domain -> country (the common ones: a domain such as .co.uk or .de is the strongest hint the business publishes; .com says nothing)
const TLD_COUNTRY = Object.freeze({ us: 'US', ca: 'CA', uk: 'GB', gb: 'GB', ie: 'IE', au: 'AU', nz: 'NZ', de: 'DE', fr: 'FR', es: 'ES', it: 'IT', nl: 'NL', be: 'BE', ch: 'CH', at: 'AT', se: 'SE', no: 'NO', dk: 'DK', fi: 'FI', pt: 'PT', pl: 'PL', in: 'IN', za: 'ZA', mx: 'MX', br: 'BR', sg: 'SG', jp: 'JP' });
const COUNTRY_NAME = [[/\b(united states|u\.?s\.?a\.?|usa)\b/i, 'US'], [/\bcanada\b/i, 'CA'], [/\b(united kingdom|u\.?k\.?|england|scotland|wales|northern ireland)\b/i, 'GB'], [/\bireland\b/i, 'IE'], [/\baustralia\b/i, 'AU'], [/\bnew zealand\b/i, 'NZ'], [/\b(germany|deutschland)\b/i, 'DE'], [/\bfrance\b/i, 'FR'], [/\bspain\b/i, 'ES'], [/\bitaly\b/i, 'IT'], [/\bnetherlands\b/i, 'NL'], [/\bindia\b/i, 'IN'], [/\bsouth africa\b/i, 'ZA'], [/\bmexico\b/i, 'MX']];
const US_STATES = 'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' ');
const CA_PROVINCES = 'AB BC MB NB NL NS NT NU ON PE QC SK YT'.split(' ');

/**
 * A two-letter country the business's own published words point to: a country name in an address, a US state + ZIP, a Canadian province +
 * postal code, a UK postcode, or a country web domain. '' when nothing says (a .com address says nothing, and nothing is guessed).
 */
export function countryHint(...texts) {
  const list = texts.map((t) => String(t ?? '')).filter(Boolean);
  for (const t of list) { for (const [rx, c] of COUNTRY_NAME) if (rx.test(t)) return c; }
  for (const t of list) {
    if (new RegExp(`\\b(${CA_PROVINCES.join('|')})\\s+[A-Z]\\d[A-Z][ -]?\\d[A-Z]\\d\\b`).test(t)) return 'CA';
    if (new RegExp(`\\b(${US_STATES.join('|')})\\s+\\d{5}(?:-\\d{4})?\\b`).test(t)) return 'US';
    if (/\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b/.test(t)) return 'GB';
  }
  for (const t of list) {
    let host = '';
    try { host = new URL(/^[a-z]+:\/\//i.test(t) ? t : `https://${t}`).hostname.toLowerCase(); } catch { host = ''; }
    const m = /\.([a-z]{2})$/.exec(host);
    if (m && TLD_COUNTRY[m[1]]) return TLD_COUNTRY[m[1]];
  }
  return '';
}

// ---------------------------------------------------------------------------------------------------------------
// email addresses

const FILE_TLDS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'css', 'js', 'ico', 'avif', 'woff', 'woff2', 'pdf']);
const FREE_MAIL = /^(gmail|googlemail|yahoo|ymail|rocketmail|hotmail|outlook|live|msn|aol|icloud|me|mac|proton|protonmail|pm|gmx|mail|zoho|yandex|qq|163|126|fastmail|hey)\.[a-z.]{2,}$/i;
const ROLE_WORDS = new Set(['info', 'contact', 'hello', 'hi', 'sales', 'support', 'admin', 'office', 'mail', 'team', 'service', 'services', 'help', 'enquiries', 'enquiry', 'inquiries', 'inquiry', 'booking', 'bookings', 'reservations', 'orders', 'billing', 'accounts', 'jobs', 'careers', 'hr', 'press', 'media', 'marketing', 'reception', 'frontdesk', 'studio', 'shop', 'store', 'estimates', 'quotes', 'welcome']);

/**
 * @returns {{ok:true,value:string,personal:boolean,error:''}|{ok:false,value:string,personal:false,error:string}}
 * `personal` is true when the address looks like a private person's rather than the business's own: a free-mail provider
 * (gmail, outlook ...) or a first.last name before the @ that is not a role such as info@ or sales@. It is a warning, never a block.
 */
export function validateEmail(raw) {
  const s = clip(raw, 254).replace(/^mailto:/i, '').split('?')[0].trim();
  const bad = (error) => ({ ok: false, value: s, personal: false, error });
  if (!s) return bad('Enter an email address');
  if (!/^[A-Za-z0-9._%+'-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(s) || /\.\./.test(s) || /^\.|\.@/.test(s)) return bad('That does not look like an email address');
  const [local, domain] = s.toLowerCase().split('@');
  if (FILE_TLDS.has(domain.split('.').pop())) return bad('That is a file name, not an email address');
  const role = ROLE_WORDS.has(local.replace(/[._-]+/g, ''));
  const personal = FREE_MAIL.test(domain) || (!role && /^[a-z]{2,}[._-][a-z]{2,}$/.test(local));
  return { ok: true, value: s.toLowerCase(), personal, error: '' };
}

// ---------------------------------------------------------------------------------------------------------------
// offers

/**
 * Where an offer stands: `expired` when its published end date is before today (the whole end day still counts), `upcoming` when
 * it has not started, `active` when a date range includes today, `undated` when the site published no usable date.
 */
export function offerStatus(offer, now = Date.now()) {
  const end = /^\d{4}-\d{2}-\d{2}$/.test(String(offer?.endsAt || '')) ? Date.parse(`${offer.endsAt}T23:59:59Z`) : NaN;
  const start = /^\d{4}-\d{2}-\d{2}$/.test(String(offer?.startsAt || '')) ? Date.parse(`${offer.startsAt}T00:00:00Z`) : NaN;
  if (Number.isFinite(end) && end < now) return 'expired';
  if (Number.isFinite(start) && start > now) return 'upcoming';
  return Number.isFinite(end) || Number.isFinite(start) ? 'active' : 'undated';
}

/** Is the offer shown as a live offer on a page right now? An undated offer is (the site published no end), an upcoming or expired one is not. */
export const offerIsLive = (offer, now = Date.now()) => { const st = offerStatus(offer, now); return st === 'active' || st === 'undated'; };

/** The words the owner and the page use for where an offer stands. Nothing is invented: "No end date published" is said instead of a date. */
export function offerStatusLabel(offer, now = Date.now()) {
  const st = offerStatus(offer, now);
  if (st === 'expired') return `Ended ${offer.endsAt}`;
  if (st === 'upcoming') return `Starts ${offer.startsAt}`;
  if (st === 'undated') return 'No end date published';
  return offer.endsAt ? `Until ${offer.endsAt}` : 'No end date published';
}

const dupText = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9%$]+/g, ' ').trim();
/**
 * Two offers are the same offer when they have the same title and terms, or the same source page and discount. Returned as keys, so a list can be
 * checked in one pass (an offer with a key another already has is a duplicate).
 */
export function offerDuplicateKeys(offer) {
  const title = dupText(offer?.name);
  const keys = [];
  if (title) keys.push(`t|${title}|${dupText(offer?.terms)}`);
  const src = String(offer?.provenance?.sourceUrl || offer?.sourceUrl || '').toLowerCase().replace(/[#?].*$/, '').replace(/\/$/, '');
  const disc = dupText(offer?.discount);
  if (src && disc) keys.push(`s|${src}|${disc}`);
  return keys;
}

// ---------------------------------------------------------------------------------------------------------------
// contact details

export const CONTACT_KINDS = Object.freeze(['phone', 'email', 'address', 'hours', 'contact_page', 'contact_form']);
export const CONTACT_KIND_LABEL = Object.freeze({ phone: 'Phone', email: 'Email', address: 'Address', hours: 'Opening hours', contact_page: 'Contact page', contact_form: 'Contact form' });

/** The text a contact detail is shown with (a phone number grouped for reading, an address as written, a link as its address). */
export function contactDisplay(contact) {
  if (!contact) return '';
  if (contact.kind === 'phone') { const v = validatePhone(contact.value, { country: contact.country }); return v.ok ? v.display : clip(contact.value, 60); }
  return clip(contact.value, 300);
}

/**
 * The key two spellings of one phone number share: its E.164 digits when they can be worked out (a + number, or a North American one written with
 * or without +1), else just its digits. A national number of another country needs `country` (countryHint) to match its + form.
 */
export function phoneKey(v, country = '') {
  const t = String(v ?? '');
  const d = t.replace(/\D/g, '');
  const r = validatePhone(t.replace(/\s*(?:ext\.?|extension|x)\s*\d{1,6}\s*$/i, ''), { country });
  if (r.ok && r.e164) return `${r.e164.replace(/\D/g, '')}${/(?:ext\.?|extension|x)\s*(\d{1,6})\s*$/i.exec(t)?.[1] ? `x${/(?:ext\.?|extension|x)\s*(\d{1,6})\s*$/i.exec(t)[1]}` : ''}`;
  return d;
}
