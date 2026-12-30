/**
 * A visitor can put any well-formed id after ?c= in the address. Events and leads must only be tied to a contact that really
 * belongs to THIS page, otherwise a made-up id adds a phantom "personal link" visitor or lead to the owner's totals.
 *
 * knownContactId answers the id when the contact exists on the page and null otherwise. It remembers each answer for a short
 * time (a found contact for 5 minutes, a missing one for 1 minute; at most 2000 pages x contacts) so the hot event route does
 * not read the table for every event. When the lookup itself fails (database trouble, table not there) it keeps the id: losing
 * a real attribution is worse than a rare phantom one, and the same database failure stops the write anyway.
 */
import { CONTACT_ID_RE } from '../ids.js';

const FOUND_MS = 5 * 60_000; const MISSING_MS = 60_000; const MAX = 2000;
const cache = new Map();
export const clearKnownContactCache = () => cache.clear();

/** @param {any} db @param {string} pageId @param {unknown} contactId @returns {Promise<string|null>} */
export async function knownContactId(db, pageId, contactId, now = Date.now()) {
  if (typeof contactId !== 'string' || !CONTACT_ID_RE.test(contactId)) return null;
  const key = `${pageId}\u0000${contactId}`;
  const hit = cache.get(key);
  if (hit && hit.until > now) return hit.ok ? contactId : null;
  let ok;
  try {
    const { data, error } = await db.from('landing_page_contacts').select('id').eq('id', contactId).eq('page_id', pageId).maybeSingle();
    if (error) return contactId;
    ok = !!data;
  } catch {
    return contactId;
  }
  if (cache.size >= MAX) cache.delete(cache.keys().next().value);
  cache.set(key, { ok, until: now + (ok ? FOUND_MS : MISSING_MS) });
  return ok ? contactId : null;
}
