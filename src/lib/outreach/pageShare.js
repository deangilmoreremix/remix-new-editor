// src/lib/outreach/pageShare.js
//
// VO-10 slice C, pure logic. The REVIEW of the draft personal pages and what may be SHARED from them. Nothing here fetches, publishes, sends or opens anything: the studio shows the
// rows, a person ticks the ones they looked at, one explicit button publishes (after a confirm), and the share outputs (CSV, copy, QR, email text) are text and pictures the person
// copies or downloads and sends themselves. The app never sends.
//
// Where it lives: `draft.personalPages` = { masterPageId, byId:{[prospectId]:{pageId,contactId,url,status,updatedAt}}, review:{[prospectId]:{...}}, held:{[contactId]:true} }.
// `status` is draft | approved | published; `review` is what the person looked at; `held` remembers which personal links are switched off on the page server (so a repeat makes
// no needless calls). The campaign page is the draft's own landing page (`draft.campaign.page`): a prospect's personal link is that page's `?c=<contact id>` link.
//
//   reviewEntryAfterBuild(prev, { transfer, thumbnailUrl, contentKey, now })   what the review keeps about a page just made (approval survives only an identical page: same labels, thumbnail AND content)
//   pageReviewRows(draft)         one row per prospect: link, thumbnail present / on the page, approved facts used, status, human approval
//   setApproval(draft, ids, on)   { personalPages, changed } with the approval set (a person ticks it); a published page keeps its status
//   markPublished(draft)          { personalPages, published } after the page was published: only approved rows become 'published'
//   shareRows(draft)              the rows that may be shared: a page exists, a person approved it, and it matches the prospect's current thumbnail
//   shareCsv / copyAllText / emailDraftFor / allEmailsText   share text (never sent by the app)
//   previewLinkFor(row)           the recipient's own page address with `?preview=1` (honoured only for the signed-in owner), with a plain note
//   linkPlan / publishConfirmText which personal links must be switched off / on before Publish, and the exact words of the confirm
import { variantThumbnail } from '../landingPages/enhance/variants.js';
import { PAGE_ID_RE } from '../landingPages/ids.js';
import { isPlayerParam } from './landingPage.js';
import { emailFor, csvCell } from './email.js';
import { PAGE_STATUSES, emptyPersonalPages, cleanPersonalPages } from './personalPagesState.js';

const clip = (v, n = 160) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const list = (v) => (Array.isArray(v) ? v : []);
const nameOf = (c) => clip([c?.firstName, c?.lastName].filter(Boolean).join(' ') || c?.company || 'Prospect', 80);
const linkOf = (draft, id) => list(draft?.campaign?.links).find((l) => String(l.contactId) === String(id)) || null;
const sameList = (a, b) => JSON.stringify(list(a)) === JSON.stringify(list(b));
export { PAGE_STATUSES, emptyPersonalPages, cleanPersonalPages };

const stateOf = (draft) => cleanPersonalPages(draft?.personalPages);
/** The campaign page every personal link opens: the draft's own landing page. */
export const masterIdOf = (draft) => (PAGE_ID_RE.test(String(draft?.campaign?.page?.id || '')) ? draft.campaign.page.id : '');

/** This prospect's own thumbnail: the still when there is one, else the thumbnail if it is not an animated GIF. Matched by contact id; never another prospect's. */
export function shareImageFor(link) {
  if (!link || typeof link !== 'object') return '';
  return variantThumbnail(link.stillUrl) || variantThumbnail(link.thumbnailUrl) || '';
}

/**
 * A /watch/ link with the prospect's own thumbnail address added as `thumb`, so the social preview of THEIR link shows their picture (netlify/edge-functions/watch-embed.js reads it and
 * accepts it only from this project's storage). Only a plain /watch/ link of this prospect gets it, and only when they have an https still or non-GIF thumbnail (shareImageFor); every
 * other link (a /p/ landing page reads the picture from the server, a link that already has `thumb`, no thumbnail yet) comes back exactly as it was.
 */
export function withPreviewThumb(url, link) {
  const image = shareImageFor(link);
  if (!image || typeof url !== 'string') return url;
  try {
    const u = new URL(url);
    if (!/^\/watch\/[A-Za-z0-9_-]{8,32}\/?$/.test(u.pathname) || u.searchParams.has('thumb')) return url;
    u.searchParams.set('thumb', image);
    return u.toString();
  } catch { return url; }
}

/**
 * What the review keeps about one prospect's page. The human approval carries over only when the page is made again with exactly the same facts and thumbnail
 * (so "Update personal page" with nothing new keeps it; anything new must be looked at again).
 */
/** A short, stable fingerprint of the page content a person looked at (values, not just labels), so a changed name, price, link or image is never carried over as "already approved". */
export function contentKeyOf(content) {
  const stable = (v) => (Array.isArray(v) ? `[${v.map(stable).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}` : JSON.stringify(v ?? null));
  const str = stable(content); let a = 0x811c9dc5; let b = 0x01000193;
  for (let i = 0; i < str.length; i += 1) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 16777619) >>> 0; b = (Math.imul(b, 31) + c) >>> 0; }
  return `${a.toString(36)}${b.toString(36)}${str.length.toString(36)}`;
}

export function reviewEntryAfterBuild(prev, { transfer = {}, thumbnailUrl = '', contentKey = '', now = Date.now() } = {}) {
  const included = list(transfer.included).map((x) => clip(x, 80)).slice(0, 30);
  const omitted = list(transfer.omitted).map((o) => ({ what: clip(o?.what, 60), why: clip(o?.why, 120) })).filter((o) => o.what).slice(0, 30);
  const thumb = String(thumbnailUrl || '');
  const same = !!prev && sameList(prev.included, included) && sameList(prev.omitted, omitted) && String(prev.thumbnailUrl || '') === thumb
    && !!contentKey && String(prev.contentKey || '') === String(contentKey);   // an entry saved before content keys existed is never trusted
  return { at: new Date(now).toISOString(), included, omitted, thumbnailUrl: thumb, ...(contentKey ? { contentKey: String(contentKey).slice(0, 60) } : {}), ...(same && prev.approvedAt ? { approvedAt: prev.approvedAt } : {}) };
}

// One prospect's review row (used by pageReviewRows; its pageUrl keeps the contact's player parameters like the published link does, so every share output (copy, CSV, email, QR) carries them; publishedLinkLookup applies the same rules to the published pages only).
function rowFor(draft, st, master, c) {
  const id = String(c.id);
  const page = st.byId[id] || null;
  const rev = st.review[id] || null;
  const link = linkOf(draft, id);
  const thumbnailUrl = shareImageFor(link);
  // A page made for another campaign page, or for a personal link the campaign no longer uses, is out of date: it is made again before it can be ticked.
  const moved = !!page && (!master || page.pageId !== master || (link && String(link.contactId) !== page.contactId));
  const needsUpdate = !!page && (moved || !rev || String(rev.thumbnailUrl || '') !== thumbnailUrl);
  const approved = !!page && !!rev?.approvedAt && !needsUpdate;
  const pageStatus = page ? page.status : 'none';
  const status = !page ? 'No page yet' : moved ? 'Update needed (the campaign page changed)' : needsUpdate ? (rev ? 'Update needed (new thumbnail)' : 'Update needed (review it)') : approved ? (pageStatus === 'published' ? 'Approved, published' : 'Approved, not published') : 'Draft, needs your review';
  return {
    id, contactId: page?.contactId || '', pageId: page?.pageId || '', name: nameOf(c), company: clip(c.company, 80), pageUrl: page?.url ? withPlayerParams(page.url, link) : '', pageStatus, status,
    thumbnailUrl, thumbnailPresent: !!thumbnailUrl, thumbnailOnPage: !!page && !!thumbnailUrl && rev?.thumbnailUrl === thumbnailUrl,
    needsUpdate, reviewed: !!rev, facts: list(rev?.included), omitted: list(rev?.omitted), approved, shareable: approved, madeAt: rev?.at || page?.updatedAt || '',
  };
}

/** @returns {{ id:string, contactId:string, pageId:string, name:string, company:string, pageUrl:string, pageStatus:string, status:string, thumbnailUrl:string, thumbnailPresent:boolean, thumbnailOnPage:boolean, needsUpdate:boolean, reviewed:boolean, facts:string[], omitted:{what:string,why:string}[], approved:boolean, shareable:boolean, madeAt:string }[]} */
export function pageReviewRows(draft) {
  const st = stateOf(draft); const master = masterIdOf(draft);
  return list(draft?.contacts).map((c) => rowFor(draft, st, master, c));
}

/** True when at least one stored page is marked published. Reads the raw state without cleaning or copying anything, so a campaign with no published pages exits before any work. */
const anyPublished = (draft) => {
  const by = draft?.personalPages?.byId;
  if (!by || typeof by !== 'object') return false;
  for (const k in by) if (by[k]?.status === 'published') return true;
  return false;
};

// The campaign-player parameters of a prospect's own /watch/ link that their published /p/ page link keeps, because the page hands its address's player parameters to the embedded
// player (outreachPlayerSrc): name and company tokens, the website, job title, and the image tokens with their crop focus / brightness. Only the EXPLICIT names in isPlayerParam
// (landingPage.js) are copied; `email` and every other field (returnUrl, nextUrl, ...) never is.
// The page's contact IS the prospect's link contact (checked below), so `c` is already the player's contact id and is left as it is.
function withPlayerParams(pageUrl, link) {
  let from; let url;
  try { from = new URL(String(link?.link || '')).searchParams; url = new URL(pageUrl); } catch { return pageUrl; }
  for (const [k, v] of from) if (v && isPlayerParam(k) && !url.searchParams.has(k)) url.searchParams.set(k, v.slice(0, 2048));
  return url.toString();
}

/**
 * Every prospect's published personal link, resolved ONCE: Map(contact id -> https page address). Only a page that is published AND ticked by a person AND still up to date AND not held
 * (switched off, or in an unknown state) is in it; a prospect not in the map keeps their usual link. Build it once per batch (one review, one render, one export) and pass it to
 * publishedPageUrl, so per-prospect resolution is a single map lookup. A campaign with no published page returns an empty map before any state is cleaned or copied.
 * Never cached across calls: it is a pure function of the draft it is given, so it can never serve a page that is no longer published.
 * @returns {Map<string,string>}
 */
export function publishedLinkLookup(draft) {
  const out = new Map();
  if (!anyPublished(draft)) return out;
  const st = stateOf(draft); const master = masterIdOf(draft);
  const links = new Map();
  for (const l of list(draft?.campaign?.links)) { const k = String(l?.contactId); if (!links.has(k)) links.set(k, l); }
  const seen = new Set();
  for (const c of list(draft?.contacts)) {
    const id = String(c?.id);
    if (seen.has(id)) continue;   // the first contact with an id decides, as before
    seen.add(id);
    const page = st.byId[id];
    if (!page || page.status !== 'published' || !page.url || !page.contactId) continue;
    if (st.held[page.contactId]) continue;   // true (switched off) or 'unknown' (a request got no answer): never handed out
    if (!/^https:\/\//i.test(page.url)) continue;
    const link = links.get(id) || null;
    const rev = st.review[id] || null;
    const thumb = shareImageFor(link);
    const moved = !master || page.pageId !== master || (link && String(link.contactId) !== page.contactId);
    if (moved || !rev || String(rev.thumbnailUrl || '') !== thumb || !rev.approvedAt) continue;
    out.set(id, withPlayerParams(page.url, link));
  }
  return out;
}

/**
 * The address a prospect is sent once their personal landing page is PUBLISHED: their own `/p/<page id>?c=<contact id>` page (forms, video reply), else '' (the caller keeps the
 * `/watch/` link exactly as before). Only a page that is published AND ticked by a person AND still up to date counts; a draft, an approved-but-unpublished page, an out-of-date
 * page and a link that is switched off (held, or in an unknown state) never do. `link` is the campaign link ({ contactId }) of that prospect.
 * `lookup` is publishedLinkLookup(draft): pass it when resolving many prospects; left out, it is built for this one call (and costs nothing when no page is published).
 */
export function publishedPageUrl(draft, link, lookup) {
  const id = String(link?.contactId ?? '');
  if (!id) return '';
  if (!lookup && !anyPublished(draft)) return '';
  return (lookup || publishedLinkLookup(draft)).get(id) || '';
}

/** Set (or clear) the human approval on rows that can be approved: a page exists and it is up to date. A published page keeps its status; a draft becomes 'approved' (or back to 'draft'). */
export function setApproval(draft, ids, on, { now = Date.now() } = {}) {
  const want = new Set(list(ids).map(String));
  const rows = new Map(pageReviewRows(draft).map((r) => [r.id, r]));
  const st = stateOf(draft); let changed = 0;
  for (const id of want) {
    const r = rows.get(id); const page = st.byId[id];
    if (!r || !page || r.needsUpdate || !st.review[id]) continue;
    const next = { ...st.review[id] };
    if (on) next.approvedAt = new Date(now).toISOString(); else delete next.approvedAt;
    st.review[id] = next; changed += 1;
    st.byId[id] = { ...page, status: page.status === 'published' ? 'published' : on ? 'approved' : 'draft' };
  }
  return { personalPages: st, changed };
}

/** After the campaign page was published: the approved rows become 'published'. Rows nobody approved stay as they are (their links stay off and they are never shared). */
export function markPublished(draft) {
  const ok = new Set(pageReviewRows(draft).filter((r) => r.approved).map((r) => r.id));
  const st = stateOf(draft); let published = 0;
  for (const id of ok) { if (st.byId[id]) { st.byId[id] = { ...st.byId[id], status: 'published' }; published += 1; } }
  return { personalPages: st, published };
}

/** What may be shared: the same rows, only the ones a person approved, with their personal link and their own still thumbnail. */
export function shareRows(draft) {
  const byId = new Map(list(draft?.contacts).map((c) => [String(c.id), c]));
  return pageReviewRows(draft).filter((r) => r.shareable && r.pageUrl).map((r) => ({ ...r, contact: byId.get(r.id) || {}, link: r.pageUrl }));
}

const HEAD = ['Prospect', 'Company', 'Personal link', 'Thumbnail URL', 'Status'];
/** CSV of the shareable rows. Email is added only on request; cells that start with = + - @ are neutralised. */
export function shareCsv(rows, { includeEmail = false } = {}) {
  const head = includeEmail ? [...HEAD.slice(0, 2), 'Email', ...HEAD.slice(2)] : HEAD;
  const lines = [head.map(csvCell).join(',')];
  for (const r of list(rows)) lines.push([r.name, r.company, ...(includeEmail ? [r.contact?.email || ''] : []), r.pageUrl, r.thumbnailUrl, r.status].map(csvCell).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

/** "Name: link" per line, for pasting. */
export const copyAllText = (rows) => list(rows).map((r) => `${r.name}: ${r.pageUrl}`).join('\n');

/** The email for one prospect with THEIR page link and thumbnail in it: { to, subject, text, html }. The studio never sends it: the person copies it. */
export function emailDraftFor(draft, row) {
  return emailFor({ email: draft?.email, fallbacks: draft?.fallbacks, contact: row.contact || {}, link: row.pageUrl, thumbnailUrl: row.thumbnailUrl });
}

/** Every shareable prospect's email as plain text (To, Subject, body), one after another. */
export function allEmailsText(draft, rows) {
  return list(rows).map((r) => { const m = emailDraftFor(draft, r); return `To: ${m.to}\nSubject: ${m.subject}\n\n${m.text}\n`; }).join('\n----------------------------------------\n\n');
}

/**
 * The recipient's own page, opened for the page's owner: `?preview=1` makes the page NOT record the visit and refuse form submissions, but only when the signed-in viewer
 * owns the page (the page server decides, never the address). Anyone else who adds it is recorded as usual. The link that is shared never carries it.
 */
export function previewLinkFor(row) {
  const u = String(row?.pageUrl || '');
  return { href: u ? `${u}${u.includes('?') ? '&' : '?'}preview=1` : '', note: 'Opens exactly what this prospect sees. While you are signed in it is not counted as a visit from them; if you are signed out it is.' };
}

/** The summary line above the table. */
export function reviewSummary(rows) {
  const l = list(rows); const n = (f) => l.filter(f).length;
  return { total: l.length, withPage: n((r) => r.pageUrl), approved: n((r) => r.approved), published: n((r) => r.approved && r.pageStatus === 'published'), needsUpdate: n((r) => r.needsUpdate), withThumbnail: n((r) => r.thumbnailPresent) };
}

/**
 * Which personal links must be switched off (revoked) and which switched on again before the campaign page is published. A link is live only when a person ticked its page:
 * every other link that has a page on this campaign page is held (it shows the generic page), a ticked one that was held is restored. `draft.personalPages.held[contactId]`
 * remembers what was already done, so a repeat makes no needless calls.
 * @returns {{ revoke:{id:string,contactId:string}[], restore:{id:string,contactId:string}[], live:number, held:number }}
 */
export function linkPlan(draft, masterPageId) {
  const held = stateOf(draft).held;
  const mine = pageReviewRows(draft).filter((r) => r.contactId && r.pageId === masterPageId);
  const live = mine.filter((r) => r.approved); const off = mine.filter((r) => !r.approved);
  return {
    // 'unknown' (a request got no answer) is switched off again, never trusted
    revoke: off.filter((r) => held[r.contactId] !== true).map((r) => ({ id: r.id, contactId: r.contactId })),
    restore: live.filter((r) => held[r.contactId]).map((r) => ({ id: r.id, contactId: r.contactId })),
    live: live.length, held: off.length,
  };
}

/** The exact words of the Publish confirm: how many personal links go live and how many stay switched off. */
export const publishConfirmText = (plan) => `Publish the campaign page now? ${plan.live} personal link${plan.live === 1 ? '' : 's'} (the pages you ticked) will go live for anyone who has them. ${plan.held} other personal link${plan.held === 1 ? ' with a draft page stays' : 's with a draft page stay'} switched off and show${plan.held === 1 ? 's' : ''} the generic page. Nothing is sent.`;
