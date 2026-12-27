/**
 * Reusable brand kits (VP-031): the colours, fonts, logo, tagline and tone of a page, saved under a name for the
 * signed-in owner and applied to any other page. Kept in this browser, private to the owner (same rule as saved
 * sections and templates); nothing is sent anywhere. A kit holds no profile text, rights decisions or website facts.
 */
import { applyBrandKitToRoot } from './brand.js';
import { cleanKitImages } from './profileImages.js';

export const KIT_LIMITS = Object.freeze({ kits: 20, name: 60, totalBytes: 60000 });
const HEX6 = /^#[0-9a-f]{6}$/i;
const SECRET_IN_URL = /[?&#](token|key|secret|sig|signature|auth|password|apikey|api_key|access_token)=/i;
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const keyFor = (ownerId) => `vp-brand-kits:${String(ownerId || 'anonymous').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 80) || 'anonymous'}`;
const rnd = () => Math.random().toString(36).slice(2, 10);

/** Only what a kit may hold: hex colours, font keys, an https logo without a secret in its address, short text. */
/** @param {any} raw @returns {any} */
export function sanitizeKit(raw) {
  const k = raw && typeof raw === 'object' ? raw : {};
  const logo = typeof k.logoUrl === 'string' && /^https:\/\//i.test(k.logoUrl) && k.logoUrl.length <= 2048 && !SECRET_IN_URL.test(k.logoUrl) ? k.logoUrl : '';
  const tone = typeof k.tone === 'string' ? clip(k.tone, 40) : typeof k.tone?.tone === 'string' ? clip(k.tone.tone, 40) : '';
  return {
    version: 1,
    colors: (Array.isArray(k.colors) ? k.colors : []).filter((c) => typeof c === 'string' && HEX6.test(c)).slice(0, 8),
    fonts: (Array.isArray(k.fonts) ? k.fonts : []).filter((f) => typeof f === 'string').map((f) => clip(f, 60)).filter(Boolean).slice(0, 2),
    logoUrl: logo,
    tagline: clip(k.tagline, 160),
    tone,
    images: cleanKitImages(k.images),   // the business's reusable approved pictures (VP-027)
  };
}

/** @param {{kit?: any, name?: any, now?: number, idGen?: () => string}} [opts] @returns {any} */
export function makeSavedKit({ kit, name, now = Date.now(), idGen = () => `kit_${rnd()}${rnd()}` } = {}) {
  const clean = sanitizeKit(kit);
  if (!clean.colors.length && !clean.fonts.length && !clean.logoUrl && !clean.images.length) return { ok: false, error: 'This page has no brand colours, fonts or logo to save yet. Use the Business profile panel to set them first.' };
  return { ok: true, kit: { id: idGen(), kind: 'kit', name: clip(name, KIT_LIMITS.name) || clip(kit?.name, KIT_LIMITS.name) || 'My brand kit', version: 1, savedAt: now, kit: clean } };
}

/** The kit as it goes on another page: the same values, with no link to the profile it came from. */
/** @param {any} saved @returns {any} */
export const kitForPage = (saved) => ({ ...sanitizeKit(saved?.kit), name: clip(saved?.name, KIT_LIMITS.name), sourceProfileRevision: 0 });

/** The page's root props with the saved kit's accent colour and fonts applied (contrast-checked by applyBrandKitToRoot). */
/** @param {any} rootProps @param {any} saved @returns {any} */
export const applySavedKit = (rootProps, saved) => applyBrandKitToRoot(rootProps, sanitizeKit(saved?.kit));

/** One saved kit, re-checked: null when it is not a usable kit. Used for storage reads and for items that arrive from the server. */
/** @param {any} s @returns {any} */
export function cleanSavedKit(s) {
  if (!s || typeof s.id !== 'string' || !s.id || s.id.length > 80) return null;
  const kit = sanitizeKit(s.kit);
  return { id: s.id, kind: 'kit', name: clip(s.name, KIT_LIMITS.name) || 'My brand kit', version: Math.max(1, Math.round(Number(s.version)) || 1), savedAt: Number(s.savedAt) || 0, kit };
}

const revalidate = (raw) => (Array.isArray(raw) ? raw : []).map(cleanSavedKit).filter(Boolean).slice(0, KIT_LIMITS.kits);

/** @param {any} storage anything with getItem/setItem @param {any} ownerId @returns {any} */
export function createKitStore(storage, ownerId) {
  const key = keyFor(ownerId);
  const read = () => { try { return revalidate(JSON.parse(storage?.getItem(key) || 'null')); } catch { return []; } };
  const write = (list) => {
    const text = JSON.stringify(list);
    if (text.length > KIT_LIMITS.totalBytes) return { ok: false, error: 'Your brand kits are full. Delete one you no longer use.' };
    try { storage.setItem(key, text); return { ok: true }; } catch { return { ok: false, error: 'This browser could not store it (storage is full or blocked)' }; }
  };
  return {
    key, read,
    /** Saving under a name that already exists replaces that kit and raises its version. */
    save(saved) {
      const list = read(); const i = list.findIndex((x) => x.name.toLowerCase() === saved.name.toLowerCase());
      let next;
      if (i >= 0) { next = list.slice(); next[i] = { ...saved, id: list[i].id, version: list[i].version + 1 }; }
      else if (list.length >= KIT_LIMITS.kits) return { ok: false, error: `You can keep up to ${KIT_LIMITS.kits} brand kits. Delete one first.` };
      else next = [saved, ...list];
      const w = write(next); return w.ok ? { ok: true, replaced: i >= 0, kits: read() } : w;
    },
    remove(id) { const w = write(read().filter((k) => k.id !== id)); return w.ok ? { ok: true, kits: read() } : w; },
    /** Replace all kits (after a merge with the server's copy); everything is re-checked and capped again. */
    importAll(list) { const w = write(revalidate(list)); return w.ok ? { ok: true, kits: read() } : w; },
  };
}
