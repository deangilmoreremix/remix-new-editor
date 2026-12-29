// src/lib/outreach/personalPagePublish.js
//
// The review table's Publish door (VO-10 slice C). Kept apart from personalPageHost.js, which has no way to publish by design: this file is the only place the studio asks for the
// campaign page to go live, and it does so for the one page the owner names, after the studio's own confirm. It goes through the same server-side gate as Video Pages
// (owner check, quality check): a page that cannot be published stays as it is and the reasons come back.
import { PAGE_ID_RE, CONTACT_ID_RE } from '../landingPages/ids.js';

/** @param {{ setPagePublished:(pageId:string, published:boolean)=>Promise<any> }} api */
export async function publishMasterPage(api, pageId) {
  if (!PAGE_ID_RE.test(String(pageId || ''))) throw new Error('That page cannot be published from here');
  try {
    const page = await api.setPagePublished(pageId, true);
    return { published: !!page?.published, blocked: [] };
  } catch (e) {
    const issues = Array.isArray(e?.issues) ? e.issues : [];
    const blocked = issues.map((i) => String(i?.message || '').slice(0, 160)).filter(Boolean).slice(0, 8);
    if (blocked.length) return { published: false, blocked };
    throw e;
  }
}

/**
 * Switch personal links off (revoke: the link shows the generic page) or on again (restore), with the page server's own calls, one at a time. Links to switch off go FIRST and the
 * run stops at the first failure and says which links were done, so the caller can fail closed (it publishes nothing while a link that should be off may still be on).
 * @param {{ revokeContactLink:Function, restoreContactLink:Function }} api  (pageId, contactId) => Promise
 * @returns {Promise<{ done:{contactId:string, held:boolean}[], failed:{contactId:string, message:string}[] }>}
 */
export async function holdPersonalLinks(api, pageId, input = {}) {
  if (!PAGE_ID_RE.test(String(pageId || '')) || typeof api?.revokeContactLink !== 'function' || typeof api?.restoreContactLink !== 'function') throw new Error('Switching links off is not available here');
  const ok = (v) => (Array.isArray(v) ? v : []).filter((c) => typeof c === 'string' && CONTACT_ID_RE.test(c)).slice(0, 500);
  const out = { done: [], failed: [] };
  for (const [ids, held] of [[ok(input?.revoke), true], [ok(input?.restore), false]]) {
    for (const contactId of ids) {
      try { await (held ? api.revokeContactLink(pageId, contactId) : api.restoreContactLink(pageId, contactId)); out.done.push({ contactId, held }); }
      catch (e) { out.failed.push({ contactId, held, message: String(e?.message || 'failed').slice(0, 160) }); return out; }
    }
  }
  return out;
}

/** The real tools: the page client's own calls (owner sign-in is checked by the page server). */
export function pageServerApi({ setPagePublished, setContactLinkOff, ownerClient }) {
  return {
    setPagePublished: async (pageId, published) => setPagePublished(await ownerClient(), pageId, published),
    revokeContactLink: (pageId, contactId) => setContactLinkOff(pageId, contactId, true),
    restoreContactLink: (pageId, contactId) => setContactLinkOff(pageId, contactId, false),
  };
}
