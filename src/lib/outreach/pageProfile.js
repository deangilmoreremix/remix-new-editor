// apps/video-outreach/src/lib/outreach/pageProfile.js
//
// What the prospect's video page can show beyond the video: their brand colour and logo, picture galleries (product, service, location), a
// background picture, and three short texts (introduction, proposal, offer). The campaign carries one small setting (`landing.page`); each prospect's
// link carries their own values (colour, logo and picture addresses). Everything is checked here, both when the link is made and again when the page
// is drawn: colours must be plain hex, pictures must be https addresses, and texts are drawn as text, never as markup.
// The offer text is the SENDER's own wording. A prospect's advertised offer is never put on a page as if it were yours.

export const GALLERY_KINDS = Object.freeze([
  { key: 'product', token: 'productImageUrl', label: 'Products' },
  { key: 'service', token: 'serviceImageUrl', label: 'Services' },
  { key: 'location', token: 'locationImageUrl', label: 'Where to find them' },
]);

export const defaultPage = () => ({ on: false, brand: true, background: false, gallery: { product: false, service: false, location: false }, intro: '', proposal: '', offer: '' });

// eslint-disable-next-line no-control-regex
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/<[^>]*>/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max);

export function normalizePage(p) {
  const d = defaultPage(); const o = p && typeof p === 'object' ? p : {};
  return {
    on: !!o.on, brand: o.brand === undefined ? d.brand : !!o.brand, background: !!o.background,
    gallery: { product: !!o.gallery?.product, service: !!o.gallery?.service, location: !!o.gallery?.location },
    intro: text(o.intro, 600), proposal: text(o.proposal, 1200), offer: text(o.offer, 600),
  };
}

export const httpsImage = (v) => { try { const s = String(v ?? '').trim(); if (s.length > 2000) return ''; const u = new URL(s); return u.protocol === 'https:' && !u.username && !u.password ? u.toString() : ''; } catch { return ''; } };
export const hexColor = (v) => (/^#[0-9a-f]{6}$/i.test(String(v ?? '').trim()) ? String(v).trim().toLowerCase() : '');
/** Black or white text, whichever reads better on this colour. */
export const textOn = (hex) => { const h = hexColor(hex); if (!h) return '#111111'; const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return (0.2126 * r + 0.7152 * g + 0.0722 * b) > 150 ? '#111111' : '#ffffff'; };

/** The values each prospect's link has to carry for these page settings. */
export function pageTokens(p) {
  const n = normalizePage(p); if (!n.on) return [];
  return [...(n.brand ? ['brandColor', 'logoUrl'] : []), ...(n.background ? ['pageBackgroundUrl'] : []), ...GALLERY_KINDS.filter((g) => n.gallery[g.key]).map((g) => g.token)];
}

/** The small setting stored with the published video (nothing when the page features are off). */
export const pageForProject = (p) => { const n = normalizePage(p); return n.on ? n : null; };

/**
 * What to draw for one visitor. `values` are the visitor's link values, `fill(text)` fills {{tokens}} in the sender's texts.
 * A missing or unsafe value just leaves that part out. Never throws.
 */
export function buildPageSections(page, values, fill = (t) => t) {
  const n = normalizePage(page); const v = values && typeof values === 'object' ? values : {};
  if (!n.on) return null;
  const f = (t) => { try { return text(fill(t), 1200); } catch { return ''; } };
  const accent = n.brand ? hexColor(v.brandColor) : '';
  return {
    accent, onAccent: accent ? textOn(accent) : '',
    logo: n.brand ? httpsImage(v.logoUrl) : '',
    background: n.background ? httpsImage(v.pageBackgroundUrl) : '',
    gallery: GALLERY_KINDS.filter((g) => n.gallery[g.key]).map((g) => ({ key: g.key, label: g.label, src: httpsImage(v[g.token]) })).filter((g) => g.src),
    intro: n.intro ? f(n.intro) : '', proposal: n.proposal ? f(n.proposal) : '', offer: n.offer ? f(n.offer) : '',
  };
}

/** Counts for the studio: how many prospects will get each part, so a missing picture is visible before anything is sent. */
export function pageCoverage(page, valuesByContact) {
  const n = normalizePage(page); const list = Object.values(valuesByContact || {});
  const count = (fn) => list.filter(fn).length;
  return {
    total: list.length,
    brand: n.brand ? count((v) => hexColor(v.brandColor) || httpsImage(v.logoUrl)) : 0,
    background: n.background ? count((v) => httpsImage(v.pageBackgroundUrl)) : 0,
    ...Object.fromEntries(GALLERY_KINDS.filter((g) => n.gallery[g.key]).map((g) => [g.key, count((v) => httpsImage(v[g.token]))])),
  };
}

// ---------------------------------------------------------------- reusable page profiles
/** A saved setup (the video's scenes and the page's settings) under a name, newest first, one per name, at most 30. */
export function saveProfile(list, name, { scenes, page }, normalizeScenes) {
  const n = text(name, 60); if (!n) return Array.isArray(list) ? list : [];
  const rest = (Array.isArray(list) ? list : []).filter((p) => p && p.name.toLowerCase() !== n.toLowerCase());
  return [{ name: n, scenes: normalizeScenes(scenes), page: normalizePage(page) }, ...rest].slice(0, 30);
}
export const removeProfile = (list, name) => (Array.isArray(list) ? list : []).filter((p) => p && p.name !== name);
/** What loading a saved profile gives back: always re-checked, never trusted as stored. */
export function loadProfile(list, name, normalizeScenes) {
  const p = (Array.isArray(list) ? list : []).find((x) => x && x.name === name); if (!p) return null;
  return { scenes: normalizeScenes(p.scenes), page: normalizePage(p.page) };
}
