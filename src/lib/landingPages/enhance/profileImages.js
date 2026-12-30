/**
 * The pictures of the owner's reviewed business profile that may be offered in the media pickers: only pictures the owner
 * approved, rights-cleared (own / licence), not rejected and not broken. Nothing unapproved is ever listed.
 *
 *   approvedProfileImages(profile)   -> [{ id, url, name, alt, category, kind: 'image' }], at most PROFILE_LIMITS.assets
 *
 * Pure. The editor hands the list to ImageField (the "Choose from my library" box of every picture field) and to the
 * MediaChooser of the page picker through ProfileImagesContext.
 */
import { publishable, PROFILE_LIMITS, linkedItemOf } from './businessProfile.js';

const LABEL = { logo: 'Logo', hero: 'Hero', gallery: 'Gallery', product: 'Product', service: 'Service', completed_work: 'Completed work', storefront: 'Storefront', office: 'Office', branded_vehicle: 'Vehicle', team: 'Team', person: 'People', brand: 'Brand', other: 'Picture' };

export function approvedProfileImages(profile) {
  if (!profile || typeof profile !== 'object') return [];
  return publishable(profile).assets
    .filter((a) => a.type === 'image' && /^https:\/\//i.test(a.url || ''))
    .slice(0, PROFILE_LIMITS.assets)
    .map((a) => {
      const link = linkedItemOf(profile, a);
      return { id: a.id, url: a.url, kind: 'image', category: a.category, alt: a.alt || '', name: link ? `${LABEL[a.category] || 'Picture'}: ${link.name}` : (a.alt || LABEL[a.category] || 'Picture') };
    });
}

/** At most this many pictures are kept in a brand kit's reusable set. */
export const KIT_IMAGE_LIMIT = 12;
const SECRET_IN_URL = /[?&#](token|key|secret|sig|signature|auth|password|apikey|api_key|access_token|x-amz-signature)=/i;
const short = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** A brand kit's picture list rebuilt from allow-listed shapes: https, no secret in the address, short text, no repeats. */
export function cleanKitImages(raw) {
  const seen = new Set(); const out = [];
  (Array.isArray(raw) ? raw : []).forEach((i) => {
    const url = typeof i?.url === 'string' ? i.url.trim() : '';
    if (!/^https:\/\//i.test(url) || url.length > 2048 || SECRET_IN_URL.test(url) || seen.has(url)) return;
    seen.add(url);
    out.push({ url, alt: short(i.alt, 200), name: short(i.name, 120), category: short(i.category, 30) || 'other' });
  });
  return out.slice(0, KIT_IMAGE_LIMIT);
}

/**
 * VP-027: the pictures offered in the editor = this page's approved pictures + the reusable set carried by the page's brand kit (the same business's
 * pictures approved on an earlier page). A kit picture the profile now rejects, marks broken or has no rights for is dropped, so a decision made on the
 * review screen always wins over the stored set. Pure.
 */
export function brandImageLibrary(profile, kit) {
  const own = approvedProfileImages(profile);
  const key = (u) => String(u || '').split('#')[0];
  const have = new Set(own.map((i) => key(i.url)));
  const blocked = new Set((profile?.assets || []).filter((a) => a.rejected || a.broken || (a.approved && !['owned', 'licensed'].includes(a.rights))).map((a) => key(a.url)));
  const extra = cleanKitImages(kit?.images)
    .filter((i) => !have.has(key(i.url)) && !blocked.has(key(i.url)))
    .map((i, n) => ({ id: `kit-${n}-${key(i.url).slice(-24)}`, url: i.url, kind: 'image', category: i.category, alt: i.alt, name: i.name ? `Brand set: ${i.name}` : 'Brand set picture' }));
  return [...own, ...extra].slice(0, PROFILE_LIMITS.assets);
}
