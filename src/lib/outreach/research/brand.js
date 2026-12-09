// apps/video-outreach/src/lib/outreach/research/brand.js
//
// What a prospect's website says about its BRAND, ready to review: colours, fonts, slogan and headline, description, social links, testimonials and a suggested tone.
// Every value keeps the page it came from. What the user typed always wins and is marked as theirs. A tone is a suggestion from the wording and is always labelled inferred.
// A customer's testimonial is never usable until the user records that they have permission to use it.
import { brandColors } from './recommend.js';
import { safeUrl } from './profile.js';

const text = (v, max = 400) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const hashOf = (s) => { let h = 5381; for (const ch of String(s)) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0; return h.toString(36); };

/** A stable id for a testimonial, so a permission given to one quote is not given to another. */
export const testimonialId = (t) => hashOf(`${text(t?.value?.quote)}|${text(t?.value?.attribution)}|${t?.sourceUrl || ''}`);

/**
 * A CSS font stack for a font name seen on a site: the name only if it is plain letters/digits/spaces/hyphens, always followed by safe system fallbacks, so a font that is not
 * installed can never break the layout. Anything odd (quotes, semicolons, urls) is dropped.
 */
export function fontStack(name) {
  const n = text(name, 60);
  const generic = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  return /^[A-Za-z0-9][A-Za-z0-9 \-]{0,58}$/.test(n) ? `"${n}", ${generic}` : generic;
}

const TONES = [
  { id: 'friendly', label: 'Friendly and local', words: ['family', 'friendly', 'neighbour', 'neighbor', 'community', 'local', 'welcome', 'care', 'trusted', 'since'] },
  { id: 'professional', label: 'Professional and dependable', words: ['professional', 'certified', 'licensed', 'expert', 'reliable', 'quality', 'solutions', 'experience', 'guarantee', 'insured'] },
  { id: 'premium', label: 'Premium and refined', words: ['luxury', 'premium', 'bespoke', 'exclusive', 'elegant', 'crafted', 'boutique', 'fine', 'signature', 'curated'] },
  { id: 'playful', label: 'Playful and energetic', words: ['fun', 'love', 'amazing', 'awesome', 'delicious', 'fresh', 'enjoy', 'treat', 'fresh'] },
  { id: 'technical', label: 'Technical and precise', words: ['engineered', 'precision', 'technology', 'innovative', 'advanced', 'software', 'data', 'systems', 'performance'] },
];

/** A suggestion for the tone, from the wording the site uses. Returns null unless at least two words agree. Always `inferred: true`. */
export function suggestTone(textBlob) {
  const words = new Set(String(textBlob || '').toLowerCase().match(/[a-z]+/g) || []);
  let best = null;
  for (const t of TONES) {
    const hits = [...new Set(t.words)].filter((w) => words.has(w));
    if (hits.length >= 2 && (!best || hits.length > best.hits.length)) best = { ...t, hits };
  }
  return best ? { id: best.id, label: best.label, inferred: true, because: best.hits.slice(0, 4), note: 'A suggestion from the words on their site, not something they state.' } : null;
}

/**
 * @param {object|null} profile a PublicBusinessProfile
 * @param {object|undefined} rec the contact's research record (overrides, approved)
 */
export function brandDetails(profile, rec) {
  const o = rec?.overrides || {}; const a = rec?.approved || {};
  const p = profile || {};
  const colors = brandColors(p, { manual: o.color || '' });
  const fonts = [...new Map((p.brand?.fonts || []).filter((f) => text(f.value, 80)).map((f) => [text(f.value, 80).toLowerCase(), { name: text(f.value, 80), stack: fontStack(f.value), sourceUrl: f.sourceUrl }])).values()];
  const msg = (kind) => (p.brand?.messaging || []).find((m) => m.value?.kind === kind && text(m.value.text));
  const pick = (key, kind) => {
    const typed = text(o[key]); if (typed) return { text: typed, by: 'you' };
    const f = msg(kind); return f ? { text: text(f.value.text, 300), by: 'website', sourceUrl: f.sourceUrl } : null;
  };
  const slogan = pick('slogan', 'slogan'); const headline = pick('headline', 'headline'); const description = pick('description', 'messaging');
  const seen = new Set();
  const socials = (p.contacts || []).filter((c) => /^social:/.test(c.value?.kind || '') && safeUrl(c.value.value)).map((c) => ({ network: c.value.kind.slice(7), url: safeUrl(c.value.value), sourceUrl: c.sourceUrl }))
    .filter((s) => { if (seen.has(s.network)) return false; seen.add(s.network); return true; });
  const granted = a.testimonialPermission || {};
  const testimonials = (p.testimonials || []).filter((t) => text(t.value?.quote)).map((t) => {
    const id = testimonialId(t);
    return { id, quote: text(t.value.quote), attribution: text(t.value.attribution, 80), sourceUrl: t.sourceUrl, permission: !!granted[id], usable: !!granted[id] };
  });
  const blob = [slogan?.text, headline?.text, description?.text].filter(Boolean).join(' ');
  const typedTone = text(o.tone);
  const tone = typedTone ? { id: 'typed', label: typedTone, inferred: false, by: 'you' } : suggestTone(blob);
  return { colors, fonts, slogan, headline, description, socials, testimonials, tone };
}

/** The permission map after the user records (or withdraws) permission for one testimonial. */
export const withPermission = (approved, id, allowed) => {
  const next = { ...(approved?.testimonialPermission || {}) };
  if (allowed) next[id] = true; else delete next[id];
  return next;
};

// ---------------------------------------------------------------- reusable brand profiles (VO-B11)
const BRAND_KEYS = ['color', 'slogan', 'headline', 'description', 'tone'];
const hex6 = /^#[0-9a-f]{6}$/i;
const httpsOnly = (u) => { try { const x = new URL(String(u || '')); return x.protocol === 'https:' && !x.username && !x.password ? x.toString() : ''; } catch { return ''; } };

/** A named brand setup made ONLY from what you typed or approved for this prospect (never from an unreviewed scan result). */
export function brandProfileFrom(rec, name) {
  const o = rec?.overrides || {}; const n = String(name || '').replace(/[\p{Cc}<>]/gu, ' ').trim().slice(0, 60);
  if (!n) return null;
  const values = {};
  for (const k of BRAND_KEYS) { const v = String(o[k] || '').replace(/[\p{Cc}<>]/gu, ' ').trim().slice(0, k === 'description' ? 400 : 160); if (v && (k !== 'color' || hex6.test(v))) values[k] = k === 'color' ? v.toLowerCase() : v; }
  const logo = httpsOnly(o.logo || rec?.approved?.logo); if (logo) values.logo = logo;
  return Object.keys(values).length ? { name: n, values } : null;
}
export const saveBrandProfile = (list, profile) => (profile ? [profile, ...(Array.isArray(list) ? list : []).filter((p) => p && p.name.toLowerCase() !== profile.name.toLowerCase())].slice(0, 30) : (Array.isArray(list) ? list : []));
export const removeBrandProfile = (list, name) => (Array.isArray(list) ? list : []).filter((p) => p && p.name !== name);
/** The overrides to write on a prospect when a saved brand is applied (re-checked every time, as stored data is not trusted). */
export function brandOverridesFrom(profile) {
  const out = {}; const v = profile?.values || {};
  if (hex6.test(String(v.color || ''))) out.color = String(v.color).toLowerCase();
  for (const k of ['slogan', 'headline', 'description', 'tone']) { const t = String(v[k] || '').replace(/[\p{Cc}<>]/gu, ' ').trim().slice(0, k === 'description' ? 400 : 160); if (t) out[k] = t; }
  const logo = httpsOnly(v.logo); if (logo) out.logo = logo;
  return out;
}
