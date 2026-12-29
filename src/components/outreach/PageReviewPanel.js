// src/components/outreach/PageReviewPanel.js
//
// Wires the review table (PageReview.js) to the draft and the page server (VO-10 slice C). The only door that can make a prospect's link live is the table's Publish button:
// it switches every link that is not ticked OFF, then publishes the campaign page, then switches the ticked links ON, and only for the pages a person ticked. Nothing here
// runs on its own, sends or mails.
import { createPageMaker } from '../../lib/outreach/personalPage.js';
import { createPageHost } from '../../lib/outreach/personalPageHost.js';
import { holdPersonalLinks, publishMasterPage, pageServerApi } from '../../lib/outreach/personalPagePublish.js';
import { setApproval, markPublished, linkPlan, masterIdOf, cleanPersonalPages, pageReviewRows } from '../../lib/outreach/pageShare.js';
import { renderPageReviewCard } from './PageReview.js';

/**
 * @param {{ getDraft:()=>object, persist:()=>void, rerender:()=>void, ui:{card:Function}, ownerClient:()=>Promise<object>, recOf?:(c:object)=>object|null, profileOf?:(c:object)=>object|null,
 *   download:(name:string,text:string)=>void, tools?:{ hold:Function, publish:Function }|null, host?:Function|null, now?:()=>number }} d
 */
export function createPageReviewPanel({ getDraft, persist, rerender, ui, ownerClient, recOf = (c) => getDraft().research?.[String(c.id)] || null, profileOf = () => null, download, tools = null, host = null, now = Date.now }) {
  const state = { message: null, busy: false, progress: '', showAll: false };
  // Everything that touches the page server is loaded and built on first use, so opening the studio costs nothing.
  let realTools = null; let realHost = null;
  const getTools = async () => {
    if (tools) return tools;
    if (!realTools) {
      const client = await import('../../lib/landingPages/client.js');
      const api = pageServerApi({ setPagePublished: client.setPagePublished, setContactLinkOff: client.setContactLinkOff, ownerClient });
      realTools = { hold: (pageId, input) => holdPersonalLinks(api, pageId, input), publish: (pageId) => publishMasterPage(api, pageId) };
    }
    return realTools;
  };
  const getHost = async () => {
    if (host) return host;
    if (!realHost) realHost = createPageHost({ ownerClient });
    return realHost;
  };
  const reason = () => { const d = getDraft(); return !d.campaign?.links?.length ? 'make the campaign first.' : !masterIdOf(d) ? 'choose a landing page for the campaign first (Landing page card).' : ''; };

  // A personal link is live only when a person ticked its page. This switches the links that are not ticked off (the page server's own revoke) and a ticked one back on (restore),
  // one at a time, and stops at the first failure. { ok:false } means a link that should be off may still be on: the caller must not publish.
  async function holdLinks({ revoke = true, restore = true } = {}) {
    const d = getDraft(); const id = masterIdOf(d); const plan = linkPlan(d, id);
    const off = revoke ? plan.revoke : []; const back = restore ? plan.restore : [];
    if (!off.length && !back.length) return { ok: true, restored: [] };
    let r;
    try { r = await (await getTools()).hold(id, { revoke: off.map((x) => x.contactId), restore: back.map((x) => x.contactId) }); } catch (err) { r = { done: [], failed: [{ message: String(err?.message || 'failed') }] }; }
    const st = cleanPersonalPages(getDraft().personalPages);
    const byContact = new Map(pageReviewRows(getDraft()).map((x) => [x.contactId, x.id]));
    const restored = [];
    for (const x of r?.done || []) {
      if (x.held) st.held[x.contactId] = true; else { delete st.held[x.contactId]; restored.push(x.contactId); }
      // A page whose link was switched off is a draft again; one whose link was switched on is live.
      const pid = byContact.get(x.contactId);
      if (pid && st.byId[pid]) st.byId[pid] = { ...st.byId[pid], status: x.held ? (st.byId[pid].status === 'published' ? 'draft' : st.byId[pid].status) : 'published' };
    }
    getDraft().personalPages = st; persist();
    return r?.failed?.length ? { ok: false, restored, text: `A personal link could not be switched ${off.length && !(r.done || []).length ? 'off' : 'on or off'} (${r.failed[0].message})` } : { ok: true, restored };
  }

  const approve = async (ids, on) => {
    // Publish and Make-drafts are running: a tick changed now could be overtaken by their in-flight link requests, so approval changes wait until they finish.
    if (state.busy) return;
    const d = getDraft();
    const wasLive = new Set(pageReviewRows(d).filter((r) => r.pageStatus === 'published').map((r) => r.id));
    const r = setApproval(d, ids, on, { now: now() });
    d.personalPages = r.personalPages; persist(); rerender();
    // Un-ticking a page whose link is already live switches that link off at once.
    if (!on && r.changed && (ids || []).some((x) => wasLive.has(String(x)))) {
      // Same lock as Publish and Make-drafts: no re-tick or Publish can interleave with the revoke request.
      state.busy = true; rerender();
      try {
        const s = await holdLinks({ restore: false });
        if (!s.ok) { state.message = { ok: false, text: `${s.text}. Its link may still be open.` }; }
      } finally { state.busy = false; rerender(); }
    }
  };

  const publishReason = () => reason() || (pageReviewRows(getDraft()).some((r) => r.approved) ? '' : 'tick a page first.');
  async function publish() {
    if (state.busy || reason()) return;
    state.busy = true; state.message = null; rerender();
    try {
      const id = masterIdOf(getDraft());
      // Fail closed: every link that is not ticked is switched off BEFORE the campaign page is published, and nothing is switched on until the page is.
      const off = await holdLinks({ restore: false });
      if (!off.ok) { state.message = { ok: false, text: `${off.text}, so nothing was published.` }; return; }
      const r = await (await getTools()).publish(id);
      if (!r?.published) { state.message = { ok: false, text: `The page could not be published yet and the ticked links stay off.${r?.blocked?.length ? ` Fix first: ${r.blocked.join('; ')}.` : ' Open it in Video Pages to see why.'}` }; return; }
      const on = await holdLinks({ revoke: false });
      if (!on.ok) { state.message = { ok: false, text: `${on.text}. Press Publish again to finish; ${on.restored.length} ticked link${on.restored.length === 1 ? ' is' : 's are'} live so far.` }; return; }
      const d = getDraft(); const m = markPublished(d); d.personalPages = m.personalPages; persist();
      const p = linkPlan(d, id);
      state.message = { ok: true, text: `Published. ${m.published} ticked page${m.published === 1 ? ' is' : 's are'} live.${p.held ? ` ${p.held} other link${p.held === 1 ? ' stays' : 's stay'} switched off.` : ''} Links you shared before keep working.` };
    } catch (err) { state.message = { ok: false, text: String(err?.message || 'The page could not be published').slice(0, 200) }; } finally { state.busy = false; rerender(); }
  }

  // Makes a draft page for each prospect that has approved facts (or for the ids given), one at a time. Never publishes.
  async function makeFor(ids = null) {
    if (state.busy || reason()) return;
    state.busy = true; state.message = null; state.progress = ''; rerender();
    let made = 0; let skipped = 0; let failed = 0; let firstReason = '';
    try {
      const h = await getHost();
      const maker = createPageMaker({ getDraft, recOf, profileOf: (rec) => { try { return profileOf(rec); } catch { return null; } }, host: () => h, persist, now });
      const want = ids ? new Set(ids.map(String)) : null;
      const contacts = (getDraft().contacts || []).filter((c) => !want || want.has(String(c.id))).slice(0, 500);
      for (let i = 0; i < contacts.length; i += 1) {
        state.progress = `Making page ${i + 1} of ${contacts.length}…`; rerender();
        const r = await maker.make(contacts[i]);
        if (r.ok) made += 1; else { if (r.skipped) skipped += 1; else failed += 1; firstReason = firstReason || r.reason || ''; }
      }
      state.message = { ok: !failed, text: `${made} draft page${made === 1 ? '' : 's'} made${skipped ? `, ${skipped} skipped (no approved facts or another reason)` : ''}${failed ? `, ${failed} failed` : ''}. Their links stay switched off until you tick and publish them.${firstReason && (skipped || failed) ? ` First reason: ${firstReason}` : ''}` };
    } catch (err) { state.message = { ok: false, text: String(err?.message || 'The pages could not be made').slice(0, 200) }; } finally { state.busy = false; state.progress = ''; rerender(); }
  }
  const makeDrafts = () => makeFor(null);
  const makeOne = (id) => makeFor([id]);

  return {
    renderCard: () => renderPageReviewCard({
      box: ui.card('Draft pages: review and share', 'Each prospect gets their own page, made from the facts you approved and their own thumbnail.'),
      draft: getDraft(), available: !reason(), unavailableReason: reason() && `Draft pages are not available: ${reason()}`, publishAvailable: !publishReason(), publishReason: publishReason(),
      message: state.message, busy: state.busy, progress: state.progress, approve, makeDrafts, makeOne, publish, downloadText: download, masterId: masterIdOf(getDraft()),
      showAll: state.showAll, setShowAll: () => { state.showAll = true; rerender(); },
    }),
    approve, publish, makeDrafts, makeOne, state,
  };
}
