// apps/video-outreach/src/lib/outreach/research/apply.js
//
// Applying researched facts to a prospect's own contact record, only ever as the user's explicit action.
// Rules: an empty field may be filled; a field that already has a value is never overwritten unless the user chooses "replace" for it, and a value the user
// typed is remembered as theirs. Every applied value keeps the page it came from (contact.researchFilled), so it can be traced and undone.
import { safeUrl } from './profile.js';

const text = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

/**
 * What the research could put on this contact, each with its source. `conflict` is true when the contact already has a DIFFERENT value
 * (shown for review, never applied automatically).
 */
export function contactFillProposals(contact, profile, { branch = 0 } = {}) {
  const out = [];
  if (!profile) return out;
  const add = (field, fact, value, note = '') => {
    const v = text(value); if (!v || !fact) return;
    const current = text(contact?.[field]);
    out.push({ field, value: v, current, conflict: !!current && current.toLowerCase() !== v.toLowerCase(), same: !!current && current.toLowerCase() === v.toLowerCase(), sourceUrl: fact.sourceUrl, method: fact.method, ...(note ? { note } : {}) });
  };
  const email = (profile.contacts || []).find((c) => c.value.kind === 'email');
  if (email) add('email', email, email.value.value, 'A business address published on their site, not necessarily this person’s own.');
  if (profile.businessName) add('company', profile.businessName, profile.businessName.value);
  const locs = (profile.locations || []).filter((l) => l.value.address);
  const at = Math.min(Math.max(0, Number.isInteger(+branch) ? +branch : 0), Math.max(0, locs.length - 1));
  if (locs.length) add('address', locs[at], locs[at].value.address, locs.length > 1 ? `${locs.length} locations were found: check this is the right branch (the first, unless you picked another).` : '');
  return out.filter((p) => !p.same);
}

/** Apply one proposal. An existing different value is replaced only when `replace` is true. Returns a NEW contact; the argument is untouched. */
export function applyProposal(contact, proposal, { replace = false } = {}) {
  const cur = text(contact?.[proposal.field]);
  if (cur && !replace) return { contact, applied: false, reason: 'the contact already has a value' };
  const prior = contact?.researchFilled?.[proposal.field];
  return {
    applied: true, reason: '',
    contact: { ...contact, [proposal.field]: proposal.value, researchFilled: { ...(contact?.researchFilled || {}), [proposal.field]: { sourceUrl: proposal.sourceUrl, method: proposal.method, replaced: cur || (prior?.replaced ?? '') } } },
  };
}

/** Undo an applied value: restore what was there before, or clear it. */
export function undoProposal(contact, field) {
  const f = contact?.researchFilled?.[field]; if (!f) return contact;
  const { [field]: _gone, ...rest } = contact.researchFilled;
  return { ...contact, [field]: f.replaced || '', researchFilled: rest };
}

const PAGE_KINDS = new Set(['product-page', 'service-page', 'offer-page']);
// A picture an earlier research choice made (a location photo, a brand card) would otherwise keep winning over a page chosen later.
const withoutShot = ({ backgroundShot: _s, ...rest }) => rest;
/**
 * Make a background option the contact's background. A picture the user uploaded themselves (backgroundShot) is never replaced; a page of their site
 * sets `backgroundPage` (captured later, only if it is on their own site); the home page clears it.
 */
export function applyBackground(contact, option) {
  if (!contact || !option) return { contact, applied: false, reason: 'nothing to apply' };
  const manual = text(contact.backgroundShot) && contact.backgroundFrom !== 'research';
  if (PAGE_KINDS.has(option.kind)) {
    const url = safeUrl(option.url); if (!url) return { contact, applied: false, reason: 'that page address is not usable' };
    if (manual) return { contact, applied: false, reason: 'you uploaded your own screenshot for this prospect, which is kept' };
    return { contact: { ...(contact.backgroundFrom === 'research' ? withoutShot(contact) : contact), backgroundPage: url, backgroundFrom: 'research' }, applied: true, reason: '' };
  }
  if (option.kind === 'homepage') {
    const { backgroundPage: _p, ...rest } = contact;
    return { contact: { ...(contact.backgroundFrom === 'research' ? withoutShot(rest) : rest), ...(contact.backgroundFrom === 'research' ? { backgroundFrom: '' } : {}) }, applied: true, reason: '' };
  }
  if (option.kind === 'location-image') {
    const url = safeUrl(option.url); if (!url || !/^https:/i.test(url)) return { contact, applied: false, reason: 'that image address is not usable' };
    if (manual) return { contact, applied: false, reason: 'you uploaded your own screenshot for this prospect, which is kept' };
    return { contact: { ...contact, backgroundShot: url, backgroundFrom: 'research' }, applied: true, reason: '' };
  }
  if (option.kind === 'brand-composition') {
    if (manual) return { contact, applied: false, reason: 'you uploaded your own screenshot for this prospect, which is kept' };
    return { contact, applied: false, needsMaking: true, reason: '' };
  }
  return { contact, applied: false, reason: 'this option is made when the video is generated' };
}

/** The contact with the brand card picture (already uploaded, https only) as its background. A screenshot you uploaded yourself is kept. */
export function applyBrandCard(contact, url) {
  const u = safeUrl(url);
  if (!contact || !u || !/^https:/i.test(u)) return { contact, applied: false, reason: 'the brand card address is not usable' };
  if (text(contact.backgroundShot) && contact.backgroundFrom !== 'research') return { contact, applied: false, reason: 'you uploaded your own screenshot for this prospect, which is kept' };
  const { backgroundPage: _p, ...rest } = contact;
  return { contact: { ...rest, backgroundShot: u, backgroundFrom: 'research' }, applied: true, reason: '' };
}

/** The branches found on the site, for a picker: [{ index, label }]. Empty when there is one location or none. */
export const branchChoices = (profile) => {
  const locs = (profile?.locations || []).filter((l) => l.value?.address);
  return locs.length > 1 ? locs.map((l, index) => ({ index, label: [l.value.name, l.value.address].filter(Boolean).join(' — ').slice(0, 140) })) : [];
};
