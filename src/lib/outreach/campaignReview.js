// src/lib/outreach/campaignReview.js
//
// Campaign tiers and the campaign-wide review for bulk personalization. Pure functions, no network, nothing paid, nothing sent or published.
//
//   1. Tiers (30 / 100 / 250 / 500): which tier the current contact list falls in, and a plain safety plan built from limits that already
//      exist in this code (the contact cap, the research batch sizes and parallel crawls, the browser's profile cap, the lip-sync parallel
//      limit, the thumbnail size cap, the free-space threshold) plus what the browser says about itself. Above the supported size it says
//      so and splits the list into batches; it never drops a contact.
//   2. A review table: every prospect with its readiness (approved profile, script, thumbnail, video fields, page link, message), with the
//      reasons. A decision (approved / needs an asset / a waived check) is stored INSIDE the prospect's research record (`record.review`),
//      so it travels through the existing approval store: draft.research, the IndexedDB backup and src/lib/outreach/research/cloudSync.js
//      (outreach_research_approvals, revision-checked). Nothing here has a store of its own.
//   3. An export of the APPROVED rows only: a CSV of links and media references and a ZIP pack around it.
//   4. A mapping check that every output belongs to the contact it is filed under.
import { tokensIn, MAX_CONTACTS, CONTACT_FIELDS, mergeContacts } from './draft.js';
import { readiness } from './research/personalize.js';
import { prepareDrafts } from './research/messages.js';
import { BATCH_TARGETS, ENABLED_BATCH, QUICK_BATCH } from './research/state.js';
import { MAX_PARALLEL } from './research/runner.js';
import { MAX_ENTRIES, MAX_BYTES } from './research/store.js';
import { stable } from './research/cloudSync.js';
import { csvCell } from './research/review.js';
import { failedProspects } from './prospectRetry.js';
import { CONCURRENCY as LIPSYNC_PARALLEL } from './lipsync.js';
import { GIF_MAX_BYTES } from './thumbnail.js';
import { publishedPageUrl, publishedLinkLookup } from './pageShare.js';
import { MIN_FREE_BYTES } from './preflight.js';

const MB = 1048576;
export const CAMPAIGN_TIERS = BATCH_TARGETS;            // [30, 100, 250, 500]
export const CAMPAIGN_LIMIT = MAX_CONTACTS;             // 500: draft.js
/** The saved draft lives in localStorage; browsers commonly allow about 5 MB there. A conservative planning figure, not a measurement. */
export const DRAFT_BUDGET_BYTES = 5 * MB;
/** The largest campaign the 300-contact real-browser scale run (tests/e2e/outreach-scale/outreach-scale.spec.js) has covered. */
export const LARGEST_RUN = 300;

// ---------------------------------------------------------------- 1. tiers

/** @returns {{ count:number, tier:number|null, over:boolean, overBy:number, headroom:number, empty:boolean }} */
export function tierFor(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  const tier = CAMPAIGN_TIERS.find((t) => n <= t) ?? null;
  return { count: n, tier: n === 0 ? null : tier, over: n > CAMPAIGN_LIMIT, overBy: Math.max(0, n - CAMPAIGN_LIMIT), headroom: tier ? tier - n : 0, empty: n === 0 };
}

/** What each tier rests on. Honest about what was run: nothing above the largest run was run end to end. */
export function tierEvidence(tier) {
  if (!CAMPAIGN_TIERS.includes(tier)) return '';
  if (tier <= LARGEST_RUN) return `Smaller than the ${LARGEST_RUN}-contact run of the real-browser scale test (stand-in services, nothing paid).`;
  return `Larger than the biggest real-browser run (${LARGEST_RUN} contacts). ${tier} is the limit in the code and has not been run end to end.`;
}

/** Cut a list into campaigns of at most `size`, in order. Every contact lands in exactly one batch: nothing is dropped. */
export function splitIntoBatches(contacts, size = CAMPAIGN_LIMIT) {
  const list = Array.isArray(contacts) ? contacts : [];
  const step = Math.max(1, Math.min(CAMPAIGN_LIMIT, Math.floor(Number(size) || CAMPAIGN_LIMIT)));
  const out = [];
  for (let i = 0; i < list.length; i += step) {
    const part = list.slice(i, i + step);
    out.push({ index: out.length + 1, from: i + 1, to: i + part.length, size: part.length, ids: part.map((c) => String(c.id)), contacts: part });
  }
  return out;
}

/**
 * Add contacts up to the cap WITHOUT losing any: duplicates are counted as duplicates, and what does not fit is returned in `overflow`
 * (in order) so the caller can offer it as the next batch.
 */
export function planAddContacts(existing, incoming, cap = CAMPAIGN_LIMIT) {
  const have = Array.isArray(existing) ? existing : [];
  const merged = mergeContacts(have, Array.isArray(incoming) ? incoming : []);
  const fresh = merged.slice(have.length);
  const room = Math.max(0, cap - have.length);
  const accepted = fresh.slice(0, room);
  return {
    contacts: [...have, ...accepted], added: accepted.length,
    duplicates: (Array.isArray(incoming) ? incoming.length : 0) - fresh.length,
    overflow: fresh.slice(room), cap,
  };
}

/** The contacts that did not fit, as CSV text (the same columns the contact list exports). */
export function contactsCsv(contacts) {
  const head = CONTACT_FIELDS.map(([f]) => f).join(',');
  return [head, ...(contacts || []).map((c) => CONTACT_FIELDS.map(([f]) => csvCell(c?.[f] ?? '')).join(','))].join('\r\n') + '\r\n';
}

const bytesOf = (v) => { try { const s = JSON.stringify(v ?? null); return typeof TextEncoder === 'function' ? new TextEncoder().encode(s).length : s.length; } catch { return 0; } };

/** What the saved draft weighs now, and per contact (contacts, research, pages and links: the parts that grow with the list). */
export function measureDraft(draft) {
  const n = Math.max(1, (draft?.contacts || []).length);
  const grows = bytesOf(draft?.contacts) + bytesOf(draft?.research) + bytesOf(draft?.prospectPages) + bytesOf(draft?.campaign?.links) + bytesOf(draft?.siteShots);
  return { totalBytes: bytesOf(draft), perContactBytes: Math.round(grows / n), growingBytes: grows };
}

/** Distinct greetings after the names are filled in (repeated ones are voiced once; draft.js voiceFromCache). */
const distinct = (list) => new Set(list).size;

/**
 * A plain safety plan for the current list. Each item is one fact with its source; nothing is invented.
 * @param {{ count:number, sites?:number, greetings?:number, personal?:boolean, lipsync?:boolean, depth?:string,
 *           measured?:{ totalBytes:number, perContactBytes:number }|null,
 *           storage?:{ quota:number, usage:number }|null, device?:{ memoryGb?:number, cores?:number }|null }} o
 * @returns {{ tier:object, status:'ok'|'warn'|'over', items:{id:string,label:string,value:string,status:'ok'|'warn'|'over'|'info',note:string,source:string}[], batches:object[], recommendedBatch:number|null, evidence:string }}
 */
export function safetyPlan({ count, sites = 0, greetings = 0, personal = true, lipsync = false, depth = 'quick', measured = null, storage = null, device = null } = {}) {
  const t = tierFor(count);
  const items = [];
  const add = (id, label, value, status, note, source) => items.push({ id, label, value, status, note, source });
  const size = t.tier || CAMPAIGN_LIMIT;

  add('size', 'Contacts in this campaign', `${t.count} of ${CAMPAIGN_LIMIT}`,
    t.over ? 'over' : 'ok',
    t.over ? `${t.overBy} more than one campaign can hold. Nothing is dropped: split the list into batches (below) and run them one after another.`
      : t.empty ? 'Add contacts to see the plan.' : `Tier ${t.tier} (${t.headroom} spare). ${tierEvidence(t.tier)}`,
    'MAX_CONTACTS in src/lib/outreach/draft.js');

  const batchLimit = depth === 'quick' ? QUICK_BATCH : ENABLED_BATCH;
  if (sites > 0) {
    const rounds = Math.ceil(sites / batchLimit);
    add('reads', 'Websites to read', `${sites}`, rounds > 1 ? 'info' : 'ok',
      `${depth === 'quick' ? 'Quick' : 'Deep or Complete'} scans take up to ${batchLimit} new websites per run, ${MAX_PARALLEL} at a time${rounds > 1 ? `, so ${sites} websites take ${rounds} runs` : ''}. Contacts at one business share one read.`,
      'QUICK_BATCH / ENABLED_BATCH / MAX_PARALLEL in research/state.js and runner.js');
    add('profiles', 'Business profiles kept on this device', `${Math.min(sites, MAX_ENTRIES)} of ${MAX_ENTRIES}`, sites > MAX_ENTRIES ? 'warn' : 'ok',
      sites > MAX_ENTRIES
        ? `This browser keeps up to ${MAX_ENTRIES} business profiles (fewer if they are very large), and this campaign’s own are dropped last. With ${sites} businesses some are dropped from the browser copy; those prospects show “Needs research again” until you read them again. What you approved stays on each prospect (and in your account when you are signed in).`
        : `Every business profile fits the ${MAX_ENTRIES}-profile limit. The store also has a size limit of about ${Math.round(MAX_BYTES / 1e6 * 10) / 10} MB; with very large profiles that can be reached first, and those prospects then show “Needs research again”.`,
      'MAX_ENTRIES in research/store.js');
  }
  if (personal && greetings > 0) {
    add('voice', 'Voiced greetings (paid)', `${greetings}`, 'info', `One paid speech request per different greeting (repeated greetings are voiced once). It asks before spending.`, 'voiceFromCache in draft.js');
    if (lipsync) add('lipsync', 'Lip-synced greetings (paid)', `${greetings}`, 'info',
      `Up to ${greetings} paid lip-sync requests, ${LIPSYNC_PARALLEL} at a time. The studio’s own estimate is about a minute each, so roughly ${Math.ceil(greetings / LIPSYNC_PARALLEL)} minutes.`, 'CONCURRENCY in lipsync.js');
  }
  add('thumbs', 'Thumbnails', `${t.count} animated + still`, 'info',
    `Each animated thumbnail is capped at ${(GIF_MAX_BYTES / MB).toFixed(1)} MB, so at most about ${Math.ceil((t.count * GIF_MAX_BYTES) / MB)} MB of animated thumbnails are uploaded for ${t.count} contacts (usually far less).`, 'GIF_MAX_BYTES in thumbnail.js');

  if (measured?.perContactBytes > 0) {
    const projected = measured.totalBytes + measured.perContactBytes * Math.max(0, size - t.count);
    add('draft', 'Saved draft in this browser', `${(measured.totalBytes / 1024).toFixed(0)} KB now, about ${(projected / 1024).toFixed(0)} KB at ${size} contacts`,
      projected > DRAFT_BUDGET_BYTES ? 'warn' : 'ok',
      projected > DRAFT_BUDGET_BYTES
        ? `That is over a conservative ${DRAFT_BUDGET_BYTES / MB} MB browser limit for the saved draft. The IndexedDB backup holds more, but run this size in smaller batches.`
        : `Measured from this draft (${measured.perContactBytes} bytes per contact). Within a conservative ${DRAFT_BUDGET_BYTES / MB} MB.`,
      'measured from this draft');
  }
  if (storage && storage.quota > 0) {
    const free = Math.max(0, storage.quota - (storage.usage || 0));
    add('space', 'Free space for this site', `${Math.round(free / MB)} MB`, free < MIN_FREE_BYTES ? 'warn' : 'ok',
      free < MIN_FREE_BYTES ? `Less than ${MIN_FREE_BYTES / MB} MB is free for this site, so saved copies may fail. Free some space or run smaller batches.` : `More than the ${MIN_FREE_BYTES / MB} MB the studio asks for before recording.`,
      'navigator.storage.estimate(); MIN_FREE_BYTES in preflight.js');
  } else add('space', 'Free space for this site', 'unknown', 'info', 'This browser does not say how much space is free.', 'navigator.storage.estimate()');
  const low = device && ((device.memoryGb > 0 && device.memoryGb <= 2) || (device.cores > 0 && device.cores <= 2));
  if (device && (device.memoryGb > 0 || device.cores > 0)) {
    add('device', 'This device', [device.memoryGb > 0 ? `about ${device.memoryGb} GB memory` : '', device.cores > 0 ? `${device.cores} cores` : ''].filter(Boolean).join(', '), low ? 'warn' : 'ok',
      low ? 'A small device (the same rule that suggests the Light preset). Prefer batches of 100 or fewer.' : 'Nothing here suggests a limit.', 'navigator.deviceMemory / hardwareConcurrency; perfPresets.js');
  }

  const status = t.over ? 'over' : items.some((i) => i.status === 'warn') ? 'warn' : 'ok';
  const recommendedBatch = t.over ? CAMPAIGN_LIMIT : low && t.count > 100 ? 100 : null;
  return { tier: t, status, items, batches: t.over || recommendedBatch ? splitIntoBatches(Array.from({ length: t.count }, (_, i) => ({ id: i })), recommendedBatch || CAMPAIGN_LIMIT).map(({ contacts, ...b }) => b) : [], recommendedBatch, evidence: tierEvidence(t.tier) };
}

/** Facts about this browser, for safetyPlan (every one may be missing). */
export async function lookupDevice(env = globalThis) {
  const nav = env.navigator || {};
  let storage = null;
  try { const e = await nav.storage.estimate(); if (e && e.quota > 0) storage = { quota: e.quota, usage: e.usage || 0 }; } catch { /* unavailable */ }
  return { storage, device: { memoryGb: Number(nav.deviceMemory) || 0, cores: Number(nav.hardwareConcurrency) || 0 } };
}

/** Inputs for safetyPlan from the draft: distinct websites and distinct greetings. */
export function planInputs(draft, { siteOf = (c) => String(c?.website || '').trim().toLowerCase(), greetingOf = null } = {}) {
  const contacts = draft?.contacts || [];
  const personal = draft?.kind !== 'same' && tokensIn(draft?.greeting).length > 0;
  return {
    count: contacts.length, sites: distinct(contacts.map(siteOf).filter(Boolean)),
    greetings: personal && greetingOf ? distinct(contacts.map(greetingOf)) : 0, personal, lipsync: !!draft?.voice?.lipsync,
    measured: measureDraft(draft),
  };
}

// ---------------------------------------------------------------- 2. the review

export const CHECKS = Object.freeze([
  ['profile', 'Approved profile'], ['script', 'Script'], ['thumbnail', 'Thumbnail'], ['video', 'Video fields'], ['page', 'Page link'], ['message', 'Message'],
]);
/** Checks a person may waive for one prospect (with a note). The profile and a failure are never waived: retry the work or flag it as needing an asset. */
export const WAIVABLE = Object.freeze(['script', 'thumbnail', 'video', 'page', 'message']);
/** Research statuses the account sync stores (cloudSync.js TERMINAL): an approval on any other status stays on this device. */
const SYNCED = new Set(['complete', 'partial']);

const present = (v) => (Array.isArray(v) ? v.length > 0 : v && typeof v === 'object' ? Object.keys(v).length > 0 : String(v ?? '').trim() !== '');
const hasApproved = (rec) => Object.entries(rec?.approved || {}).some(([k, v]) => k !== 'approvedAt' && present(v)) || Object.values(rec?.overrides || {}).some(present);
const nameOf = (c) => [c?.firstName, c?.lastName].filter(Boolean).join(' ').trim() || String(c?.email || c?.company || c?.id || '');

function fnv(text) { let h = 0x811c9dc5; for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); }

/** The address a prospect is sent: their own live page when there is one, else their PUBLISHED personal landing page (approved and live, never a draft or held one), else the page link, else the personal video link. */
/** `published` is publishedLinkLookup(draft), built once per batch by callers that loop over every prospect (buildReview does). */
export const linkOfProspect = (draft, link, published) => draft?.prospectPages?.[String(link?.contactId)]?.link || publishedPageUrl(draft, link, published) || link?.pageLink || link?.link || '';

/**
 * One row per contact, in the contact list's order.
 * @param {object} draft  the Outreach draft (contacts, research, prospectPages, campaign.links, greeting/header/message, email, siteShots)
 * @param {{ now?:number, scriptText?:string, requirePage?:boolean }} [o]
 */
export function buildReview(draft, { now = Date.now(), scriptText = null, requirePage = null } = {}) {
  const contacts = draft?.contacts || [];
  const research = draft?.research || {};
  const pages = draft?.prospectPages || {};
  const links = new Map((draft?.campaign?.links || []).map((l) => [String(l.contactId), l]));
  const published = publishedLinkLookup(draft);   // every prospect's published personal link, resolved once for this whole review
  const text = scriptText ?? [draft?.greeting, draft?.header, draft?.message].filter(Boolean).join(' ');
  const needPage = requirePage ?? !!(draft?.campaign?.page || Object.keys(pages).length);
  const failures = new Map(failedProspects(draft).map((f) => [f.contactId, f]));
  const mail = new Map(prepareDrafts({ draft, linkFor: (c) => linkOfProspect(draft, links.get(String(c.id)), published) }).map((r) => [r.contactId, r]));
  const personal = draft?.kind !== 'same' && tokensIn(draft?.greeting).length > 0;
  const website = draft?.background?.mode === 'website';

  const rows = contacts.map((c) => {
    const id = String(c.id);
    const rec = research[id];
    const l = links.get(id);
    const checks = {};
    const set = (key, state, why = '') => { checks[key] = { state, why }; };

    // profile
    if (!rec) set('profile', 'missing', 'Not researched yet');
    else if (rec.status === 'failed' || rec.status === 'blocked') set('profile', 'failed', String(rec.error || (rec.status === 'blocked' ? 'This prospect cannot be researched' : 'The research failed')));
    else if (!SYNCED.has(rec.status)) set('profile', 'missing', `Research is ${rec.status === 'cancelled' ? 'stopped' : 'not finished'}`);
    else if (!hasApproved(rec)) set('profile', 'missing', 'Nothing from the scan has been approved or typed in');
    else set('profile', 'ok');

    // script (the greeting, header and message with this prospect's details)
    const r = readiness(text, c, rec, { now });
    if (r.complete) set('script', 'ok'); else set('script', 'missing', r.missing.map((m) => `${m.field}: ${m.why}`).join('; '));

    // thumbnail
    if (!draft?.campaign) set('thumbnail', 'missing', 'The campaign is not generated yet');
    else if (!l) set('thumbnail', 'missing', 'No link for this contact yet (generate again)');
    else if (!l.thumbnailUrl || !l.stillUrl) set('thumbnail', 'missing', 'No thumbnail was made');
    else set('thumbnail', 'ok');

    // personalized video fields
    const failed = failures.get(id);
    if (!l) set('video', 'missing', draft?.campaign ? 'No link for this contact yet (generate again)' : 'The campaign is not generated yet');
    else if (failed) set('video', 'failed', failed.reasons.join('; '));
    else if (personal && !l.voiced) set('video', 'missing', 'The greeting was not voiced');
    else if (website && l.site === 'fallback') set('video', 'missing', 'Shows the fallback website (none of their own was captured)');
    else set('video', 'ok');

    // page link
    if (!needPage) set('page', 'na');
    else {
      const entry = pages[id];
      if (entry && !entry.published) set('page', 'missing', 'Their page is still a draft');
      else if (linkOfProspect(draft, l, published) && (entry?.link || l?.pageLink)) set('page', 'ok');
      else set('page', 'missing', 'No page link yet');
    }

    // message
    const m = mail.get(id);
    if (m && m.ready) set('message', 'ok'); else set('message', 'missing', (m?.problems || ['no message']).join(', '));

    // a person's waiver turns a MISSING check into a waived one (never a failed one, never the profile)
    const waived = rec?.review?.waived || {};
    for (const key of WAIVABLE) if (checks[key].state === 'missing' && waived[key]) checks[key] = { state: 'waived', why: String(waived[key].note || waived[key]) };

    const states = Object.values(checks).map((x) => x.state);
    const base = states.includes('failed') ? 'failed' : states.includes('missing') ? 'missing' : 'ready';
    const missingKeys = CHECKS.map(([k]) => k).filter((k) => checks[k].state === 'missing');
    const failedKeys = CHECKS.map(([k]) => k).filter((k) => checks[k].state === 'failed');

    // The fingerprint: what the person looked at when approving. Anything that changes it makes the approval stale.
    const fingerprint = fnv(stable({
      name: nameOf(c), email: c.email || '', company: c.company || '', website: c.website || '',
      checks: Object.fromEntries(CHECKS.map(([k]) => [k, checks[k].state])),
      link: l?.link || '', pageLink: linkOfProspect(draft, l, published), thumb: l?.thumbnailUrl || '', still: l?.stillUrl || '',
      approved: rec?.approved ? { ...rec.approved, approvedAt: undefined } : null, overrides: rec?.overrides || null, waived: Object.keys(waived).sort(),
      message: m ? [m.subject, m.text] : null,
    }));
    const dec = rec?.review || null;
    let status = base;
    if (dec?.decision === 'needs-asset') status = 'needs-asset';
    else if (dec?.decision === 'approved') status = dec.fp === fingerprint && base === 'ready' ? 'approved' : 'changed';

    return {
      id, name: nameOf(c), company: String(c.company || ''), email: String(c.email || ''), website: String(c.website || ''),
      status, base, checks, missingKeys, failedKeys, fingerprint, waivedKeys: Object.keys(waived).filter((k) => checks[k]?.state === 'waived'),
      decision: dec, hasRecord: !!rec, synced: !!rec && SYNCED.has(rec.status),
      link: l?.link || '', pageLink: linkOfProspect(draft, l, published), thumbnailUrl: l?.thumbnailUrl || '', stillUrl: l?.stillUrl || '',
      reasons: CHECKS.map(([k]) => checks[k]).filter((x) => x.why && x.state !== 'ok').map((x) => x.why),
    };
  });

  const counts = { total: rows.length, ready: 0, missing: 0, failed: 0, approved: 0, 'needs-asset': 0, changed: 0 };
  for (const r of rows) counts[r.status] += 1;
  const byCheck = Object.fromEntries(CHECKS.map(([k]) => [k, rows.filter((r) => r.missingKeys.includes(k)).length]));
  return { rows, counts, byCheck, requirePage: needPage };
}

export const FILTERS = Object.freeze([
  ['all', 'All'], ['ready', 'Ready'], ['missing', 'Missing something'], ['failed', 'Failed'], ['approved', 'Approved'], ['needs-asset', 'Needs an asset'], ['changed', 'Changed since approved'],
]);

/** Rows for a filter. `missing:<check>` shows only the prospects missing that one thing (for example `missing:thumbnail`). */
export function filterRows(rows, filter = 'all') {
  const f = String(filter || 'all');
  if (f === 'all') return rows;
  if (f.startsWith('missing:')) { const k = f.slice(8); return rows.filter((r) => r.missingKeys.includes(k)); }
  return rows.filter((r) => r.status === f);
}

// ---------------------------------------------------------------- decisions (stored inside the research record)

const put = (research, id, rec) => ({ ...(research || {}), [String(id)]: rec });
const refuse = (research, reason) => ({ research, ok: false, reason });
const stamp = (now) => (typeof now === 'string' ? now : new Date(now ?? Date.now()).toISOString());

/** Approve one prospect. Only a row that is ready (every check ok, na or waived) can be approved. */
export function approveRow(research, row, { now = Date.now() } = {}) {
  const rec = research?.[row?.id];
  if (!rec) return refuse(research, 'Research this prospect first: an approval is kept with their research.');
  if (row.status === 'approved') return { research, ok: true, reason: '', unchanged: true };
  if (row.base !== 'ready') return refuse(research, row.base === 'failed' ? 'This prospect failed: retry it first.' : 'Something is still missing for this prospect.');
  return { research: put(research, row.id, { ...rec, review: { ...(rec.review || {}), decision: 'approved', fp: row.fingerprint, at: stamp(now), note: '' } }), ok: true, reason: '', synced: row.synced };
}

/** Approve every row that is ready right now (not the ones changed since an earlier approval: those need a look). */
export function approveAllReady(research, rows, { now = Date.now() } = {}) {
  let out = research; const approved = [];
  for (const r of rows || []) {
    if (r.status !== 'ready') continue;
    const res = approveRow(out, r, { now });
    if (res.ok && !res.unchanged) { out = res.research; approved.push(r.id); }
  }
  return { research: out, approved };
}

/** Flag a prospect as needing an asset (a logo, a picture, a thumbnail ...). It stays out of the export until fixed and approved. */
export function flagNeedsAsset(research, id, { assets = [], note = '' } = {}, { now = Date.now() } = {}) {
  const rec = research?.[String(id)];
  if (!rec) return refuse(research, 'There is no research record for this prospect to attach the exception to.');
  const list = [...new Set((assets || []).map((a) => String(a).trim()).filter(Boolean))].slice(0, 10);
  return { research: put(research, id, { ...rec, review: { ...(rec.review || {}), decision: 'needs-asset', assets: list, note: String(note || '').slice(0, 300), at: stamp(now) } }), ok: true, reason: '', synced: SYNCED.has(rec.status) };
}

/** Waive one MISSING check for one prospect, with a note (an individual override). */
export function setWaiver(research, id, check, note, { now = Date.now() } = {}) {
  const rec = research?.[String(id)];
  if (!rec) return refuse(research, 'Research this prospect first.');
  if (!WAIVABLE.includes(check)) return refuse(research, 'That check cannot be waived.');
  const text = String(note || '').trim().slice(0, 300);
  if (!text) return refuse(research, 'Say why in a few words.');
  const review = { ...(rec.review || {}) };
  review.waived = { ...(review.waived || {}), [check]: { note: text, at: stamp(now) } };
  delete review.decision; delete review.fp; // a changed waiver needs a fresh approval
  return { research: put(research, id, { ...rec, review }), ok: true, reason: '', synced: SYNCED.has(rec.status) };
}
export function clearWaiver(research, id, check) {
  const rec = research?.[String(id)]; const review = rec?.review;
  if (!review?.waived?.[check]) return { research, ok: false, reason: 'There is no waiver to remove.' };
  const waived = { ...review.waived }; delete waived[check];
  const next = { ...review, waived }; delete next.decision; delete next.fp;
  return { research: put(research, id, { ...rec, review: next }), ok: true, reason: '' };
}
/** Undo an approval or an exception (waivers stay). */
export function clearDecision(research, id) {
  const rec = research?.[String(id)]; if (!rec?.review?.decision) return { research, ok: false, reason: 'Nothing to undo.' };
  const { decision, fp, at, note, assets, ...rest } = rec.review; void decision; void fp; void at; void note; void assets;
  return { research: put(research, id, { ...rec, review: rest }), ok: true, reason: '' };
}

// ---------------------------------------------------------------- 3. export (approved rows only)

export const approvedRows = (review) => (review?.rows || []).filter((r) => r.status === 'approved');

const HEAD = ['Contact ID', 'First name', 'Last name', 'Company', 'Email', 'Video link', 'Page link', 'Thumbnail (animated) URL', 'Thumbnail (still) URL', 'Background capture URL', 'Waived checks', 'Approved at'];

/** @returns {string[][]} the rows of the export, header first; only approved rows. */
export function exportTable(draft, review) {
  const byId = new Map((draft?.contacts || []).map((c) => [String(c.id), c]));
  const shots = draft?.siteShots || {};
  const out = [HEAD];
  for (const r of approvedRows(review)) {
    const c = byId.get(r.id) || {};
    const link = (draft?.campaign?.links || []).find((l) => String(l.contactId) === r.id);
    let shot = '';
    try { shot = link?.link ? new URL(link.link).searchParams.get('websiteShotUrl') || '' : ''; } catch { shot = ''; }
    out.push([r.id, c.firstName || '', c.lastName || '', c.company || '', c.email || '', r.link, r.pageLink && r.pageLink !== r.link ? r.pageLink : '', r.thumbnailUrl, r.stillUrl, shot || (c.website && shots[c.website]) || '',
      r.waivedKeys.join('; '), r.decision?.at || '']);
  }
  return out;
}

export function exportCsv(draft, review) {
  return exportTable(draft, review).map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** The files of the ZIP pack: links as CSV, the same references as JSON, and a plain README. References only: no media is downloaded or copied. */
export function exportFiles(draft, review, { now = Date.now() } = {}) {
  const table = exportTable(draft, review);
  const [head, ...body] = table;
  const items = body.map((row) => Object.fromEntries(head.map((h, i) => [h, row[i]])));
  const total = review?.rows?.length || 0;
  return [
    { name: 'approved-links.csv', data: exportCsv(draft, review) },
    { name: 'media-references.json', data: `${JSON.stringify({ campaign: draft?.name || '', exportedAt: stamp(now), approved: items.length, of: total, prospects: items }, null, 2)}\n` },
    { name: 'README.txt', data: [
      `${draft?.name || 'Campaign'}: approved prospects`,
      `${items.length} of ${total} prospects were approved when this was made. Only approved prospects are listed.`,
      'The files hold links and web addresses of pictures. No media is copied into this pack, and nothing has been sent or published by making it.',
      'A prospect whose details changed after you approved it is left out until you approve it again.', ''].join('\n') },
  ];
}

// ---------------------------------------------------------------- 4. every output belongs to its contact

/**
 * Check that each generated link is filed under the contact it was made for: the id exists once, the link carries that same id,
 * the name, email and company copied onto it are that contact's, and no two contacts share a link or a thumbnail.
 * @returns {{ ok:boolean, problems:{contactId:string, problem:string}[], shared:{contactId:string, with:string, kind:string}[] }}  `shared`: identical pictures reused on purpose
 */
export function verifyContactMapping(draft, { contactParam = 'c' } = {}) {
  const problems = []; const say = (contactId, problem) => problems.push({ contactId: String(contactId), problem });
  const byId = new Map(); for (const c of draft?.contacts || []) { const k = String(c.id); if (byId.has(k)) say(k, 'two contacts share this id'); byId.set(k, c); }
  const seen = new Map(); const owner = { link: new Map(), thumb: new Map(), still: new Map() }; const shared = [];
  const same = (x, y) => String(x || '').trim().toLowerCase() === String(y || '').trim().toLowerCase() && String(x || '').trim() !== '';
  for (const l of draft?.campaign?.links || []) {
    const id = String(l.contactId); const c = byId.get(id);
    if (!c) { say(id, 'a link belongs to a contact that is not in the list'); continue; }
    if (seen.has(id)) say(id, 'this contact has two links');
    seen.set(id, true);
    if (l.email !== undefined && String(l.email || '') !== String(c.email || '')) say(id, 'the link carries another contact’s email');
    if (l.company !== undefined && String(l.company || '') !== String(c.company || '')) say(id, 'the link carries another contact’s company');
    try { const u = new URL(l.link); if (u.searchParams.get(contactParam) !== id) say(id, 'the personal link names another contact'); } catch { say(id, 'the personal link is not a valid address'); }
    for (const [kind, v] of [['link', l.link], ['thumb', l.thumbnailUrl], ['still', l.stillUrl]]) {
      if (!v) continue;
      const prev = owner[kind].get(v);
      if (prev && prev !== id) {
        // A personal link is one per contact, always. A thumbnail file is reused on purpose when two contacts would get the identical picture (the studio
        // keys thumbnails by their text, website and logo), so sharing is only wrong when the two contacts differ in BOTH first name and company.
        const a = byId.get(prev); const b = c;
        const sameLook = kind !== 'link' && (same(a?.firstName, b?.firstName) || same(a?.company, b?.company));
        if (sameLook) shared.push({ contactId: id, with: prev, kind });
        else say(id, `shares its ${kind === 'link' ? 'link' : kind === 'thumb' ? 'animated thumbnail' : 'still thumbnail'} with ${prev}`);
      }
      owner[kind].set(v, id);
    }
  }
  return { ok: problems.length === 0, problems, shared };
}
