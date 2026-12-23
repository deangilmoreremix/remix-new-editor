/**
 * Bulk campaign preparation (VP-056, 115..124).
 *
 * Contacts keep their opaque personal links; this module prepares one approved variant per contact from ONE design,
 * reports what is missing, runs the work in small durable chunks that can be cancelled, resumed and retried, and exports
 * only approved fields. Nothing here publishes, mails or generates anything.
 */
/** Neutralize spreadsheet formulas and quote CSV cells (same as OpenHiggsBolt csv.js cell; remix csv.js does not export it). */
function cell(value) {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
import { personalUrl } from '../ids.js';
import { sanitizeVariant, variantReadiness, variantStale } from './variants.js';

const clip = (v, n = 120) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const MAX_BATCH = 200;          // first release: small batches; raise only after benchmarking and owner approval
export const MAX_ATTEMPTS = 3;

export const businessKey = (c) => clip(c?.fields?.company || c?.company || '', 80).toLowerCase().replace(/[^a-z0-9]+/g, '');

/**
 * One variant per contact from the cached business profiles. Profiles are looked up by business key; a contact with no
 * profile is reported as needing attention rather than given someone else's content.
 * @param {{id:string, fields:Record<string,string>}[]} contacts
 * @param {Record<string, object>} profilesByKey   approved/public profiles from the profile cache (no discovery here)
 */
export function prepareVariants(contacts, profilesByKey, { videos = {}, needsVideo = false } = {}) {
  return (contacts || []).slice(0, MAX_BATCH).map((c) => {
    const key = businessKey(c); const profile = profilesByKey?.[key] || null; const f = c.fields || {};
    const name = profile?.business?.name?.value || f.company || '';
    const pics = (profile?.assets || []).filter((a) => a.approved && ['owned', 'licensed'].includes(a.rights) && !a.isSiteLogo && a.type === 'image');
    const logo = (profile?.assets || []).find((a) => a.id === profile?.brand?.logoId && a.approved && ['owned', 'licensed'].includes(a.rights));
    const raw = {
      headline: name ? `${f.firstname ? `${f.firstname}, a` : 'A'} video for ${name}` : '',
      logo: logo?.url, heroImage: pics[0]?.url, video: videos[c.id] || '',
      services: (profile?.services || []).filter((s) => s.approved).map((s) => ({ name: s.name, description: s.description })),
      products: (profile?.products || []).filter((p) => p.approved).map((p) => ({ name: p.name, description: p.description, image: p.image })),
      approvedProfileRevision: profile?.revision || 0,
    };
    const variant = sanitizeVariant(raw);
    const ready = variantReadiness(variant, { needsVideo });
    const warnings = []; if (!profile) warnings.push('No business profile found for this company'); else if (!pics.length) warnings.push('No approved pictures');
    return { contactId: c.id, label: clip(`${f.firstname || ''} ${f.lastname || ''}`.trim() || f.company || 'Contact'), company: clip(f.company, 80), variant, readiness: ready, status: ready.ready ? 'ready' : 'needs-attention', warnings, profileRevision: profile?.revision || 0 };
  });
}

/**
 * Where a contact's saved personal page stands: 'none' (nothing saved), 'approved' (saved and current) or 'stale' (the saved
 * business details changed after it was approved, so the public link shows the standard page until it is approved again).
 * @param {Record<string, any>} fields the contact's fields as the owner's list returns them @param {number} pageRevision saved profile revision of the page
 */
export function contactVariantState(fields, pageRevision = 0) {
  const v = fields && typeof fields === 'object' ? fields.variant : null;
  if (!v || typeof v !== 'object' || Array.isArray(v) || !Object.keys(sanitizeVariant(v)).length) return 'none';
  return variantStale(v, Math.max(Number(pageRevision) || 0, Number(fields.profileRevision) || 0)) ? 'stale' : 'approved';
}

/** Completeness only (what is filled in), never a prediction about the recipient. */
export function readinessReport(items) {
  const list = items || []; const missing = {};
  list.forEach((i) => i.readiness.missing.forEach((m) => { missing[m] = (missing[m] || 0) + 1; }));
  return { total: list.length, ready: list.filter((i) => i.status === 'ready').length, needsAttention: list.filter((i) => i.status !== 'ready').length, missing, completeness: list.length ? Math.round(list.reduce((s, i) => s + i.readiness.score, 0) / list.length) : 0, note: 'Completeness measures what is filled in. It says nothing about whether someone will reply.' };
}

/**
 * Assign approved videos to contacts by an explicit key (company). A video made for another company is rejected unless
 * the owner overrides it for that contact.
 * @param {{contactId:string, company?:string}[]} contacts @param {{id:string, url:string, businessKey:string}[]} videos @param {Record<string,string>} overrides contactId -> video id
 */
const INSECURE = 'the video link is not secure (https)';
export function assignVideos(contacts, videos, overrides = {}) {
  // A video with no business key (one from the owner's library) is manual-only: it is never matched by company, so it
  // can only reach a contact the owner picks it for, and it never reaches a contact whose company is blank.
  const byId = new Map((videos || []).map((v) => [v.id, v])); const byKey = new Map((videos || []).filter((v) => v.businessKey).map((v) => [v.businessKey, v]));
  const assigned = {}; const rejected = [];
  (contacts || []).forEach((c) => {
    const ov = overrides[c.id];
    if (ov) { const v = byId.get(ov); if (v && /^https:\/\//i.test(v.url)) assigned[c.id] = v.url; else rejected.push({ contactId: c.id, reason: v ? INSECURE : 'That video is not available' }); return; }
    const v = byKey.get(businessKey(c)); if (!v) return;
    if (/^https:\/\//i.test(v.url)) assigned[c.id] = v.url; else rejected.push({ contactId: c.id, videoId: v.id, reason: INSECURE });
  });
  (videos || []).forEach((v) => { if (v.businessKey && !(contacts || []).some((c) => businessKey(c) === v.businessKey)) rejected.push({ videoId: v.id, reason: 'No contact for this video\'s business' }); });
  return { assigned, rejected };
}

// ---------------------------------------------------------------------------------------------------------------
// durable batch state (JSON-serialisable, stored per owner and page)

/** @returns {object} a new batch. Items start queued; `state` is running until cancelled or all finish. */
export function createBatch({ id, pageId, ownerId, itemIds, now = Date.now() }) {
  const ids = [...new Set(itemIds || [])].slice(0, MAX_BATCH);
  return { id, pageId, ownerId, createdAt: now, state: 'running', items: ids.map((i) => ({ id: i, status: 'queued', attempts: 0, error: '' })) };
}
export const counts = (b) => ['queued', 'running', 'done', 'failed', 'cancelled'].reduce((o, k) => ({ ...o, [k]: b.items.filter((i) => i.status === k).length }), { total: b.items.length });
const finish = (b) => { const c = counts(b); return { ...b, state: b.state === 'cancelled' ? 'cancelled' : (c.queued + c.running === 0 ? 'complete' : 'running') }; };

export function nextChunk(b, size = 5) { return b.state === 'cancelled' ? [] : b.items.filter((i) => i.status === 'queued').slice(0, size).map((i) => i.id); }
export const markRunning = (b, ids) => ({ ...b, items: b.items.map((i) => (ids.includes(i.id) && i.status === 'queued' ? { ...i, status: 'running', attempts: i.attempts + 1 } : i)) });
export const markDone = (b, id) => finish({ ...b, items: b.items.map((i) => (i.id === id ? { ...i, status: 'done', error: '' } : i)) });
export const markFailed = (b, id, error) => finish({ ...b, items: b.items.map((i) => (i.id === id ? { ...i, status: 'failed', error: clip(error, 160) } : i)) });
/** Cooperative: running items finish; queued ones stop. Completed work is kept. */
export const cancelBatch = (b) => ({ ...b, state: 'cancelled', items: b.items.map((i) => (i.status === 'queued' ? { ...i, status: 'cancelled' } : i)) });
/** Continue after a cancel or a reload: cancelled items and anything left `running` by a closed tab go back to the queue. */
export const resumeBatch = (b) => finish({ ...b, state: 'running', items: b.items.map((i) => (['cancelled', 'running'].includes(i.status) ? { ...i, status: 'queued' } : i)) });
/** Only failed items below the attempt limit are retried; finished items are never touched. */
export const retryFailed = (b, max = MAX_ATTEMPTS) => finish({ ...b, state: b.state === 'cancelled' ? 'cancelled' : 'running', items: b.items.map((i) => (i.status === 'failed' && i.attempts < max ? { ...i, status: 'queued', error: '' } : i)) });

export const batchKey = (ownerId, pageId) => `vp-batch:${String(ownerId).slice(0, 80)}:${String(pageId).slice(0, 40)}`;
/** Save in the browser (survives reload and restart). Only the signed-in owner's key is read back. */
export const saveBatch = (storage, b) => { try { storage.setItem(batchKey(b.ownerId, b.pageId), JSON.stringify(b)); return true; } catch { return false; } };
export function loadBatch(storage, ownerId, pageId) {
  try { const b = JSON.parse(storage.getItem(batchKey(ownerId, pageId)) || 'null'); return b && b.ownerId === ownerId && b.pageId === pageId && Array.isArray(b.items) ? b : null; } catch { return null; }
}
export const clearBatches = (storage, ownerId) => { try { const prefix = `vp-batch:${String(ownerId).slice(0, 80)}:`; Object.keys(storage).filter((k) => k.startsWith(prefix)).forEach((k) => storage.removeItem(k)); } catch { /* ignore */ } };

// ---------------------------------------------------------------------------------------------------------------
// export

/**
 * CSV of approved share links only: name, company, link, status. Email is included only when asked for. Cells that
 * begin with = + - @ are neutralised (spreadsheet formula injection) by the same helper the personal-links export uses.
 */
export function campaignCsv(items, contacts, pageId, origin, { includeEmail = false } = {}) {
  const byId = new Map((contacts || []).map((c) => [c.id, c]));
  const header = ['firstname', 'lastname', 'company', ...(includeEmail ? ['email'] : []), 'link', 'status'];
  const lines = [header.join(',')];
  (items || []).forEach((i) => {
    const c = byId.get(i.contactId); if (!c) return; const f = c.fields || {};
    lines.push([f.firstname, f.lastname, f.company, ...(includeEmail ? [f.email] : []), personalUrl(pageId, c.id, origin), i.status].map(cell).join(','));
  });
  return lines.join('\r\n');
}
