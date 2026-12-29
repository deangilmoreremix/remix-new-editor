// src/lib/outreach/prospectVariant.js
//
// The personal-page VARIANT builder (VO-10 slices B hand-over and C), pure logic. Outreach does not build a second landing page: the campaign keeps ONE Video Page (the campaign's
// landing page) and each prospect gets an APPROVED per-contact variant of it (the existing landing_page_contacts.fields.variant mechanism, stored by the page server).
// This module decides what may go into a prospect's variant. Nothing here publishes, mails, fetches or writes to a server.
//
//   sameBusiness(prospect, profile)                     does an approved profile belong to this prospect's business?
//   buildProspectVariant(prospect, profile, extras)     { ok, variant, transfer, warnings } from APPROVED items only
//
// Variant keys are the page server's allow-list (src/lib/landingPages/enhance/variants.js sanitizeVariant), which checks every value again on the server.
// The prospect's own thumbnail is the variant's `poster` (the video's picture before play and, on that prospect's link only, the link-preview picture).
import { cleanVariantFields } from './research/approvedVars.js';
import { variantThumbnail } from '../landingPages/enhance/variants.js';

const clip = (v, n = 160) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const https = (v) => { const s = clip(v, 2048); return /^https:\/\/[^\s"'<>()\\]+$/i.test(s) && !/[?&#](token|key|secret|sig|signature|password|apikey|access_token)=/i.test(s) ? s : ''; };
const HEX6 = /^#[0-9a-f]{6}$/i;
const list = (v) => (Array.isArray(v) ? v : []);
const val = (f) => (f && typeof f === 'object' && 'value' in f ? f.value : f);

const hostOf = (u) => { try { return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Does this approved profile belong to this prospect's business? Same website host, or (when one side has no website) the same company name. */
export function sameBusiness(prospect, profile) {
  const ph = hostOf(prospect?.website || ''); const bh = hostOf(profile?.website || '');
  if (ph && bh) return ph === bh;
  const a = slug(prospect?.company); const b = slug(val(profile?.business?.name));
  return !!a && !!b && a === b;
}

const rightsOk = (a) => a && a.approved && !a.rejected && !a.broken && ['owned', 'licensed'].includes(a.rights);

// An offer's end: a full timestamp ends at exactly that instant; a bare date (no time was approved) lasts through the END of that UTC day (the same rule sanitizeVariant applies on the page
// and in the public contact answer, so the builder, the page and the server agree and none keeps an offer later than approved).
const offerEnded = (endsAt, now) => {
  const x = String(endsAt || '').trim();
  const t = /^\d{4}-\d{2}-\d{2}$/.test(x) ? Date.parse(`${x}T23:59:59.999Z`) : Date.parse(x);
  return Number.isFinite(t) && t <= now;
};

/**
 * @param {{id?:string,company?:string,website?:string,firstName?:string}} prospect
 * @param {object} profile  the prospect's approved profile (personalPage.approvedProfileFor); ONLY approved items are used
 * @param {{video?:string, thumbnail?:string, personalImage?:string, bookingUrl?:string, ctaLabel?:string, now?:number}} [extras] the campaign's own recording, THIS prospect's thumbnail and the sender's button
 * @returns {{ok:boolean, reason?:string, variant:object, transfer:{included:string[], omitted:{what:string,why:string}[]}, warnings:string[]}}
 */
export function buildProspectVariant(prospect, profile, extras = {}) {
  const none = { included: [], omitted: [] };
  if (!profile || typeof profile !== 'object') return { ok: false, reason: 'No approved business profile for this prospect', variant: {}, transfer: none, warnings: [] };
  // Never put one business's details on another's page.
  if (!sameBusiness(prospect, profile)) return { ok: false, reason: 'The profile belongs to a different business than this prospect', variant: {}, transfer: none, warnings: [] };
  const now = extras.now ?? Date.now();
  const included = []; const omitted = []; const warnings = [];
  const approvedField = new Set(list(profile.approvedFields));
  const name = approvedField.has('business.name') || profile.business?.name?.method === 'manual' ? clip(val(profile.business?.name), 120) : '';
  const tagline = approvedField.has('business.tagline') ? clip(val(profile.business?.tagline), 160) : '';
  const desc = approvedField.has('business.description') ? clip(val(profile.business?.description), 300) : '';
  const assets = list(profile.assets);
  const logo = assets.find((a) => a.id === profile.brand?.logoId && rightsOk(a)) || assets.find((a) => (a.isSiteLogo || a.category === 'logo') && rightsOk(a));
  const pics = assets.filter((a) => rightsOk(a) && a !== logo && !a.isSiteLogo && a.category !== 'logo' && a.category !== 'video' && a.type !== 'video');
  const accent = list(profile.brand?.colors).find((c) => HEX6.test(c));
  const services = list(profile.services).filter((s) => s?.approved && clip(s.name)).map((s) => ({ name: clip(s.name, 80), description: clip(s.description, 200) }));
  const products = list(profile.products).filter((p) => p?.approved && clip(p.name)).map((p) => ({ name: clip(p.name, 80), description: clip(p.description, 200), image: https(p.image) }));
  const offer = list(profile.offers).find((o) => o?.approved && clip(o.name) && !offerEnded(o.endsAt, now));
  const first = clip(prospect?.firstName, 60);

  const variant = {};
  if (name) { variant.headline = clip(first ? `${first}, a video for ${name}` : `A video for ${name}`, 160); included.push('business name'); } else omitted.push({ what: 'business name', why: 'not approved' });
  const sub = tagline || desc;
  if (sub) { variant.subhead = sub; included.push(tagline ? 'tagline' : 'description'); }
  if (logo && https(logo.url)) { variant.logo = https(logo.url); included.push('logo'); } else omitted.push({ what: 'logo', why: logo ? 'not a secure image link' : 'no approved logo' });
  if (accent) { variant.accent = accent.toLowerCase(); included.push('brand colour'); }
  if (pics[0] && https(pics[0].url)) { variant.heroImage = https(pics[0].url); included.push('picture'); } else omitted.push({ what: 'picture', why: 'no approved picture with usage rights' });
  // A picture the user made for THIS prospect (their own design, not scraped) is the page's picture.
  const mine = https(extras.personalImage);
  if (mine) { variant.heroImage = mine; { const k = included.indexOf('picture'); if (k >= 0) included.splice(k, 1); } included.push('personalized picture'); const i = omitted.findIndex((o) => o.what === 'picture'); if (i >= 0) omitted.splice(i, 1); }
  // The campaign page already plays each prospect's own personal player, so a variant carries a video only when one is passed on (a direct video file or a YouTube / Vimeo / Wistia address).
  const video = https(extras.video);
  if (video) { variant.video = video; included.push('video'); }
  if (services.length) { variant.services = services.slice(0, 8); included.push(`${Math.min(8, services.length)} service(s)`); }
  if (products.length) { variant.products = products.slice(0, 8); included.push(`${Math.min(8, products.length)} product(s)`); }
  if (offer) { variant.offer = { name: clip(offer.name, 100), terms: clip(offer.terms, 160), endsAt: offer.endsAt || '' }; included.push('offer'); }
  if (extras.ctaLabel) variant.ctaLabel = clip(extras.ctaLabel, 60);

  // Approved business variables (VO-10 slice B): price, the business's own headline, button text, booking / purchase links, brand colour and contact details.
  // Only what the user approved reaches here (personalPage.approvedProfileFor), and each value is checked again; the page server checks a third time.
  const av = cleanVariantFields(profile.approvedVars);
  const sender = !!extras.ctaLabel;
  for (const [k, label] of [['price', 'price'], ['subhead', 'business headline'], ['ctaLabel', 'button text'], ['bookingUrl', 'booking link'], ['purchaseUrl', 'purchase link'], ['accent', 'brand colour']]) {
    if (!av[k]) continue;
    if (k === 'ctaLabel' && sender) continue; // the sender's own button wording wins over the approved call-to-action text
    if (k === 'subhead' && variant.subhead) continue; // an approved tagline / description already fills it
    if (k === 'accent' && variant.accent) { const i = included.indexOf('brand colour'); if (i >= 0) included.splice(i, 1); }
    variant[k] = av[k]; included.push(label);
    if (k === 'price') { variant.priceMethod = av.priceMethod; if (av.priceReadAt) variant.priceReadAt = av.priceReadAt; }
  }
  for (const o of list(profile.approvedVarsOmitted)) if (o?.what && o?.why) omitted.push({ what: clip(o.what, 40), why: clip(o.why, 160) });
  if (av.contact) { variant.contact = av.contact; included.push(`contact details (${Object.keys(av.contact).join(', ')})`); }

  // Items that exist but were not approved are reported, never transferred.
  const unapproved = ['services', 'products', 'offers'].map((c) => [c, list(profile[c]).filter((i) => i && !i.approved).length]).filter(([, n]) => n);
  unapproved.forEach(([c, n]) => omitted.push({ what: `${n} ${c}`, why: 'not approved' }));
  const unapprovedPics = assets.filter((a) => a && !rightsOk(a) && a !== logo).length;
  if (unapprovedPics) omitted.push({ what: `${unapprovedPics} picture(s)`, why: 'not approved or no usage rights' });
  // This prospect's OWN thumbnail (the caller picks it from this prospect's link only): a still https picture. Refused (not cut short) when it is longer than 2048, has credentials
  // or a secret in the address, or is an animated GIF; the page server and the link-preview function check the same rules again.
  const still = variantThumbnail(extras.thumbnail);
  if (still) { variant.poster = still; included.push('thumbnail'); }
  else omitted.push({ what: 'thumbnail', why: extras.thumbnail ? 'an animated GIF, a long or unsafe address cannot be a page picture; it needs a plain still' : 'none made yet' });
  if (!variant.headline) warnings.push('Without an approved business name the page falls back to the standard headline.');
  if (!variant.heroImage && !variant.video) warnings.push('No picture or video: the page keeps its own.');
  return { ok: !!Object.keys(variant).length, ...(Object.keys(variant).length ? {} : { reason: 'Nothing approved to put on this prospect’s page' }), variant, transfer: { included, omitted }, warnings, ...(https(extras.bookingUrl) ? { bookingUrl: https(extras.bookingUrl) } : {}) };
}
