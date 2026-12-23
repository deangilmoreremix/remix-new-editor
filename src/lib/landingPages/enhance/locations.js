/**
 * Branch / location records (VP-010). Pure functions, no network or storage.
 *
 * A location is what the website published about ONE branch: name, address (and its parts when published), phone, email,
 * opening hours as published text (plus a structured form only when the text is unambiguous), a map / directions link, the
 * branch's own page, coordinates when published, a time zone ONLY when published or typed by the owner, and where and when
 * it was read. Invalid or missing fields stay empty: nothing is guessed, completed or computed from other fields.
 *
 *   addressKey(address)                same business address written two ways -> the same key (duplicate detection)
 *   parseHours(text)                   "Mon-Fri 09:00-17:00; Sat closed" -> structured days, or null when ambiguous
 *   cleanLocation(raw, ctx)            one location record rebuilt from allow-listed, validated parts (null without a name/address)
 *   dedupeLocations(list)              one entry per address; the richer copy wins, every published field is kept
 *   duplicateGroups(list)              groups of locations that share an address (for the review's "possible duplicate" notice)
 *   openNow(loc, now)                  only when a time zone is published AND the hours are structured; otherwise { known:false }
 *   choosePrimary(list, prefer)        the location that matches the page's chosen branch / city comes first
 *   editLocation / addLocation / mergeLocations   owner edits (manual marks, so a refresh keeps them)
 */
import { validatePhone, validateEmail } from './factUtils.js';
import { clipText as clip, cleanHttpsUrl as httpsUrl, makeFact, hashId, PROFILE_LIMITS } from './businessProfile.js';

const rec = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const toList = (v) => (Array.isArray(v) ? v : []);

const SUFFIX = { street: 'st', avenue: 'ave', road: 'rd', boulevard: 'blvd', drive: 'dr', lane: 'ln', suite: 'ste', floor: 'fl', place: 'pl', court: 'ct', highway: 'hwy', parkway: 'pkwy', north: 'n', south: 's', east: 'e', west: 'w', apartment: 'apt', building: 'bldg' };

/** A comparison key for an address: case, punctuation, "Street"/"St.", "Suite"/"Ste" and spacing do not matter. '' when there is nothing to compare. */
export function addressKey(address) {
  const s = String(address ?? '').toLowerCase().replace(/&/g, ' and ').replace(/[#.,;:/\\()\-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return s.split(' ').map((w) => SUFFIX[w] || w).filter((w) => w && w !== 'usa' && w !== 'us').join(' ');
}

// ---------------------------------------------------------------------------------------------------------------
// opening hours

export const DAYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
const DAY_WORDS = { mon: 'mon', monday: 'mon', mo: 'mon', tue: 'tue', tues: 'tue', tuesday: 'tue', tu: 'tue', wed: 'wed', weds: 'wed', wednesday: 'wed', we: 'wed', thu: 'thu', thur: 'thu', thurs: 'thu', thursday: 'thu', th: 'thu', fri: 'fri', friday: 'fri', fr: 'fri', sat: 'sat', saturday: 'sat', sa: 'sat', sun: 'sun', sunday: 'sun', su: 'sun' };
const DAY_NAMES = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };

/** "9:30", "09:30", "17:00", "9am", "9:30 pm" -> "HH:MM" (24 h). A bare number such as "9" or "5" is ambiguous (am or pm?) and gives ''. */
function clock(raw) {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/i.exec(String(raw).trim());
  if (!m) return '';
  let h = Number(m[1]); const min = m[2] === undefined ? 0 : Number(m[2]); const ap = (m[3] || '').toLowerCase().replace(/\./g, '');
  if (min > 59) return '';
  if (ap) { if (h < 1 || h > 12) return ''; h = (h % 12) + (ap === 'pm' ? 12 : 0); }
  else if (m[2] === undefined) return '';   // "9-5": which half of the day is not stated
  else if (h > 24 || (h === 24 && min > 0)) return '';
  return `${String(h === 24 ? 24 : h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

const dayRange = (a, b) => {
  const i = DAYS.indexOf(a); const j = DAYS.indexOf(b);
  if (i < 0 || j < 0) return null;
  const out = []; for (let k = i; ; k = (k + 1) % 7) { out.push(DAYS[k]); if (k === j) break; if (out.length > 7) return null; }
  return out;
};

/**
 * Structured hours from published text, only when EVERY part is unambiguous.
 *   "Mon-Fri 09:00-17:00; Sat 10:00-14:00; Sun closed"   -> days with open/close, or closed
 *   "Mo-Fr 09:00-17:00", "Monday 9am-5pm", "Mon 09:00-12:00, 13:00-17:00" (a split day is NOT structured: two ranges for one day)
 * Anything else ("By appointment", "9-5", "daily", "24/7", "dawn to dusk") returns null and is shown exactly as published.
 * @returns {{days:{day:string, open:string, close:string, closed:boolean}[]}|null}
 */
export function parseHours(text) {
  const src = String(text ?? '').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
  if (!src || src.length > 240) return null;
  const parts = src.split(/\s*[;|\n]\s*/).map((s) => s.trim()).filter(Boolean);
  const days = new Map();
  for (const part of parts) {
    const m = /^([A-Za-z]{2,9})(?:\s*-\s*([A-Za-z]{2,9}))?\s*:?\s+(.+)$/.exec(part);
    if (!m) return null;
    const a = DAY_WORDS[m[1].toLowerCase()]; const b = m[2] ? DAY_WORDS[m[2].toLowerCase()] : a;
    if (!a || !b) return null;
    const span = dayRange(a, b); if (!span) return null;
    const rest = m[3].trim();
    let row;
    if (/^closed$/i.test(rest)) row = { open: '', close: '', closed: true };
    else {
      const t = /^(\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?)\s*(?:-|to)\s*(\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?)$/i.exec(rest);
      if (!t) return null;
      const open = clock(t[1]); const close = clock(t[2]);
      if (!open || !close) return null;
      row = { open, close, closed: false };
    }
    for (const d of span) { if (days.has(d)) return null; days.set(d, row); }   // a day listed twice is not clear
  }
  if (!days.size) return null;
  return { days: DAYS.filter((d) => days.has(d)).map((d) => ({ day: d, ...days.get(d) })) };
}

/** Plain words for structured hours ("Mon-Fri 09:00-17:00; Sat closed"); consecutive days with the same hours are joined. */
export function describeHours(h) {
  const days = toList(rec(h).days); if (!days.length) return '';
  const label = (r) => (r.closed ? 'closed' : `${r.open}-${r.close}`);
  const out = []; let i = 0;
  while (i < days.length) {
    let j = i;
    while (j + 1 < days.length && label(days[j + 1]) === label(days[i]) && DAYS.indexOf(days[j + 1].day) === DAYS.indexOf(days[j].day) + 1) j += 1;
    out.push(`${DAY_NAMES[days[i].day]}${j > i ? `-${DAY_NAMES[days[j].day]}` : ''} ${label(days[i])}`);
    i = j + 1;
  }
  return out.join('; ');
}

/** A structured-hours value from storage, rebuilt strictly (never trusted). */
export function cleanHoursStructured(raw) {
  const days = toList(rec(raw).days).slice(0, 7).map((d) => {
    const r = rec(d); const day = DAYS.includes(r.day) ? r.day : '';
    if (!day) return null;
    if (r.closed === true) return { day, open: '', close: '', closed: true };
    const ok = (t) => (/^(?:[01]\d|2[0-4]):[0-5]\d$/.test(String(t)) ? String(t) : '');
    return ok(r.open) && ok(r.close) ? { day, open: r.open, close: r.close, closed: false } : null;
  }).filter(Boolean);
  const seen = new Set();
  const unique = days.filter((d) => !seen.has(d.day) && seen.add(d.day));
  return unique.length ? { days: unique } : null;
}

/** An IANA time zone name, only when the runtime knows it. '' otherwise. */
export function cleanTimezone(v) {
  const s = clip(v, 60);
  if (!/^[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+){1,2}$/.test(s) && s !== 'UTC') return '';
  try { new Intl.DateTimeFormat('en-US', { timeZone: s }); return s; } catch { return ''; }
}

/**
 * Is this branch open right now? ONLY answered when the time zone was published (or typed by the owner) and the hours are
 * structured. Never computed from the visitor's clock, the address or a guessed zone.
 * @returns {{known:false}|{known:true, open:boolean}}
 */
export function openNow(loc, now = new Date()) {
  const tz = cleanTimezone(loc?.timezone); const h = cleanHoursStructured(loc?.hoursStructured);
  if (!tz || !h) return { known: false };
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
    const get = (t) => parts.find((p) => p.type === t)?.value || '';
    const day = DAY_WORDS[get('weekday').toLowerCase()]; const mins = Number(get('hour')) * 60 + Number(get('minute'));
    const row = h.days.find((d) => d.day === day);
    if (!row) return { known: true, open: false };
    if (row.closed) return { known: true, open: false };
    const [oh, om] = row.open.split(':').map(Number); const [ch, cm] = row.close.split(':').map(Number);
    return { known: true, open: mins >= oh * 60 + om && mins < ch * 60 + cm };
  } catch { return { known: false }; }
}

// ---------------------------------------------------------------------------------------------------------------
// records

const geoOf = (raw) => {
  const r = rec(raw);
  const lat = Number(r.lat ?? r.latitude); const lng = Number(r.lng ?? r.lon ?? r.longitude);
  return r.lat === undefined && r.latitude === undefined ? null : (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0) ? { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 } : null);
};
const phoneOf = (v, country = '') => { const s = clip(v, 60).replace(/[^\d+()\-.\s]/g, '').trim(); if (!s) return ''; const r = validatePhone(s, { country }); return r.ok ? r.value : ''; };
const emailOf = (v) => { const s = clip(v, 254); if (!s) return ''; const r = validateEmail(s.replace(/^mailto:/i, '')); return r.ok ? r.value : ''; };
const countryOf = (v) => { const s = clip(v, 2).toUpperCase(); return /^[A-Z]{2}$/.test(s) ? s : ''; };

/** The pieces of one location that can be edited or published. */
export const LOCATION_TEXT_LIMITS = Object.freeze({ name: 120, address: 200, city: 80, region: 80, postalCode: 20, hours: 240 });

/**
 * One location rebuilt from allow-listed, validated parts. `raw` may be the worker's snake_case location, the camelCase one, or a saved one.
 * Returns null when it has neither a name nor an address. An invalid phone / email / link is dropped (left empty), never repaired.
 */
export function cleanLocation(raw, ctx = {}) {
  const r = rec(raw);
  const address = clip(r.address, 200);
  const name = clip(r.name || r.label, 120) || clip(address, 120);
  if (!name) return null;
  const hours = clip(r.hours ?? r.openingHours ?? r.opening_hours_text, 240);
  const structured = cleanHoursStructured(r.hoursStructured ?? r.hours_structured) || parseHours(hours);
  const country = countryOf(r.country);
  const mapUrl = httpsUrl(r.mapUrl ?? r.map_url ?? r.hasMap);
  const pageUrl = httpsUrl(r.pageUrl ?? r.page_url ?? r.url);
  const sourceUrl = httpsUrl(r.sourceUrl ?? r.source_url) || ctx.sourceUrl || '';
  return {
    id: clip(r.id, 80).replace(/[^A-Za-z0-9_.:-]/g, '') || `loc-${hashId(`${name.toLowerCase()}|${address.toLowerCase()}`)}`,
    name, address,
    city: clip(r.city ?? r.locality, 80), region: clip(r.region ?? r.state, 80), postalCode: clip(r.postalCode ?? r.postal_code, 20), country,
    phone: phoneOf(r.phone, country), email: emailOf(r.email),
    hours, hoursStructured: structured,
    mapUrl, pageUrl,
    geo: geoOf(r.geo ?? (r.lat !== undefined || r.latitude !== undefined ? r : null)),
    timezone: cleanTimezone(r.timezone),   // only when the source published it (or the owner typed it)
    sourceUrl: pageUrl || sourceUrl,
  };
}

/** Fill gaps in `a` from `b` (the richer copy wins, no published field is lost). */
function fuse(a, b) {
  const out = { ...a };
  for (const k of ['address', 'city', 'region', 'postalCode', 'country', 'phone', 'email', 'hours', 'mapUrl', 'pageUrl', 'timezone', 'sourceUrl']) if (!out[k] && b[k]) out[k] = b[k];
  if (!out.hoursStructured && b.hoursStructured) out.hoursStructured = b.hoursStructured;
  if (!out.geo && b.geo) out.geo = b.geo;
  if ((!out.name || out.name === out.address) && b.name) out.name = b.name;
  return out;
}

/** One entry per address (same normalised address = the same branch). Entries without an address are kept unless they repeat a name. */
export function dedupeLocations(list) {
  const out = [];
  const byAddress = new Map(); const byName = new Map();
  toList(list).filter(Boolean).forEach((l) => {
    const ak = addressKey(l.address); const nk = String(l.name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const at = (ak && byAddress.has(ak)) ? byAddress.get(ak) : (!ak && nk && byName.has(nk) ? byName.get(nk) : -1);
    if (at >= 0) { out[at] = fuse(out[at], l); return; }
    out.push(l);
    if (ak) byAddress.set(ak, out.length - 1);
    if (nk) byName.set(nk, out.length - 1);
  });
  return out;
}

/** Groups (arrays of ids) of locations that share a normalised address: the review offers to merge them. */
export function duplicateGroups(list) {
  const m = new Map();
  toList(list).forEach((l) => { const k = addressKey(l?.address); if (k) m.set(k, [...(m.get(k) || []), l.id]); });
  return [...m.values()].filter((g) => g.length > 1);
}

const wordsOf = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Put the location that matches the page's chosen branch / city first. Order of preference: the chosen branch id, the chosen branch name,
 * the chosen city (the location's city field, else the city named in its address). No match leaves the order as it was and names no primary.
 * @param {object[]} list
 * @param {{locationId?:string, branch?:string, city?:string}} [prefer]
 * @returns {{primary:object|null, ordered:object[]}}
 */
export function choosePrimary(list, prefer = {}) {
  const all = toList(list);
  const id = clip(prefer.locationId, 80); const branch = wordsOf(prefer.branch); const city = wordsOf(prefer.city);
  let hit = null;
  if (id) hit = all.find((l) => l.id === id) || null;
  if (!hit && branch) hit = all.find((l) => wordsOf(l.name) === branch) || null;
  if (!hit && city) hit = all.find((l) => wordsOf(l.city) === city) || all.find((l) => ` ${wordsOf(l.address)} `.includes(` ${city} `)) || null;
  return hit ? { primary: hit, ordered: [hit, ...all.filter((l) => l !== hit)] } : { primary: null, ordered: all };
}

// ---------------------------------------------------------------------------------------------------------------
// owner edits

const marked = (profile, id) => ({ ...rec(profile.manual), [`locations.${id}`]: true });

/**
 * Edit one location. Each given field is validated: a phone, email, link or time zone that is not valid is refused with a message and nothing is
 * stored; an empty value clears the field. Opening hours are re-parsed (structured when unambiguous, else kept as typed). The location becomes manual.
 * @returns {{profile:object, error?:string}}
 */
export function editLocation(profile, id, patch) {
  const was = toList(profile?.locations).find((l) => l.id === id);
  if (!was || !patch || typeof patch !== 'object') return { profile };
  const p = rec(patch); const next = { ...was }; let error = '';
  const text = (k, n) => { if (k in p) next[k] = clip(p[k], n); };
  if ('name' in p && clip(p.name, 120)) next.name = clip(p.name, 120);
  text('address', 200); text('city', 80); text('region', 80); text('postalCode', 20);
  if ('country' in p) { const c = countryOf(p.country); if (clip(p.country, 2) && !c) error = 'Use a two-letter country code, for example US'; else next.country = c; }
  if ('phone' in p) { const raw = clip(p.phone, 60); if (!raw) next.phone = ''; else { const r = validatePhone(raw, { country: next.country }); if (r.ok) next.phone = r.value; else error = r.error || 'That phone number does not look valid'; } }
  if ('email' in p) { const raw = clip(p.email, 254); if (!raw) next.email = ''; else { const r = validateEmail(raw); if (r.ok) next.email = r.value; else error = r.error || 'That email address does not look valid'; } }
  if ('hours' in p) { next.hours = clip(p.hours, 240); next.hoursStructured = parseHours(next.hours); }
  ['mapUrl', 'pageUrl'].forEach((k) => { if (k in p) { const raw = clip(p[k], 2048); const u = httpsUrl(raw); if (raw && !u) error = 'Use a web address that starts with https://'; else next[k] = u; } });
  if ('timezone' in p) { const raw = clip(p.timezone, 60); const z = cleanTimezone(raw); if (raw && !z) error = 'Use a time zone name such as America/Chicago'; else next.timezone = z; }
  if (error) return { profile, error };
  const clash = toList(profile.locations).find((l) => l.id !== id && addressKey(l.address) && addressKey(l.address) === addressKey(next.address));
  const out = { ...profile, locations: toList(profile.locations).map((l) => (l.id === id ? next : l)), manual: marked(profile, id) };
  return clash ? { profile: out, notice: `This address is the same as "${clash.name}". You can merge them.` } : { profile: out };
}

/**
 * Add a branch the owner typed. A name or an address is needed; the address must differ from every branch already listed. It starts approved
 * (the owner wrote it) and manual (a refresh never removes it).
 * @returns {{profile:object, error?:string, id?:string}}
 */
export function addLocation(profile, fields, { now = new Date().toISOString() } = {}) {
  if (!profile || typeof profile !== 'object') return { profile };
  const f = rec(fields);
  const country = countryOf(f.country);
  const loc = cleanLocation({ ...f, country, sourceUrl: '' });
  if (!loc) return { profile, error: 'Enter a name or an address for the branch' };
  if (clip(f.phone, 60) && !loc.phone) return { profile, error: 'That phone number does not look valid' };
  if (clip(f.email, 254) && !loc.email) return { profile, error: 'That email address does not look valid' };
  const id = `loc-${hashId(`manual:${loc.name.toLowerCase()}|${loc.address.toLowerCase()}`)}`;
  const list = toList(profile.locations);
  if (list.some((l) => l.id === id) || (addressKey(loc.address) && list.some((l) => addressKey(l.address) === addressKey(loc.address)))) return { profile, error: 'A branch with that address is already listed' };
  if (list.length >= PROFILE_LIMITS.locations) return { profile, error: `You can keep up to ${PROFILE_LIMITS.locations} branches. Remove one first.` };
  const gone = { ...rec(profile.dismissed) }; delete gone[`locations.${id}`];
  const item = { ...loc, id, approved: true, provenance: makeFact(loc.name, { method: 'manual', observedAt: now, kind: 'observed' }) };
  return { profile: { ...profile, locations: [...list, item], dismissed: gone, manual: marked(profile, id) }, id };
}

/** Merge a duplicate branch (`dropId`) into the one to keep: gaps are filled from it; it is remembered as removed so a refresh does not bring it back. */
export function mergeLocations(profile, keepId, dropId) {
  const list = toList(profile?.locations);
  const keep = list.find((l) => l.id === keepId); const drop = list.find((l) => l.id === dropId);
  if (!keep || !drop || keepId === dropId) return profile;
  const manual = { ...rec(profile.manual) }; delete manual[`locations.${dropId}`]; manual[`locations.${keepId}`] = true;
  return {
    ...profile,
    locations: list.filter((l) => l.id !== dropId).map((l) => (l.id === keepId ? { ...fuse(l, drop), approved: l.approved || drop.approved } : l)),
    dismissed: drop.provenance?.method === 'manual' ? rec(profile.dismissed) : { ...rec(profile.dismissed), [`locations.${dropId}`]: true },
    manual,
  };
}

/** The label a person reads for a branch's published hours: the text as published (never a made-up summary). */
export const hoursLabel = (loc) => clip(loc?.hours, 240);

/** A directions / map address the owner or the site published; nothing is built from the street address. */
export const directionsLink = (loc) => httpsUrl(loc?.mapUrl) || '';
