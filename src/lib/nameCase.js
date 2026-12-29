/**
 * Fix the case of a contact's name only when it is plainly wrong.
 *
 * A name keeps exactly the case it was stored in unless the whole value is lower case ("dana smith", common in imported lists)
 * or, for a person, entirely upper case ("DANA SMITH"). Anything with mixed case ("McDonald", "van der Berg", "iPhone Repair Co",
 * "ABC Dental") is the owner's own spelling and is never touched. A business written entirely in capitals is left alone too,
 * because it is often a brand or an acronym ("IBM", "ABC DENTAL"), and guessing there would damage more names than it fixes.
 * Text with no upper/lower case (Arabic, Hebrew, CJK) is never changed.
 */
const SMALL = new Set(['of', 'and', 'the', 'for', 'at', 'in', 'on', 'de', 'del', 'la', 'le', 'van', 'von', 'der', 'den', 'di', 'da', 'du', 'el', 'al', 'y', 'bin', 'ibn']);
const KEEP_UPPER = new Set(['llc', 'llp', 'lp', 'pllc', 'usa', 'uk', 'hvac', 'bbq']);
// In an ALL-CAPS person a one or two letter word is read as initials (AJ, TJ, J.R.) and kept, except real short names and suffixes.
const SHORT_NAMES = new Set(['ed', 'jo', 'bo', 'al', 'jr', 'sr']);

const hasCase = (s) => s.toLowerCase() !== s.toUpperCase();

// One hyphen-free part: capital first letter (after any leading punctuation, so "(dana)" reads "(Dana)" and "2nd" stays), rest lower;
// a one-letter prefix before an apostrophe also carries a capital (O'Brien, D'Angelo, L'Oreal), never Joe's.
const capPart = (part) => part.toLowerCase()
  .replace(/^([^\p{L}\p{N}]*)(\p{L})/u, (_, lead, a) => lead + a.toUpperCase())
  .replace(/^([^\p{L}\p{N}]*)(\p{L})(['’])(\p{L})/u, (_, lead, a, q, b) => lead + a + q + b.toUpperCase());
// After a single initial and a period the next letter is an initial too (j.r. -> J.R.); after a longer word it is not (acme.com stays acme.com).
const capDots = (s) => { const segs = s.split('.'); return segs.map((seg, i) => (i > 0 && Array.from(segs[i - 1].replace(/[^\p{L}]/gu, '')).length === 1 && /^\p{L}/u.test(seg) ? seg[0].toUpperCase() + seg.slice(1) : seg)).join('.'); };
// An ALL-CAPS part of one or two letters is initials (AJ, J.), unless it is a real short name, suffix or particle.
const isInitials = (p) => { const bare = p.toLowerCase().replace(/[^\p{L}]/gu, ''); return !!bare && Array.from(bare).length <= 2 && p === p.toUpperCase() && !SHORT_NAMES.has(bare) && !SMALL.has(bare); };
const capWord = (word, keepShort) => word.split('-').map((p) => (keepShort && isInitials(p) ? p : capDots(capPart(p)))).join('-');

function titleCase(s, { small, upper, keepShort }) {
  const tokens = s.split(/(\s+)/);
  const wordIdx = tokens.map((t, i) => (/\s/.test(t) || t === '' ? -1 : i)).filter((i) => i >= 0);
  const first = wordIdx[0]; const last = wordIdx[wordIdx.length - 1];
  return tokens.map((t, i) => {
    if (i < 0 || /^\s*$/.test(t)) return t;
    const bare = t.toLowerCase().replace(/[^\p{L}]/gu, '');
    if (upper && KEEP_UPPER.has(bare)) return t.toUpperCase();
    // A particle (de, la, van, der) is handled before the initials rule, so DE LA CRUZ reads the same as de la cruz.
    if (small && i !== first && i !== last && SMALL.has(bare)) return t.toLowerCase();
    return capWord(t, keepShort);
  }).join('');
}

/** @param {unknown} value @param {'person'|'business'} [kind] */
export function fixNameCase(value, kind = 'person') {
  if (typeof value !== 'string') return value;
  const s = value.trim();
  if (!s || !hasCase(s)) return value;
  // Markup, a link, an email or a path is not a name and is never re-cased.
  if (/[<>{}[\]@/\\]/.test(s)) return value;
  const lower = s === s.toLowerCase();
  const upper = s === s.toUpperCase();
  if (kind === 'business') return lower ? titleCase(s, { small: true, upper: true }) : value;
  if (lower) return titleCase(s, { small: true, upper: false });
  // An all-capitals person: a word of one or two letters is initials (AJ, TJ, J.R.), so it stays; every other word is title-cased.
  if (upper) return titleCase(s, { small: true, upper: false, keepShort: true });
  return value;
}

/** @param {unknown} v @returns {string} */
export const fixPersonName = (v) => String(fixNameCase(v, 'person') ?? '');
/** @param {unknown} v @returns {string} */
export const fixBusinessName = (v) => String(fixNameCase(v, 'business') ?? '');

/** The kind of a token key used across the studios (firstname, lastName, company, business_name ...), or '' when it is not a name. */
export function nameKindOf(key) {
  const k = String(key || '').toLowerCase().replace(/[\s._-]+/g, '');
  if (['firstname', 'lastname', 'fullname', 'name', 'first', 'fname', 'lname', 'surname', 'contactname', 'recipient', 'recipientname', 'prospect', 'prospectname'].includes(k)) return 'person';
  if (['company', 'companyname', 'business', 'businessname', 'organization', 'organisation', 'org', 'prospectbusiness'].includes(k)) return 'business';
  return '';
}

/** A value for a token key: the case fixed when the key is a name, else the value as it was. */
export const fixByKey = (key, value) => { const kind = nameKindOf(key); return kind ? fixNameCase(value, kind) : value; };
