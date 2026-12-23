/**
 * Customer testimonials (VP-011). Pure functions, no network or storage.
 *
 * A testimonial is a customer's own words, copied VERBATIM from where the website published them, with who said it (name, role,
 * company, all as published), a rating only when the source published one, the page it came from and the date. It is UNAPPROVED until the
 * owner approves it AND confirms permission to reuse it. Quotes from third-party review platforms (Google, Yelp, Trustpilot ...) also need
 * the platform's terms and the reviewer's permission, confirmed separately. Nothing here rewrites, summarises or invents text:
 * a quote can only be SHORTENED by the owner (it is marked "edited" and the original is kept); a rating is shown as published or not at all.
 *
 *   cleanTestimonial(raw, ctx)          one record from allow-listed parts (null without a quote)
 *   platformOf(item)                    'google' | 'yelp' | 'trustpilot' ... | '' from the source address / source name
 *   testimonialFlags(t)                 what the owner must look at: anonymous, third_party, edited, rating_unverified
 *   isUsable(t)                         approved AND permission AND (platform permission when third party)
 *   editTestimonial / addTestimonial / setPlatformPermission    owner actions
 *   aggregateShowable(r)                a published aggregate rating may be shown only with its count and its source
 */
import { clipText as clip, cleanHttpsUrl as httpsUrl, cleanIsoDate, makeFact, hashId, PROFILE_LIMITS } from './businessProfile.js';

const rec = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const toList = (v) => (Array.isArray(v) ? v : []);

export const MAX_QUOTE = 400;
const PLATFORMS = [
  ['google', /(^|\.)google\.[a-z.]+$|(^|\.)g\.page$|(^|\.)goo\.gl$|google\s*(maps|reviews|business)?/i, 'Google'],
  ['yelp', /(^|\.)yelp\.[a-z.]+$|yelp/i, 'Yelp'],
  ['trustpilot', /(^|\.)trustpilot\.com$|trustpilot/i, 'Trustpilot'],
  ['facebook', /(^|\.)facebook\.com$|(^|\.)fb\.com$|facebook/i, 'Facebook'],
  ['tripadvisor', /(^|\.)tripadvisor\.[a-z.]+$|tripadvisor/i, 'Tripadvisor'],
  ['bbb', /(^|\.)bbb\.org$/i, 'BBB'],
  ['g2', /(^|\.)g2\.com$/i, 'G2'],
  ['capterra', /(^|\.)capterra\.com$/i, 'Capterra'],
  ['amazon', /(^|\.)amazon\.[a-z.]+$/i, 'Amazon'],
  ['yotpo', /(^|\.)yotpo\.com$/i, 'Yotpo'],
  ['reviewsio', /(^|\.)reviews\.io$/i, 'Reviews.io'],
];
export const PLATFORM_LABEL = Object.freeze(Object.fromEntries(PLATFORMS.map(([k, , label]) => [k, label])));
const hostOf = (u) => { try { return new URL(String(u)).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };

/** Which third-party review platform this quote comes from: its source page's host, the platform named by the reader, or ''. */
export function platformOf(t) {
  const r = rec(t);
  const explicit = clip(r.platform, 30).toLowerCase();
  if (PLATFORM_LABEL[explicit]) return explicit;
  const hosts = [hostOf(r.sourceUrl), hostOf(rec(r.provenance).sourceUrl), hostOf(r.reviewUrl)].filter(Boolean);
  for (const [key, rx] of PLATFORMS) if (hosts.some((h) => rx.test(h))) return key;
  const named = clip(r.sourceName ?? r.source_name, 60);
  if (named) for (const [key, rx] of PLATFORMS) if (rx.test(named)) return key;
  return '';
}

const ANON = /^(?:anonymous|anon\.?|guest|customer|a customer|client|a client|verified (?:buyer|customer|purchase)|google user|a google user|yelp user|user|someone|unknown|n\/a|none|-)$/i;
export const isAnonymousName = (name) => { const s = clip(name, 120); return !s || ANON.test(s); };

const num = (v, max = 1000) => { const n = typeof v === 'number' ? v : Number(String(v ?? '').trim()); return Number.isFinite(n) && n >= 0 && n <= max && String(v ?? '').trim() !== '' ? n : null; };
const ratingOf = (r) => {
  const value = num(r.rating ?? r.ratingValue ?? r.rating_value);
  if (value === null) return null;
  const best = num(r.bestRating ?? r.best_rating ?? r.best) || 5;
  return value > best || best > 100 ? null : { value, best };
};

/** The rating as published, in words ("4 out of 5"). No stars are made up. */
export const ratingText = (rt) => (rt && typeof rt.value === 'number' ? `${rt.value} out of ${rt.best || 5}` : '');

const normQuote = (s) => String(s ?? '').toLowerCase().replace(/[‘’“”]/g, '"').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * One testimonial from a worker row, a camelCase row or a saved one. The quote is clipped (never reworded). No quote = null.
 * Everything starts unapproved with permission unconfirmed.
 */
export function cleanTestimonial(raw, ctx = {}) {
  const tr = typeof raw === 'string' ? { quote: raw } : rec(raw);
  const quote = clip(tr.quote ?? tr.text, MAX_QUOTE);
  if (!quote) return null;
  const by = clip(tr.by ?? tr.author ?? tr.attribution, 120);
  const sourceUrl = httpsUrl(tr.sourceUrl ?? tr.source_url ?? tr.url) || ctx.sourceUrl || '';
  const out = {
    id: clip(tr.id, 80).replace(/[^A-Za-z0-9_.:-]/g, '') || `quote-${hashId(quote)}`,
    quote, by,
    authorRole: clip(tr.authorRole ?? tr.author_role ?? tr.role, 100), authorCompany: clip(tr.authorCompany ?? tr.author_company ?? tr.company, 100),
    authorImage: httpsUrl(tr.authorImage ?? tr.author_image), useAuthorImage: tr.useAuthorImage === true,
    rating: ratingOf(tr), date: cleanIsoDate(tr.date ?? tr.datePublished ?? tr.date_published) || '',
    about: clip(tr.about, 120), kind: ['review', 'success_story'].includes(tr.kind) ? tr.kind : '',
    permission: tr.permission === 'granted' ? 'granted' : 'unconfirmed',
    platformPermission: tr.platformPermission === 'granted' ? 'granted' : 'unconfirmed',
    sourceName: clip(tr.sourceName ?? tr.source_name, 60),
  };
  const platform = platformOf({ ...tr, sourceUrl });
  const publishedBy = tr.publishedBy === 'third_party' || tr.published_by === 'third_party' ? 'third_party' : (platform ? 'third_party' : 'site');
  out.platform = platform;
  out.publishedBy = publishedBy;
  if (tr.edited === true) { out.edited = true; out.originalQuote = clip(tr.originalQuote, MAX_QUOTE) || quote; }
  out.sourceUrl = sourceUrl;
  return out;
}

/** What the owner must look at before using this quote. Computed, never stored. */
export function testimonialFlags(t) {
  const flags = [];
  if (isAnonymousName(t?.by)) flags.push('anonymous');
  if (t?.publishedBy === 'third_party' || platformOf(t)) flags.push('third_party');
  if (t?.edited) flags.push('edited');
  if (t?.rating && !(t.sourceUrl || t.provenance?.sourceUrl)) flags.push('rating_unverified');
  return flags;
}

export const FLAG_TEXT = Object.freeze({
  anonymous: 'No author is named. It will be shown without a name. Add one only if the customer agreed.',
  third_party: "From a review platform. Needs the platform's and the reviewer's permission before you can use it.",
  edited: 'Shortened by you. The original wording is kept.',
  rating_unverified: 'A rating was found but not the page it came from. It is not shown.',
});

/** Needs the platform's and the reviewer's permission as well as the owner's. */
export const needsPlatformPermission = (t) => testimonialFlags(t).includes('third_party');

/** May this quote reach a page? Approved, owner permission, and (third party) platform + reviewer permission. */
export const isUsable = (t) => !!t && t.approved === true && t.permission === 'granted' && !t.rejected && (!needsPlatformPermission(t) || t.platformPermission === 'granted');

/** One entry per quote (case, punctuation and quote marks do not matter). The copy with more published detail wins. */
export function dedupeTestimonials(list) {
  const seen = new Map(); const out = [];
  toList(list).filter(Boolean).forEach((t) => {
    const k = normQuote(t.quote);
    if (!k) return;
    if (seen.has(k)) {
      const i = seen.get(k); const a = out[i];
      out[i] = { ...a, by: a.by || t.by, authorRole: a.authorRole || t.authorRole, authorCompany: a.authorCompany || t.authorCompany, rating: a.rating || t.rating, date: a.date || t.date, authorImage: a.authorImage || t.authorImage, platform: a.platform || t.platform, publishedBy: a.publishedBy === 'third_party' || t.publishedBy === 'third_party' ? 'third_party' : 'site' };
      return;
    }
    seen.set(k, out.length); out.push(t);
  });
  return out;
}

/**
 * An aggregate rating the website published (AggregateRating) may be shown only with its number of reviews AND where it came from. It is
 * shown exactly as published, never rounded up, combined with another rating, or computed from the quotes in the list.
 */
export function aggregateShowable(r) {
  const x = rec(r);
  const value = num(x.value, 1000); const best = num(x.best, 1000) || 5; const count = num(x.reviewCount ?? x.ratingCount, 1e8);
  const where = clip(x.sourceName, 60) || httpsUrl(rec(x.provenance).sourceUrl);
  return value !== null && value <= best && count !== null && count >= 1 && !!where;
}

/** Why an aggregate rating cannot be shown (for the review), or ''. */
export function aggregateProblem(r) {
  const x = rec(r);
  if (aggregateShowable(x)) return '';
  const count = num(x.reviewCount ?? x.ratingCount, 1e8);
  if (count === null || count < 1) return 'The website did not publish how many reviews this rating is based on, so it is not shown.';
  return 'The website did not say where this rating comes from, so it is not shown.';
}

// ---------------------------------------------------------------------------------------------------------------
// owner actions

const marked = (profile, id) => ({ ...rec(profile.manual), [`testimonials.${id}`]: true });

/**
 * The owner's edit of one testimonial.
 *  - `quote`: may only be SHORTENED: the new text must be a part of the original wording (case and spacing aside). Anything else is refused.
 *    The item is marked edited and the original wording is kept.
 *  - `by`, `authorRole`, `authorCompany`: the attribution, as the owner knows it. `useAuthorImage`: use the published author photo (the owner has permission).
 * Approval and permission are kept; a quote that is shortened stays approved only if it was.
 * @returns {{profile:object, error?:string}}
 */
export function editTestimonial(profile, id, patch) {
  const was = toList(profile?.testimonials).find((t) => t.id === id);
  if (!was || !patch || typeof patch !== 'object') return { profile };
  const p = rec(patch); const next = { ...was };
  if ('quote' in p) {
    const proposed = clip(p.quote, MAX_QUOTE);
    const original = was.originalQuote || was.quote;
    if (!proposed) return { profile, error: 'A quote cannot be empty. Remove it instead.' };
    if (proposed !== was.quote) {
      if (!normQuote(original).includes(normQuote(proposed))) return { profile, error: 'You can only shorten a quote, not change its words. Remove it or add your own instead.' };
      next.quote = proposed;
      if (proposed === original) { delete next.edited; delete next.originalQuote; } else { next.edited = true; next.originalQuote = original; }
    }
  }
  if ('by' in p) next.by = clip(p.by, 120);
  if ('authorRole' in p) next.authorRole = clip(p.authorRole, 100);
  if ('authorCompany' in p) next.authorCompany = clip(p.authorCompany, 100);
  if ('useAuthorImage' in p) next.useAuthorImage = p.useAuthorImage === true && !!next.authorImage;
  return { profile: { ...profile, testimonials: toList(profile.testimonials).map((t) => (t.id === id ? next : t)), manual: marked(profile, id) } };
}

/**
 * Add a quote the owner has been given. The words are stored as typed (clipped), never reworded. It starts UNAPPROVED with permission
 * unconfirmed like every other quote: the owner still approves it and confirms permission.
 * @returns {{profile:object, error?:string, id?:string}}
 */
export function addTestimonial(profile, fields, { now = new Date().toISOString() } = {}) {
  if (!profile || typeof profile !== 'object') return { profile };
  const f = rec(fields);
  const t = cleanTestimonial({ quote: f.quote, by: f.by, authorRole: f.authorRole, authorCompany: f.authorCompany, date: f.date, sourceUrl: '' });
  if (!t) return { profile, error: 'Enter the quote' };
  const list = toList(profile.testimonials);
  const k = normQuote(t.quote);
  if (list.some((x) => normQuote(x.quote) === k)) return { profile, error: 'That quote is already in the list' };
  if (list.length >= PROFILE_LIMITS.testimonials) return { profile, error: `You can keep up to ${PROFILE_LIMITS.testimonials} quotes. Remove one first.` };
  const gone = { ...rec(profile.dismissed) }; delete gone[`testimonials.${t.id}`];
  const item = { ...t, approved: false, provenance: makeFact(t.quote, { method: 'manual', observedAt: now, kind: 'observed' }), platform: '', publishedBy: 'site' };
  return { profile: { ...profile, testimonials: [...list, item], dismissed: gone, manual: marked(profile, t.id) }, id: t.id };
}

/** "I have the platform's terms and the reviewer's permission": needed for a third-party review. Taking it back also un-approves the quote. */
export function setPlatformPermission(profile, id, granted) {
  return { ...profile, testimonials: toList(profile.testimonials).map((t) => (t.id !== id ? t : { ...t, platformPermission: granted === true ? 'granted' : 'unconfirmed', ...(granted === true ? {} : { approved: false }) })) };
}
