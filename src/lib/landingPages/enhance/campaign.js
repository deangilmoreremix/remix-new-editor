/**
 * Bulk campaign preparation (VP-056, 115..124).
 *
 * Contacts keep their opaque personal links; this module prepares one approved variant per contact from ONE design,
 * reports what is missing, runs the work in small durable chunks that can be cancelled, resumed and retried, and exports
 * only approved fields. Nothing here publishes, mails or generates anything.
 */
import { cell } from '../csv.js';
import { personalUrl } from '../ids.js';
import { isCalendarUrl } from '../templates.js';
import { checkoutHref } from './sales.js';
import { sanitizeVariant, variantReadiness, variantStale, personalCopy } from './variants.js';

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
export function prepareVariants(contacts, profilesByKey, { videos = {}, posters = {}, needsVideo = false, useBusinessLinks = false, sender = '', buttonText = false } = {}) {
  return (contacts || []).slice(0, MAX_BATCH).map((c) => {
    const key = businessKey(c); const found = profilesByKey?.[key] || null; const f = c.fields || {};
    // Two saved businesses with the same name cannot be told apart by name, so neither fills the page (never one business's content on another's page).
    const ambiguous = !!found?.ambiguous; const profile = ambiguous ? null : found;
    const name = profile?.business?.name?.value || f.company || '';
    const pics = (profile?.assets || []).filter((a) => a.approved && ['owned', 'licensed'].includes(a.rights) && !a.isSiteLogo && a.type === 'image');
    const logo = (profile?.assets || []).find((a) => a.id === profile?.brand?.logoId && a.approved && ['owned', 'licensed'].includes(a.rights));
    // Words for this prospect: first name, business, industry, the first APPROVED service or product, and the sender's own business name.
    const approved = [...(profile?.services || []), ...(profile?.products || [])].find((x) => x?.approved && x?.name);
    // No business name (or no first name) still gets a safe sentence ("We created this video specifically for you."), never an empty headline.
    const copy = personalCopy({ firstname: f.firstname, company: name, industry: f.industry || profile?.industry || '', service: approved?.name || '', sender, cta: buttonText });
    const raw = {
      headline: copy.headline, ctaLabel: copy.ctaLabel,
      logo: logo?.url, heroImage: pics[0]?.url, video: videos[c.id] || '', poster: posters[c.id] || '',
      services: (profile?.services || []).filter((s) => s.approved).map((s) => ({ name: s.name, description: s.description, price: s.price, url: s.linkApproved ? s.url : '' })),
      products: (profile?.products || []).filter((p) => p.approved).map((p) => ({ name: p.name, description: p.description, image: p.image, price: p.price, url: p.linkApproved ? p.url : '' })),
      accent: profile?.accent || '', subhead: profile ? (profile.subhead || copy.subhead) : '', offer: profile?.offer ? { ...profile.offer, by: profile.offer.by || name } : null,
      // the business's own booking / checkout link: only when the owner turned it on, and only if it is a calendar / hosted-checkout link (the variant keeps nothing else)
      ...(useBusinessLinks ? { bookingUrl: profile?.bookingUrl || '', purchaseUrl: profile?.purchaseUrl || '' } : {}),
      approvedProfileRevision: profile?.revision || 0,
    };
    const variant = sanitizeVariant(raw);
    const ready = variantReadiness(variant, { needsVideo });
    const warnings = []; if (ambiguous) warnings.push(`More than one saved business is called \u201c${clip(found.names?.[0] || f.company, 60)}\u201d, so this page is not filled from either; give them different names`); else if (!profile) warnings.push('No business profile found for this company'); else if (!pics.length) warnings.push('No approved pictures');
    return { contactId: c.id, label: clip(`${f.firstname || ''} ${f.lastname || ''}`.trim() || f.company || 'Contact'), company: clip(f.company, 80), variant, readiness: ready, status: ready.ready ? 'ready' : 'needs-attention', warnings, profileRevision: profile?.revision || 0 };
  });
}

const HEX3 = /^#[0-9a-f]{3}$/i; const HEX6 = /^#[0-9a-f]{6}$/i;
const hex6 = (v) => { const x = clip(v, 9); return HEX6.test(x) ? x.toLowerCase() : HEX3.test(x) ? `#${x[1]}${x[1]}${x[2]}${x[2]}${x[3]}${x[3]}`.toLowerCase() : ''; };
const notEnded = (d) => { const t = Date.parse(d || ''); return !Number.isFinite(t) || t > Date.now(); };

/**
 * The one business profile a saved customer has, in the shape prepareVariants reads. Built only from that customer's own record
 * (name, logo, brand colour, picture, saved website facts); nothing is looked up or borrowed from another business, and nothing is discovered here.
 */
export function profileFromCustomer(c) {
  const saved = c?.profile || {};
  const assets = [];
  if (c?.brand?.logoUrl) assets.push({ id: 'logo', url: c.brand.logoUrl, approved: true, rights: 'owned', type: 'image', isSiteLogo: true });
  if (c?.image) assets.push({ id: 'picture', url: c.image, approved: true, rights: 'owned', type: 'image' });
  const offerText = c?.business?.offer;
  const sv = (Array.isArray(saved.services) ? saved.services : []).map((x) => ({ name: x.name, description: '', approved: true }));
  const pr = (Array.isArray(saved.products) ? saved.products : []).map((x) => ({ name: x.name, description: '', price: x.price || '', image: x.image || '', approved: true }));
  const live = (Array.isArray(saved.offers) ? saved.offers : []).find((o) => o?.text && notEnded(o.validUntil));
  const links = (Array.isArray(saved.ctas) ? saved.ctas : []).map((x) => x?.url).filter(Boolean);
  return {
    revision: 1,
    business: { name: { value: c?.business?.name || c?.tokens?.company || '' } },
    brand: { logoId: c?.brand?.logoUrl ? 'logo' : '' },
    assets,
    services: sv.length ? sv : offerText ? [{ name: offerText, description: c?.business?.description || '', approved: true }] : [],
    products: pr,
    accent: hex6(c?.brand?.accent) || hex6(saved.brandColor),
    subhead: clip(saved.slogan || saved.headline || c?.business?.tagline || '', 300),
    offer: live ? { name: clip(live.text, 100), terms: '', endsAt: live.validUntil || '' } : null,
    bookingUrl: links.find((u) => isCalendarUrl(u)) || '',
    purchaseUrl: links.map((u) => checkoutHref(u)).find(Boolean) || '',
  };
}

/** Profiles by business key. A key that two different saved businesses share is marked ambiguous instead of keeping the first one. */
export function profilesByBusinessKey(customers) {
  const out = {};
  (customers || []).forEach((c) => {
    const name = c?.business?.name || c?.tokens?.company || '';
    const k = businessKey({ fields: { company: name } });
    if (!k) return;
    if (!out[k]) out[k] = profileFromCustomer(c);
    else if (!out[k].ambiguous) out[k] = { ambiguous: true, names: [name] };
  });
  return out;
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

// ---------------------------------------------------------------------------------------------------------------
// bulk business selection (Task 07): screen the saved businesses BEFORE anything is added

/** The website's host without "www." ('' when it is not a usable address). Used only to spot the same business twice. */
export function siteHost(v) {
  const s = clip(v, 300); if (!s) return '';
  try { const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`); return /\./.test(u.hostname) ? u.hostname.replace(/^www\./i, '').toLowerCase() : ''; } catch { return ''; }
}

/**
 * Decide, for each saved business, whether it can be chosen: 'ready', 'needs-info' (chosen but something is missing; `missing` says what),
 * 'duplicate' (same website, name or person as an earlier one, or already a contact: left out, `reason` says why) or
 * 'invalid' (no name or company at all). Uses only what is already saved on the record; nothing is looked up or scraped.
 * @param {{id:string, label:string, fields:Record<string,string>|null, dupe?:boolean, customer?:object}[]} rows in the order shown
 */
export function screenProspects(rows) {
  const seenSite = new Map(); const seenName = new Map();
  return (rows || []).map((r) => {
    const f = r.fields || {}; const company = clip(f.company, 80);
    const base = { id: r.id, label: r.label, company };
    if (!r.fields || !(f.company || f.firstname)) return { ...base, state: 'invalid', missing: [], blocking: [], reason: 'No business name or person name' };
    if (r.dupe) return { ...base, state: 'duplicate', missing: [], blocking: [], reason: 'Already a contact on this page' };
    const host = siteHost(r.customer?.business?.website); const nk = businessKey({ fields: f }) || `p:${clip(f.firstname, 40).toLowerCase()}`;
    const sameSite = host && seenSite.get(host); const sameName = !sameSite && seenName.get(nk);
    if (sameSite || sameName) return { ...base, state: 'duplicate', missing: [], blocking: [], reason: sameSite ? `Same website as ${sameSite}` : `Same name as ${sameName}` };
    if (host) seenSite.set(host, r.label); seenName.set(nk, r.label);
    const p = r.customer ? profileFromCustomer(r.customer) : null;
    const blocking = []; const also = [];
    if (!p || !p.assets.some((a) => a.type === 'image' && !a.isSiteLogo)) blocking.push('approved picture');
    if (!p || !p.assets.some((a) => a.id === 'logo')) also.push('logo');
    if (!p || !p.accent) also.push('brand colour');
    if (!p || !(p.services.length || p.products.length)) also.push('products or services');
    return { ...base, state: blocking.length ? 'needs-info' : 'ready', missing: [...blocking, ...also], blocking, reason: '' };
  });
}

/** The five numbers shown while preparing a bulk campaign. */
export function bulkCounts({ selected = 0, items = [], saved = null, added = null, approvedCount = 0 } = /** @type {any} */ ({})) {
  const ready = items.filter((i) => i.status === 'ready').length;
  return { selected, ready, completed: approvedCount, needsAttention: items.length - ready, failed: (saved?.failed || 0) + (added?.failed || 0) };
}

const STATE_WORDS = { approved: 'Personal page', stale: 'Out of date', none: 'Standard page' };
/** Status words for one contact's link (matches what the public link shows). */
export function linkStatus(contact, pageRevision = 0) {
  if (contact?.fields?.linkRevoked === true) return 'Link off';
  return STATE_WORDS[contactVariantState(contact?.fields || {}, pageRevision)] || 'Standard page';
}

/** CSV of every personal link: name, business, link, status. No e-mail address is written. */
export function linksStatusCsv(contacts, pageId, origin, pageRevision = 0) {
  const lines = [['name', 'business', 'link', 'status'].join(',')];
  (contacts || []).forEach((c) => {
    const f = c.fields || {};
    lines.push([`${f.firstname || ''} ${f.lastname || ''}`.trim(), f.company, personalUrl(pageId, c.id, origin), linkStatus(c, pageRevision)].map(cell).join(','));
  });
  return lines.join('\r\n');
}

/** Plain text for "Copy all links": one "Name, Business: link" per line; links that are turned off are left out. */
export function linksText(contacts, pageId, origin) {
  return (contacts || []).filter((c) => c?.fields?.linkRevoked !== true).map((c) => {
    const f = c.fields || {}; const who = [`${f.firstname || ''} ${f.lastname || ''}`.trim(), f.company].filter(Boolean).join(', ');
    return `${who || 'Contact'}: ${personalUrl(pageId, c.id, origin)}`;
  }).join('\n');
}
