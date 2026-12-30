/**
 * One contact's approved page variant (VP-047, 048, 050..053, 056), read on the server for that contact's opaque link only.
 *
 * Separate from getContactTokens on purpose: tokens are plain whitelisted strings, a variant is a structured object. This
 * returns ONLY the allow-listed variant keys (sanitizeVariant): never the contact's email, notes or other fields.
 */
import { CONTACT_ID_RE } from '../ids.js';
import { sanitizeVariant, dropExpiredPrice, stripUnapprovedAssets, unapprovedAssetUrls, variantStale, VARIANT_LIMITS } from '../enhance/variants.js';
import { getPublishedPage, validPageId, isLiveNow } from './pages.js';
import { PUBLIC_TOKEN_KEYS } from '../templates.js';

// A stored variant much bigger than the allowed size is refused before any work is done on it.
const MAX_RAW_BYTES = VARIANT_LIMITS.bytes * 4;

// The public page row has the private business profile removed (publicRow), so the server reads it here, on its own, only
// to learn which picture URLs are NOT approved. The profile itself is never returned or serialized.
async function blockedAssets(db, pageId) {
  try {
    const { data } = await db.from('landing_pages').select('config').eq('id', pageId).maybeSingle();
    return unapprovedAssetUrls(data?.config);
  } catch { return new Set(); }
}

const rawSize = (v) => { try { return JSON.stringify(v).length; } catch { return Infinity; } };

/**
 * @param {*} db service-role client
 * @param {string} pageId id of a PUBLISHED page
 * @param {string} contactId opaque contact id from ?c=
 * @returns {Promise<object|null>} the sanitized variant, or null (no contact, other page, unpublished, nothing stored,
 *   invalid, oversized or stale): the caller then shows the generic page. Never throws.
 */
export async function getContactVariant(db, pageId, contactId, { ownerPreview = false } = {}) {
  try {
    if (!validPageId(pageId) || typeof contactId !== 'string' || !CONTACT_ID_RE.test(contactId)) return null;
    const page = await getPublishedPage(db, pageId);
    if (!page || page.id !== pageId || !isLiveNow(page)) return null;
    const { data, error } = await db.from('landing_page_contacts').select('fields').eq('id', contactId).eq('page_id', page.id).maybeSingle();
    if (error || !data?.fields || typeof data.fields !== 'object') return null;
    const raw = data.fields.variant;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || rawSize(raw) > MAX_RAW_BYTES) return null;
    const variant = sanitizeVariant(raw);
    if (!Object.keys(variant).length) return null;
    // The profile revision the variant was approved against is stored next to it; a newer profile makes it stale.
    // The page's own saved profile revision counts too: editing or refreshing the profile after approval makes the variant stale.
    const current = Math.max(Number(data.fields.profileRevision) || 0, Number(page.config?.profileRevision) || 0);
    if (variantStale(variant, current)) return null;
    // A turned-off link shows the generic page to everyone but the page's verified owner previewing it (the caller proved ownership).
    if (data.fields.linkRevoked === true && !ownerPreview) return null;
    // Public output never carries a picture the page's own profile lists as unapproved.
    const safe = stripUnapprovedAssets(dropExpiredPrice(variant), await blockedAssets(db, page.id));
    // An offer that has ended is not sent to the browser at all (the page also checks, so a page left open stops showing it).
    if (safe.offer && Date.parse(safe.offer.endsAt || '') <= Date.now()) delete safe.offer;
    return Object.keys(safe).length ? safe : null;
  } catch {
    return null;
  }
}

/**
 * Everything the public page may know about ONE contact link, from one read of that contact's row: the allow-listed
 * tokens (PUBLIC_TOKEN_KEYS only) and the approved variant. A revoked link resolves to nothing (the generic page);
 * an id that is not this page's contact resolves to nothing. Never email, notes, other fields or other contacts.
 * @returns {Promise<{tokens:Record<string,string>, variant:object|null}>} never throws
 */
export async function resolvePublicContact(db, pageId, contactId, { ownerPreview = false } = {}) {
  const empty = { tokens: {}, variant: null };
  try {
    if (!validPageId(pageId) || typeof contactId !== 'string' || !CONTACT_ID_RE.test(contactId)) return empty;
    const page = await getPublishedPage(db, pageId);
    if (!page || !isLiveNow(page)) return empty;
    const { data } = await db.from('landing_page_contacts').select('fields').eq('id', contactId).eq('page_id', page.id).maybeSingle();
    const fields = data?.fields && typeof data.fields === 'object' ? data.fields : null;
    if (!fields || (fields.linkRevoked === true && !ownerPreview)) return empty;
    const tokens = {};
    for (const k of PUBLIC_TOKEN_KEYS) if (typeof fields[k] === 'string' && fields[k]) tokens[k] = fields[k].slice(0, 200);
    return { tokens, variant: await getContactVariant(db, pageId, contactId, { ownerPreview }) };
  } catch {
    return empty;
  }
}

/**
 * Is this contact's personal link switched off on a live page? Only that fact is returned (never a field): the page then ignores the name, company and background carried in
 * its own address, so a link that was taken back shows the generic page. Never throws; anything else (unknown contact, page not live, bad ids) is false.
 */
export async function isContactHeld(db, pageId, contactId) {
  try {
    if (!validPageId(pageId) || typeof contactId !== 'string' || !CONTACT_ID_RE.test(contactId)) return false;
    const page = await getPublishedPage(db, pageId);
    if (!page || !isLiveNow(page)) return false;
    const { data } = await db.from('landing_page_contacts').select('fields').eq('id', contactId).eq('page_id', page.id).maybeSingle();
    return data?.fields?.linkRevoked === true;
  } catch { return false; }
}
