/* eslint-disable no-unused-vars */
/**
 * Owner-only: store or clear ONE contact's approved page variant (VP-046..056).
 *
 * The browser sends only the variant. The profile revision it is approved against is read here, from the owner's own saved
 * page (config.profileRevision), never from the request, and is stored next to it so a later profile edit or refresh makes
 * the variant out of date (variantStale, checked when the contact's page is rendered). The contact's other fields are kept.
 */
import { CONTACT_ID_RE } from '../ids.js';
import { HttpError } from './errors.js';
import { getOwnedPage, withStorableVariant, fitFields } from './pages.js';

const CONTACT_COLUMNS = 'id, page_id, fields, external, created_at';
const notFound = () => new HttpError(404, 'NOT_FOUND', 'Contact not found');

async function ownedContact(db, userId, pageId, contactId) {
  const page = await getOwnedPage(db, userId, pageId);
  if (typeof contactId !== 'string' || !CONTACT_ID_RE.test(contactId)) throw new HttpError(400, 'BAD_CONTACT', 'Bad contact id');
  const { data, error } = await db.from('landing_page_contacts').select(CONTACT_COLUMNS).eq('id', contactId).eq('page_id', pageId).eq('clerk_user_id', userId).maybeSingle();
  if (error) throw new HttpError(500, 'DB_ERROR', 'Could not load the contact');
  if (!data) throw notFound();
  return { page, contact: data };
}

async function saveFields(db, userId, pageId, contactId, fields) {
  const { data, error } = await db.from('landing_page_contacts').update({ fields }).eq('id', contactId).eq('page_id', pageId).eq('clerk_user_id', userId).select(CONTACT_COLUMNS).single();
  if (error) throw new HttpError(500, 'DB_ERROR', 'Could not save the personal page');
  return data;
}

/** Approve a variant for one contact. @returns the stored contact row (owner view). */
export async function setContactVariant(db, userId, pageId, contactId, rawVariant) {
  const { page, contact } = await ownedContact(db, userId, pageId, contactId);
  const stored = withStorableVariant(rawVariant, Number(page.config?.profileRevision) || 0);
  const { variant: _old, profileRevision: _rev, ...rest } = contact.fields && typeof contact.fields === 'object' ? contact.fields : {};
  return saveFields(db, userId, pageId, contactId, fitFields({ ...rest, ...stored }));
}

/** Remove a contact's variant (and its revision stamp); the link then shows the generic page. Everything else is kept. */
export async function clearContactVariant(db, userId, pageId, contactId) {
  const { contact } = await ownedContact(db, userId, pageId, contactId);
  const { variant: _old, profileRevision: _rev, ...rest } = contact.fields && typeof contact.fields === 'object' ? contact.fields : {};
  return saveFields(db, userId, pageId, contactId, rest);
}

/** Revoke (true) or restore (false) ONE contact's personal link without deleting the contact: the link shows the generic page, no name, no variant. */
export async function setLinkRevoked(db, userId, pageId, contactId, revoked) {
  const { contact } = await ownedContact(db, userId, pageId, contactId);
  const { linkRevoked: _old, ...rest } = contact.fields && typeof contact.fields === 'object' ? contact.fields : {};
  return saveFields(db, userId, pageId, contactId, revoked ? fitFields({ ...rest, linkRevoked: true }) : rest);
}
