/**
 * "Create from" entry points for Video Pages (Phase 6): Website (existing), Brand kit, Product, Service, Published offer, Prospect.
 *
 * Each entry point turns a saved business profile into a profile to REVIEW that holds ONLY the chosen source. It then goes
 * through the same review/approval screen as "Create from website" (BusinessProfileReview -> applySiteProfile), so nothing
 * unapproved reaches a page, existing component ids are reused (buildProposals writes only existing Puck components), and
 * nothing is published. Pure functions: no network, storage or React.
 *
 *   SOURCES                                 the entry points the picker offers
 *   listSourceItems(kind, profile)          what can be chosen inside a saved profile ([{id,label,detail}])
 *   restrictProfile(kind, profile, itemId)  the profile cut down to that one source (nothing is marked approved)
 *   prospectsFromDraftText(text)            prospects of an Outreach draft saved in this browser (id, name, company, website)
 *   profileForProspect(prospect, saved)     a review profile for a prospect: the typed business name and website, plus a
 *                                           matching saved profile when the owner already has one for that website
 *   suggestedObjective(kind)                the goal a source usually serves
 */
import { makeFact, normalizeWebsite } from './businessProfile.js';

const clip = (v, n = 160) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const list = (v) => (Array.isArray(v) ? v : []);

export const SOURCES = Object.freeze([
  { id: 'website', label: 'Website', hint: 'Read a public website, then review what we found.' },
  { id: 'saved', label: 'Saved business', hint: 'A business you already saved: its whole profile, reviewed again, without reading the website again.' },
  { id: 'brand-kit', label: 'Brand kit', hint: 'A saved business: name, logo, colours and fonts only.' },
  { id: 'product', label: 'Product', hint: 'One product from a saved business, with its picture and price.' },
  { id: 'service', label: 'Service', hint: 'One service from a saved business.' },
  { id: 'offer', label: 'Published offer', hint: 'One offer or promotion from a saved business. Ended offers are not offered.' },
  { id: 'prospect', label: 'Prospect', hint: 'A prospect from Video Outreach: their business, never another one’s details.' },
]);
const KINDS = new Set(SOURCES.map((s) => s.id));
export const isSource = (k) => KINDS.has(k);

const OBJECTIVE = Object.freeze({ website: 'leads', saved: 'leads', 'brand-kit': 'awareness', product: 'sales', service: 'bookings', offer: 'bookings', prospect: 'leads' });
export const suggestedObjective = (kind) => OBJECTIVE[kind] || 'leads';

const COLL = Object.freeze({ product: 'products', service: 'services', offer: 'offers' });
const offerLive = (o, now) => { const t = Date.parse(`${o?.endsAt || ''}T23:59:59Z`); return !Number.isFinite(t) || t >= now; };

/** @returns {{id:string,label:string,detail:string}[]} brand-kit has exactly one item (the business itself). */
export function listSourceItems(kind, profile, { now = Date.now() } = {}) {
  if (!profile || typeof profile !== 'object') return [];
  if (kind === 'brand-kit') {
    const name = clip(profile.business?.name?.value, 120);
    return name || list(profile.brand?.colors).length ? [{ id: 'brand', label: name || 'Brand kit', detail: `${list(profile.brand?.colors).length} colour(s), ${list(profile.brand?.fonts).length} font(s)` }] : [];
  }
  const coll = COLL[kind];
  if (!coll) return [];
  return list(profile[coll]).filter((i) => i && i.id && clip(i.name, 100) && !i.broken && !i.rejected && (kind !== 'offer' || offerLive(i, now)))
    .map((i) => ({ id: String(i.id), label: clip(i.name, 100), detail: clip(i.price != null && i.price !== '' ? `${i.currency || ''} ${i.price}`.trim() : i.description, 80) }));
}

const logoAssets = (profile) => list(profile.assets).filter((a) => a && !a.broken && !a.rejected && (a.id === profile.brand?.logoId || a.isSiteLogo || a.category === 'logo'));

/**
 * The profile cut down to one source. Always keeps the business name and brand (colours, fonts, logo) because every page needs
 * them; drops every other product, service, offer, quote, FAQ, location and picture. Approval flags are cleared, so the owner
 * approves what goes on the page on the same review screen as for a website.
 * @returns {object|null} null when the chosen item does not exist
 */
export function restrictProfile(kind, profile, itemId = '', { now = Date.now() } = {}) {
  if (!profile || typeof profile !== 'object' || !isSource(kind) || kind === 'website') return null;
  const base = JSON.parse(JSON.stringify(profile));
  const empty = { products: [], services: [], offers: [], testimonials: [], faqs: [], locations: [], sellingPoints: [], ctas: [], videos: [] };
  const biz = base.business || {};
  const next = { ...base, ...empty, business: { name: biz.name || null, tagline: kind === 'brand-kit' ? (biz.tagline || null) : null, description: null, industry: biz.industry || null, phone: null, email: null, address: null, hours: null }, approvedFields: [], assets: logoAssets(base) };
  if (kind !== 'brand-kit') {
    const coll = COLL[kind];
    const found = list(base[coll]).find((i) => String(i.id) === String(itemId));
    if (!found || (kind === 'offer' && !offerLive(found, now))) return null;
    next[coll] = [{ ...found, approved: false }];
    // The item's own picture comes with it (still unapproved; the owner decides).
    const pics = list(base.assets).filter((a) => a && !a.broken && !a.rejected && found.image && a.url === found.image);
    next.assets = [...next.assets, ...pics.filter((p) => !next.assets.some((a) => a.id === p.id))];
    // Keep the contact details the owner would put on a booking page, as review items they must tick.
    if (kind !== 'product') next.business = { ...next.business, phone: biz.phone || null, email: biz.email || null };
  }
  next.assets = next.assets.map((a) => ({ ...a, approved: false }));
  next.coverage = { ...(base.coverage || {}), assets: next.assets.length, products: next.products.length, services: next.services.length, offers: next.offers.length, testimonials: 0, faqs: 0, locations: 0 };
  next.warnings = [];
  return next;
}

// ---------------------------------------------------------------------------------------------------------------
// prospects

/** Prospects of the Video Outreach draft kept in this browser. Defensive: any bad shape gives []. Never returns email. */
export function prospectsFromDraftText(text, { max = 500 } = {}) {
  let d; try { d = JSON.parse(String(text || 'null')); } catch { return []; }
  return list(d?.contacts).slice(0, max).map((c) => {
    const name = clip([c?.firstName, c?.lastName].filter(Boolean).join(' '), 120);
    const company = clip(c?.company, 120);
    const site = normalizeWebsite(c?.website || '');
    return { id: clip(c?.id, 80), name, company, website: site.ok ? site.url : '' };
  }).filter((p) => /^[A-Za-z0-9_-]{1,80}$/.test(p.id) && (p.company || p.name));
}

const hostOf = (u) => { const n = normalizeWebsite(u || ''); return n.ok ? n.host.replace(/^www\./, '') : ''; };

/**
 * A profile to review for one prospect. If the owner already has a saved profile for the prospect's own website, that profile
 * (cut down to the brand kit) is used; a profile of a different website is NEVER used, so one business's details cannot leak
 * into another's page. Otherwise only the typed business name and website are filled in.
 * @param {{company?:string,name?:string,website?:string}} prospect
 * @param {{host?:string, website?:string, profile?:object}[]} savedEntries saved profiles of this owner
 */
export function profileForProspect(prospect, savedEntries = [], { now = new Date().toISOString() } = {}) {
  const company = clip(prospect?.company || prospect?.name, 120);
  const site = normalizeWebsite(prospect?.website || '');
  const host = site.ok ? site.host.replace(/^www\./, '') : '';
  const entry = host ? list(savedEntries).find((e) => (e?.host || hostOf(e?.website)) === host && e?.profile) : null;
  if (entry) {
    const cut = restrictProfile('brand-kit', entry.profile);
    if (cut) return { profile: cut, source: 'saved', note: `Using the profile saved for ${clip(entry.clientName || host, 80)}. Check it and approve what you want to use.` };
  }
  if (!company && !host) return { profile: null, source: 'none', note: 'This prospect has no company name or website to start from.' };
  const prov = { method: 'manual', observedAt: now, kind: 'observed', sourceUrl: '' };
  return {
    source: 'typed', note: 'No saved profile for this website. Starting from the name and website you entered; add a picture and details on the next screen.',
    profile: {
      schemaVersion: 1, id: `bp-prospect-${clip(prospect?.id || host || company, 40).replace(/[^A-Za-z0-9_-]/g, '')}`, revision: 1, website: site.ok ? site.url : '', locationId: '', scope: 'quick', jobId: '', discoveredAt: now,
      coverage: { pagesCrawled: 0, assets: 0, products: 0, services: 0, offers: 0, testimonials: 0, faqs: 0, locations: 0 }, warnings: company ? [] : ['No business name. Type it in.'],
      business: { name: company ? makeFact(company, prov) : null, tagline: null, description: null, industry: null, phone: null, email: null, address: null, hours: null },
      products: [], services: [], offers: [], testimonials: [], faqs: [], locations: [], assets: [], sellingPoints: [], ctas: [], videos: [], socialProfiles: {}, extras: { jobs: [], menuItems: [], listings: [], credentials: [] }, workerMeta: {},
      brand: { colors: [], fonts: [], logoId: '', tone: null }, manual: company ? { 'business.name': true } : {}, approvedFields: [],
    },
  };
}
