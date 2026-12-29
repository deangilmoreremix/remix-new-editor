// src/lib/outreach/personalPage.js
//
// "Create personal page" for ONE prospect (VO-10 slices B hand-over and C). Outreach does not build a second landing page: this module decides WHAT may go on the page (approved facts
// only, read from the research approvals the studio already keeps) and asks a host function to store it as that prospect's variant of the campaign's landing page
// (personalPageHost.js). The page stays a DRAFT: the prospect's personal link is switched off until a person ticks the page and presses Publish. Nothing here publishes, mails,
// fetches or generates anything; the host function is passed in.
//
//   approvedProfileFor(prospect, rec, profile)   the profile shape prospectVariant.js reads, built ONLY from values the user approved or typed
//   planPersonalPage({...})                      { ok, reason, variant, transfer, warnings }; refuses a profile of another business
//   createPersonalPage({...})                    asks the host, returns { ok, page, transfer, warnings, variant } or { ok:false, reason }
//   createPageMaker({...})                       the shared "make this prospect's draft page" action (one at a time) used by the button and the bulk run
import { buildProspectVariant, sameBusiness } from './prospectVariant.js';
import { researchValues } from './research/personalize.js';
import { chosenItem } from './research/selectedItem.js';
import { variantFields } from './research/approvedVars.js';
import { reviewEntryAfterBuild, contentKeyOf, shareImageFor, cleanPersonalPages, masterIdOf } from './pageShare.js';
import { CONTACT_ID_RE } from '../landingPages/ids.js';

const httpsUrl = (v) => (/^https:\/\/[^\s"'<>()\\]+$/i.test(String(v || '')) ? String(v) : '');

/**
 * The approved facts of one prospect in the shape buildProspectVariant reads. Only what researchValues returns is used: values the user approved or typed (business name, product,
 * service, an offer that is still in date). Pictures and the logo need usage rights, which Outreach does not track, so none are passed on. Brand colour, contact details, price,
 * headline, button text and booking / purchase links are passed on ONLY when the user approved (or typed) that exact value as an approved variable (research/approvedVars.js);
 * an unapproved or missing one is absent. `rec` is the prospect's own research record (the approvals store the studio already keeps): nothing of another prospect can reach it.
 */
export function approvedProfileFor(prospect, rec, profile = null, { now = Date.now() } = {}) {
  const v = researchValues(rec, { now }).values;
  const website = httpsUrl(profile?.website) || (rec?.identity ? `https://${rec.identity}` : '');
  // (Research stores a bare typed date as the END of its UTC day and a full timestamp as itself: offerEndFromInput.)
  // The approved END INSTANT is passed on whole (research already ends the offer exactly there). Cutting it to a date would let sanitizeVariant read it as the END of that UTC day and
  // keep the offer on the page for hours after it was approved to stop.
  const ends = rec?.approved?.offerExpiresAt && Number.isFinite(Date.parse(rec.approved.offerExpiresAt)) ? new Date(rec.approved.offerExpiresAt).toISOString() : '';
  return {
    website,
    approvedFields: v.businessname ? ['business.name'] : [],
    business: v.businessname ? { name: { value: v.businessname } } : {},
    brand: {}, assets: [],
    // The product / service the user CHOSE brings the description its own page published. Its picture needs usage rights Outreach does not track, so it is not passed on; its price and
    // buy / booking links stay in scripts, because a page's own buttons belong to the sender.
    services: v.service ? [{ name: v.service, approved: true, ...(chosenItem(rec, 'service')?.description ? { description: chosenItem(rec, 'service').description } : {}) }] : [],
    products: v.product ? [{ name: v.product, approved: true, ...(chosenItem(rec, 'product')?.description ? { description: chosenItem(rec, 'product').description } : {}) }] : [],
    offers: v.offer ? [{ name: v.offer, approved: true, ...(ends ? { endsAt: ends } : {}) }] : [],
    ...(() => { const f = variantFields(rec, { now }); return { approvedVars: f.fields, approvedVarsOmitted: f.omitted }; })(),
  };
}

const hasApproved = (p) => !!(p.approvedFields.length || p.services.length || p.products.length || p.offers.length || Object.keys(p.approvedVars || {}).length);
const REVIEWED = ['approved', 'overridden'];

/**
 * Has the owner approved or typed something for this prospect? RNE keeps the approvals in the prospect's research record (rec.approved, rec.overrides, rec.approved.vars), which is
 * what the research cloud sync stores in outreach_research_approvals / outreach_research_profiles; there is no second store. 'approved' when that record yields an approved or typed
 * business name, product, service, offer or business variable for this prospect, else ''.
 */
export function factsStatusOf(rec, prospect = {}, { now = Date.now() } = {}) {
  return rec && typeof rec === 'object' && hasApproved(approvedProfileFor(prospect, rec, null, { now })) ? 'approved' : '';
}

/** What would go on the page, and whether it may be made at all. `factsStatus` is whether the owner approved this prospect's facts. */
export function planPersonalPage({ prospect, rec = null, profile = null, factsStatus = '', extras = {}, now = Date.now() } = {}) {
  const none = { variant: {}, transfer: { included: [], omitted: [] }, warnings: [] };
  if (!prospect?.id) return { ok: false, reason: 'Unknown prospect', ...none };
  if (!REVIEWED.includes(factsStatus)) return { ok: false, reason: 'Approve this prospect’s business facts in Research first. Only approved facts go on a page.', ...none };
  const approved = approvedProfileFor(prospect, rec, profile, { now });
  if (!hasApproved(approved)) return { ok: false, reason: 'No approved business name, product, service or offer for this prospect yet. Approve or type one in Research.', ...none };
  // A saved or researched profile of another business is never used for this prospect (changed website, wrong match).
  if (!sameBusiness(prospect, approved)) return { ok: false, reason: 'The research profile belongs to a different business than this prospect. Research it again.', ...none };
  const built = buildProspectVariant(prospect, approved, { ...extras, now });
  return { ok: built.ok, ...(built.ok ? {} : { reason: built.reason }), variant: built.variant, transfer: built.transfer, warnings: built.warnings, ...(built.bookingUrl ? { bookingUrl: built.bookingUrl } : {}) };
}

/**
 * @param {{ prospect:object, rec?:object, profile?:object|null, factsStatus:string, host:Function|null, masterPageId:string, contactId:string, hold?:boolean,
 *   extras?:{ thumbnail?:string, bookingUrl?:string, ctaLabel?:string, video?:string, personalImage?:string }, now?:number }} i
 * @returns {Promise<{ok:true, page:object, transfer:object, warnings:string[], variant:object}|{ok:false, reason:string, held?:boolean}>}
 */
export async function createPersonalPage({ prospect, rec = null, profile = null, factsStatus = '', host = null, masterPageId = '', contactId = '', hold = true, extras = {}, now = Date.now() } = {}) {
  if (typeof host !== 'function') return { ok: false, reason: 'Personal pages need the Video Pages tools of the app, which are not available here.', skipped: true };
  if (!masterPageId) return { ok: false, reason: 'Choose a landing page and make the campaign first: a personal page is that page with this prospect’s own details.', skipped: true };
  if (!CONTACT_ID_RE.test(String(contactId || ''))) return { ok: false, reason: 'This prospect has no usable personal link yet (make the campaign again).', skipped: true };
  const plan = planPersonalPage({ prospect, rec, profile, factsStatus, extras, now });
  if (!plan.ok) return { ok: false, reason: plan.reason, skipped: true };
  let out;
  try {
    out = await host({
      masterPageId, contactId, hold: hold !== false,
      contact: { firstname: prospect.firstName || '', lastname: prospect.lastName || '', company: prospect.company || '', role: prospect.jobTitle || '' },
      variant: plan.variant,
    });
  } catch (err) { return { ok: false, reason: String(err?.message || 'The page could not be made').slice(0, 200), held: err?.held === true || err?.held === 'unknown' ? err.held : false }; }
  // Whatever the host says, the page is a draft: it goes live only through the review table's Publish button.
  const url = httpsUrl(out?.url);
  if (!url || String(out?.pageId || '') !== masterPageId || String(out?.contactId || '') !== contactId) return { ok: false, reason: 'The page tool returned an unusable link', held: out?.held === true };
  return { ok: true, page: { pageId: masterPageId, contactId, url, updatedAt: new Date(now).toISOString() }, held: out?.held === true, transfer: plan.transfer, warnings: plan.warnings, variant: plan.variant };
}

const NEVER_COPY = new Set(['c', 'preview', 'consent', 'embed']);
/**
 * The personal page address plus the player parameters (name, company, website background...) the campaign's own link for this prospect already carries: the embedded player gets
 * its personalization from the address, so a personal page link without them would show the generic text and background. The contact id is the page host's own; the flags that
 * switch off recording or submitting (`preview`, `consent`, `embed`) are never copied.
 */
export function withCampaignParams(url, campaignLink) {
  try {
    const out = new URL(url); const from = new URL(String(campaignLink || ''));
    if (from.pathname !== out.pathname) return url;
    for (const [k, v] of from.searchParams) if (!NEVER_COPY.has(k) && /^[A-Za-z][A-Za-z0-9]{0,40}$/.test(k) && v && v.length <= 2048 && !out.searchParams.has(k)) out.searchParams.set(k, v);
    const s = out.toString();
    return s.length <= 2048 ? s : url;
  } catch { return url; }
}

/**
 * One shared "make this prospect's draft page" action for the per-prospect button and the bulk run. Calls are queued one after another, so two prospects never write at once.
 * The page is made as a DRAFT: the prospect's link is switched off first (unless the page is made again with exactly what a person already ticked), then the variant is stored.
 * @param {{ getDraft:()=>object, recOf:(c:object)=>object|null, profileOf:(rec:object|null)=>object|null, factsStatusOf?:(c:object)=>string, host:()=>Function|null, persist?:()=>void, now?:()=>number }} d
 * @returns {{ make:(contact:object)=>Promise<object> }}
 */
export function createPageMaker({ getDraft, recOf, profileOf, factsStatusOf: statusOf = null, host, persist = () => {}, now = Date.now, isCurrent = () => true }) {
  let chain = Promise.resolve();
  const run = async (contact) => {
    const draft = getDraft();
    const id = String(contact.id);
    const rec = recOf(contact); let profile; try { profile = profileOf(rec); } catch { profile = null; }
    const master = masterIdOf(draft);
    // THIS prospect's own link and thumbnail (matched by contact id; a still, never an animated GIF): their page's poster and link preview.
    const link = (draft.campaign?.links || []).find((l) => String(l.contactId) === id);
    const thumbnail = shareImageFor(link);
    const contactId = String(link?.contactId || '');
    const extras = { personalImage: draft.hostImages?.[id]?.images?.[0] || '', thumbnail, bookingUrl: draft.cta?.url || '', ctaLabel: draft.cta?.label || '' };
    const st = cleanPersonalPages(draft.personalPages);
    // Would this exact page already be ticked? Then updating it changes nothing a person looked at, and its link need not be switched off.
    const plan = planPersonalPage({ prospect: contact, rec, profile, factsStatus: (statusOf || ((c) => factsStatusOf(recOf(c), c, { now: now() })))(contact), extras, now: now() });
    const next = plan.ok ? reviewEntryAfterBuild(st.review[id], { transfer: plan.transfer, thumbnailUrl: plan.variant.poster || '', contentKey: contentKeyOf({ variant: plan.variant, bookingUrl: plan.bookingUrl || extras.bookingUrl || '', ctaLabel: extras.ctaLabel || '', personalImage: extras.personalImage || '' }), now: now() }) : null;
    const prior = st.byId[id];
    const keepsApproval = !!next?.approvedAt && !!prior && prior.pageId === master && prior.contactId === contactId;
    const done = await createPersonalPage({
      prospect: contact, rec, profile, factsStatus: (statusOf || ((c) => factsStatusOf(recOf(c), c, { now: now() })))(contact), host: host(),
      masterPageId: master, contactId, hold: !keepsApproval, extras, now: now(),
    });
    // The campaign may have been switched while the request ran (the draft object is refilled in place): the page server already stored this prospect's page for ITS campaign, but nothing is written into the other one.
    if (!isCurrent()) return done;
    const after = cleanPersonalPages(getDraft().personalPages);
    if (!done.ok) {
      // The link was switched off before the failure: it stays off, and what a person ticked no longer matches the page.
      if (done.held && contactId) { after.held[contactId] = done.held === 'unknown' ? 'unknown' : true; if (after.byId[id]) after.byId[id] = { ...after.byId[id], status: 'draft' }; if (after.review[id]) { const { approvedAt: _a, ...r } = after.review[id]; void _a; after.review[id] = r; } getDraft().personalPages = after; persist(); }
      return done;
    }
    after.masterPageId = master;
    after.byId[id] = { ...done.page, url: withCampaignParams(done.page.url, link?.pageLink), status: keepsApproval ? (prior.status === 'published' ? 'published' : 'approved') : 'draft' };
    after.review[id] = next;
    if (!keepsApproval) after.held[contactId] = true;
    getDraft().personalPages = after;
    persist();
    return done;
  };
  return { make: (contact) => { const next = chain.then(() => run(contact), () => run(contact)); chain = next.catch(() => {}); return next; } };
}
