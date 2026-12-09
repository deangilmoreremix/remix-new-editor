// src/lib/onboarding/brandPrefill.js
//
// After the onboarding, the website the person gave becomes a first Brand Kit (logo, colors, name, photos, then fonts,
// tone and offers from the free deep scan). It uses the free, key-less /api/demo/discover and /api/brand-kit (the same
// calls as "Find My Brand"), never a browser fetch of the raw URL. Silent and best effort: a busy server (429/503),
// no network, or an existing kit all just mean "nothing saved". The full AI analysis stays in Brand Studio.
import { discoverBrand, buildBrandKit, saveBrandKit, enrichBrandKit, hostOf } from '../brandKit.js';
import { listBrandKits, putBrandKit } from '../brandKitStore.js';
import { normalizeWebsite } from './store.js';

const clean = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');

/**
 * prefillBrandFromWebsite(website, { company }) -> the saved Brand Kit, or null. The website the person gave becomes
 * a Brand Kit (the same one "Find My Brand" saves, so "Make an ad" works at once), named after the company they typed.
 * Skips when there is no usable website or a kit for that site already exists (never overwrites their work). After the
 * kit is saved, the free deep scan (fonts, tone, offers, quotes) runs quietly; if it fails the saved kit is kept.
 */
export async function prefillBrandFromWebsite(website, { company = '', fetchImpl, kits = listBrandKits, save = saveBrandKit, enrich = enrichBrandKit, put = putBrandKit } = {}) {
  try {
    const host = normalizeWebsite(website);
    if (!host) return null;
    const have = () => kits().some((k) => hostOf(k.url) === hostOf(host));
    if (have()) return null;
    const url = `https://${host}`;
    const input = await discoverBrand(url, fetchImpl);
    const kit = buildBrandKit({ ...input, client: { businessName: clean(company, 80), website: url } });
    if (!kit || have()) return null; // re-check: they may have made one while we waited
    const saved = save(kit);
    if (!saved) return null;
    try { return put(await enrich(saved, fetchImpl)) || saved; } catch { return saved; }
  } catch { return null; }
}

// The onboarding reloads the page as it ends, which would cut the request short, so it only leaves a note here and
// the app (main.js) runs it once the next page is up.
const NOTE_KEY = 'smartvideo-brand-prefill';
export function stageBrandPrefill(website, company = '', storage = globalThis.localStorage) {
  if (!normalizeWebsite(website)) return false;
  try { storage?.setItem(NOTE_KEY, JSON.stringify({ website, company: clean(company, 80), at: Date.now() })); return true; } catch { return false; }
}
export async function runStagedBrandPrefill(opts = {}, storage = globalThis.localStorage) {
  let note = null;
  try { note = JSON.parse(storage?.getItem(NOTE_KEY) || 'null'); } catch { note = null; }
  if (!note) return null;
  try { storage.removeItem(NOTE_KEY); } catch { /* ignore */ }
  if (!note.at || Date.now() - note.at > 60 * 60 * 1000) return null;
  return prefillBrandFromWebsite(note.website, { ...opts, company: note.company });
}
