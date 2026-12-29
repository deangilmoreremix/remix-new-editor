// src/lib/outreach/personalPagesState.js
//
// The saved shape of `draft.personalPages` (see pageShare.js), kept in its own leaf file so draft.js can clean it without importing the email code.
import { CONTACT_ID_RE, PAGE_ID_RE } from '../landingPages/ids.js';

const clip = (v, n = 160) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const list = (v) => (Array.isArray(v) ? v : []);
const https = (v) => { const s = String(v ?? ''); return /^https:\/\/[^\s"'<>()\\]+$/i.test(s) && s.length <= 2048 ? s : ''; };
export const PAGE_STATUSES = Object.freeze(['draft', 'approved', 'published']);

export const emptyPersonalPages = () => ({ masterPageId: '', byId: {}, review: {}, held: {} });

/** The stored state, cleaned: ids and an https address only, known statuses, bounded lists. Anything unusable is dropped. */
export function cleanPersonalPages(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = emptyPersonalPages();
  if (PAGE_ID_RE.test(String(r.masterPageId || ''))) out.masterPageId = r.masterPageId;
  for (const [id, e] of Object.entries(r.byId && typeof r.byId === 'object' ? r.byId : {}).slice(0, 600)) {
    if (!e || !PAGE_ID_RE.test(String(e.pageId || '')) || !CONTACT_ID_RE.test(String(e.contactId || '')) || !https(e.url)) continue;
    out.byId[String(id).slice(0, 80)] = { pageId: e.pageId, contactId: e.contactId, url: e.url, status: PAGE_STATUSES.includes(e.status) ? e.status : 'draft', updatedAt: clip(e.updatedAt, 40) };
  }
  for (const [id, e] of Object.entries(r.review && typeof r.review === 'object' ? r.review : {}).slice(0, 600)) {
    if (!e || typeof e !== 'object') continue;
    out.review[String(id).slice(0, 80)] = {
      at: clip(e.at, 40), included: list(e.included).map((x) => clip(x, 80)).slice(0, 30),
      omitted: list(e.omitted).map((o) => ({ what: clip(o?.what, 60), why: clip(o?.why, 120) })).filter((o) => o.what).slice(0, 30),
      thumbnailUrl: https(e.thumbnailUrl), ...(clip(e.contentKey, 60) ? { contentKey: clip(e.contentKey, 60) } : {}), ...(clip(e.approvedAt, 40) ? { approvedAt: clip(e.approvedAt, 40) } : {}),
    };
  }
  for (const [cid, v] of Object.entries(r.held && typeof r.held === 'object' ? r.held : {}).slice(0, 600)) if ((v === true || v === 'unknown') && CONTACT_ID_RE.test(cid)) out.held[cid] = v;   // 'unknown': a switch-off or switch-on request got no answer, so the link's real state is not known
  return out;
}

