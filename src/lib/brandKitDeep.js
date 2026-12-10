// src/lib/brandKitDeep.js
//
// "Look deeper" for the Brand Kit (Find My Brand). It uses the same deep website read as the research card (the shared discovery service the personalization
// modal also uses) and folds the result into the brand record. It only FILLS what is still empty, never replaces what the free scan or you already have,
// and keeps the other logos it found so you can choose one. Nothing is saved here; the caller saves.
import { createResearchClient, resultToProfile } from './outreach/research/client.js';
import { logoChoices } from './outreach/research/recommend.js';
import { brandDetails } from './outreach/research/brand.js';
import { logoFormat } from './outreach/research/pictures.js';

const https = (u) => (/^https:\/\/\S+$/i.test(String(u || '')) ? String(u) : '');
const empty = (v) => v == null || v === '' || (Array.isArray(v) && v.length === 0);

/**
 * Pure. Fold a researched profile into a brand record.
 * @returns {{ brand:object, filled:string[], logos:{url:string,note:string,recommended:boolean}[] }} `brand` is a copy; `filled` names what was added.
 */
export function foldDeepProfile(brand, profile) {
  const out = { ...(brand || {}) }; const filled = [];
  if (!profile) return { brand: out, filled, logos: [] };
  const d = brandDetails(profile, { overrides: {}, approved: {} });
  const take = (field, value, label) => { if (empty(out[field]) && !empty(value)) { out[field] = value; filled.push(label || field); } };
  take('primaryColors', d.colors.palette.filter((c) => c.explicit).slice(0, 3).map((c) => c.hex), 'colours');
  take('secondaryColors', d.colors.palette.filter((c) => c.explicit).slice(3, 6).map((c) => c.hex), 'secondary colours');
  take('fonts', d.fonts.map((f) => f.name).slice(0, 4), 'fonts');
  take('tagline', d.slogan?.text || d.headline?.text || '', 'tagline');
  take('valueProposition', d.description?.text || '', 'description');
  const logos = logoChoices(profile).slice(0, 6).map((l) => ({ url: https(l.url), note: logoFormat(l.url).note, recommended: !!l.recommended })).filter((l) => l.url);
  take('logoUrl', logos[0]?.url || '', 'logo');
  if (logos.length) { out.logoOptions = logos; if (!filled.includes('logo') && logos.some((l) => l.url !== out.logoUrl)) filled.push('other logos'); }
  out.deepReadAt = new Date().toISOString();
  return { brand: out, filled, logos };
}

/**
 * Read the brand's website deeply. Resolves { ok:true, brand, filled, logos, degraded } or { ok:false, error }. Never throws.
 * `client` is the research client (injectable for tests); `onUpdate` receives { status, pagesCrawled }.
 */
export async function deepenBrandKit(brand, { client = createResearchClient(), signal, depth = 'complete_profile', onUpdate } = {}) {
  const website = https(brand?.website || brand?.url);
  if (!website) return { ok: false, error: 'This brand has no https website to read' };
  try {
    const started = await client.start({ website, depth, signal });
    if (!started?.ok) return { ok: false, error: started?.error || 'The research service refused the request' };
    const done = started.immediate ? { state: 'complete', body: started.immediate } : await client.follow(started.jobId, { signal, onUpdate });
    if (done.state === 'cancelled') return { ok: false, error: 'Cancelled' };
    if (done.state !== 'complete') return { ok: false, error: done.error || 'The read did not finish' };
    const { profile, degraded } = resultToProfile(done.body, { website, depth });
    return { ok: true, degraded: !!degraded, ...foldDeepProfile(brand, profile) };
  } catch (e) { return { ok: false, error: e?.message || 'The deeper read failed' }; }
}
