// apps/video-outreach/src/lib/outreach/research/identity.js
//
// Who a prospect is, for research: which business website, which branch, and which contacts can share ONE crawl.
// Sharing a crawl never merges people: two contacts at one company get one public crawl and two private mappings.
// Two branches on one domain stay two branches (their address is part of the branch key). Possible duplicates are FLAGGED, never merged.
import { hostOf, cleanText } from './profile.js';

const SOCIAL = /(^|\.)(facebook|instagram|linkedin|twitter|x|youtube|tiktok|pinterest)\.com$|^(fb\.com|youtu\.be)$/;

export const isSocialHost = (host) => SOCIAL.test(String(host || ''));

/** The business website's identity (host without www). '' when the contact has no usable website. */
export const siteIdentity = (website) => hostOf(website);

const norm = (s) => cleanText(s, 200).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Branch identity: the business plus where it is. Contacts with no address are the business's main/unknown branch ('*'). */
export function branchKey(contact) {
  const host = siteIdentity(contact?.website);
  return host ? `${host}|${norm(contact?.address) || '*'}` : '';
}

/**
 * Can this contact be researched? Research needs the business's OWN website: an empty or unusable address, or a social profile page,
 * is skipped with the reason the user sees.
 * @returns {{ ok:boolean, reason:string, identity:string }}
 */
export function eligibility(contact) {
  if (!String(contact?.website || '').trim()) return { ok: false, reason: 'no website', identity: '' };
  const identity = siteIdentity(contact.website);
  if (!identity) return { ok: false, reason: 'the website address is not usable', identity: '' };
  if (isSocialHost(identity)) return { ok: false, reason: 'a social profile, not the business’s own website', identity };
  return { ok: true, reason: '', identity };
}

const personKey = (c) => {
  const email = String(c?.email || '').trim().toLowerCase();
  if (email.includes('@')) return `email:${email}`;
  const name = norm([c?.firstName, c?.lastName].filter(Boolean).join(' '));
  return name ? `name:${name}|${norm(c?.company)}` : '';
};

/**
 * Group contacts for research. Returns the groups that SHARE a crawl (same business), and the contacts that may be duplicates
 * (same person at the same branch). Nothing is removed or merged here.
 * @returns {{ shared: { identity:string, contactIds:string[], branches:number }[], possibleDuplicates: { contactIds:string[], reason:string }[] }}
 */
export function groupContacts(contacts) {
  const bySite = new Map();
  const byPerson = new Map();
  for (const c of contacts || []) {
    const id = String(c.id);
    const { ok, identity } = eligibility(c);
    if (ok) { const g = bySite.get(identity) || { identity, contactIds: [], branchSet: new Set() }; g.contactIds.push(id); g.branchSet.add(branchKey(c)); bySite.set(identity, g); }
    const pk = personKey(c);
    if (pk) { const k = `${pk}|${branchKey(c)}`; byPerson.set(k, [...(byPerson.get(k) || []), id]); }
  }
  return {
    shared: [...bySite.values()].filter((g) => g.contactIds.length > 1).map((g) => ({ identity: g.identity, contactIds: g.contactIds, branches: g.branchSet.size })),
    possibleDuplicates: [...byPerson.values()].filter((ids) => ids.length > 1).map((contactIds) => ({ contactIds, reason: 'same person at the same business location' })),
  };
}
