// src/lib/outreach/personalPageHost.js
//
// The host side of "Create personal page": stores ONE prospect's approved variant on the campaign's landing page through the existing Video Pages page server
// (src/lib/landingPages/client.js). It has no way to publish by design: the only door that can make a page go live is the review table's Publish button (personalPagePublish.js).
//
// A new page is a DRAFT. The campaign page is already live, so a prospect's personal link is switched off FIRST (the page server's own revoke: the link shows the generic page, no
// name, no variant) and only then is the variant stored; if switching off fails nothing is stored (fail closed). A page made again with exactly what a person already ticked
// is stored without switching its link off (`hold: false`).
import { ensureContactRow, setContactVariant, setContactLinkOff, personalUrl } from '../landingPages/client.js';

/**
 * @param {{ ownerClient:()=>Promise<object>, api?:{ ensureContactRow:Function, setContactVariant:Function, setContactLinkOff:Function, personalUrl:Function }, origin?:string }} deps
 * @returns {(input:{ masterPageId:string, contactId:string, hold:boolean, contact:object, variant:object })=>Promise<{ pageId:string, contactId:string, url:string, held:boolean }>}
 */
export function createPageHost({ ownerClient, api = { ensureContactRow, setContactVariant, setContactLinkOff, personalUrl }, origin } = {}) {
  return async function host({ masterPageId, contactId, hold = true, contact = {}, variant = {} }) {
    if (!masterPageId || !contactId) throw new Error('There is no campaign page to put a personal page on.');
    await api.ensureContactRow(await ownerClient(), masterPageId, contactId, contact);
    let held = false;
    if (hold) {
      // A switch-off whose answer is lost may still have happened on the server: the link's state is UNKNOWN, never "still live". The caller records it and reconciles before publishing.
      try { await api.setContactLinkOff(masterPageId, contactId, true); held = true; } catch (err) { const e = new Error(String(err?.message || 'The link could not be switched off.')); e.held = 'unknown'; throw e; }
    }
    try { await api.setContactVariant(masterPageId, contactId, variant); } catch (err) { const e = new Error(String(err?.message || 'The personal page was not saved.')); e.held = held; throw e; }
    return { pageId: masterPageId, contactId, url: api.personalUrl(masterPageId, contactId, origin), held };
  };
}
