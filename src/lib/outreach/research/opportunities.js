// apps/video-outreach/src/lib/outreach/research/opportunities.js
//
// Marketing opportunity suggestions from a sourced public profile (VO-O01..O14, and the evidence behind VO-P09, VO-S08, VO-L08).
//
// Rules this module keeps, each with a test:
//   - "Not found" is only ever "not found on the pages scanned". When the scan's coverage is unknown the answer is UNKNOWN, never "absent".
//   - Every suggestion carries the evidence it rests on (a fact and the page it came from) and the limits of that evidence.
//   - A video the scan did find suppresses the "no video" suggestions that it would contradict.
//   - Offers that are expired are excluded; offers with no end date are labelled unreviewed and are never presented as current.
//   - A testimonial can inspire a suggestion but is never reused without permission. Nothing here guarantees a result, diagnoses a business, or invents a fact.
//   - A page kind is INFERRED from the page address, and suggestions built on it say so. Where the content of a page is not extracted (events, careers,
//     FAQ, menu, listings) the suggestion says what was found (a page exists) and what was not checked (its contents).
import { isFresh } from './profile.js';

export const OPPORTUNITIES = Object.freeze({
  'VO-O01': { kind: 'product-video', title: 'Product videos' },
  'VO-O02': { kind: 'service-video', title: 'Service explainer videos' },
  'VO-O03': { kind: 'company-intro', title: 'Company introduction video' },
  'VO-O04': { kind: 'promotion', title: 'Promotional campaign video' },
  'VO-O05': { kind: 'catalog', title: 'Product catalog marketing videos' },
  'VO-O06': { kind: 'real-estate', title: 'Listing videos' },
  'VO-O07': { kind: 'menu', title: 'Menu and dish videos' },
  'VO-O08': { kind: 'location', title: 'Local advertising for a location' },
  'VO-O09': { kind: 'testimonial', title: 'Customer testimonial video' },
  'VO-O10': { kind: 'event', title: 'Event promotion video' },
  'VO-O11': { kind: 'recruitment', title: 'Recruitment video' },
  'VO-O12': { kind: 'faq', title: 'FAQ explainer videos' },
  'VO-O13': { kind: 'credibility', title: 'Credibility video' },
  'VO-O14': { kind: 'service-category', title: 'Campaign for one service category' },
});

const KIND_LIMIT = 'The page type is inferred from its web address; the page content was not read.';
const COVERAGE_LIMIT = 'Only the pages scanned were checked; other pages of the site were not.';

const ev = (fact, text) => ({ text, sourceUrl: fact.sourceUrl, discoveredAt: fact.discoveredAt, ...(fact.inferred ? { inferred: true } : {}) });
const pagesOf = (p, kind) => (p.pages || []).filter((x) => x.value?.kind === kind);
const videoOn = (p, kinds) => (p.videos || []).some((v) => kinds.includes(pageKindOfUrl(p, v.value?.onPage || v.sourceUrl)));
const pageKindOfUrl = (p, url) => (p.pages || []).find((x) => x.value.url === url)?.value.kind || (String(url || '').replace(/\/+$/, '') === String(p.website || '').replace(/\/+$/, '') ? 'home' : 'other');

const covered = (p) => p.coverage?.known === true;
const coverageNote = (p) => (!covered(p) ? 'How much of the site was scanned is unknown.' : p.coverage.incomplete ? 'The scan was partial (some pages could not be read), so a missing item may exist on a page that was not read.' : COVERAGE_LIMIT);
const mk = (id, status, fields) => ({ id, ...OPPORTUNITIES[id], status, evidence: [], limitations: [], ...fields });

/**
 * @param {object} profile a PublicBusinessProfile
 * @param {{ now?: number, senderServices?: string[] }} [o]
 * @returns {{ id, kind, title, status:'supported'|'unknown', evidence:{text,sourceUrl}[], limitations:string[], reason?:string }[]}
 *   status 'supported' = the evidence supports raising it; 'unknown' = coverage cannot support or rule it out (shown as "not checked", not "absent").
 */
export function suggestOpportunities(profile, { now = Date.now() } = {}) {
  const p = profile;
  if (!p || !p.website) return []; // nothing was researched: no suggestions, not even "unknown" ones
  const out = [];
  const cov = coverageNote(p);

  // VO-O01 / VO-O02: offerings with no video evidence on their pages
  const noVideo = (id, items, kinds, label) => {
    if (!items.length) return;
    if (videoOn(p, kinds)) return; // a video the scan found suppresses the suggestion
    if (!covered(p)) { out.push(mk(id, 'unknown', { reason: `Whether the ${label} pages have video was not checked.`, evidence: items.slice(0, 3).map((f) => ev(f, `${label}: ${f.value.name}`)), limitations: [cov] })); return; }
    out.push(mk(id, 'supported', { reason: `${items.length} ${label}${items.length === 1 ? '' : 's'} found; no video was found on the pages scanned.`, evidence: items.slice(0, 3).map((f) => ev(f, `${label}: ${f.value.name}`)), limitations: [cov] }));
  };
  noVideo('VO-O01', p.products || [], ['products'], 'product');
  noVideo('VO-O02', p.services || [], ['services'], 'service');

  // VO-O03: company introduction. Evaluates the home/about pages that were actually scanned.
  const introPages = [...pagesOf(p, 'home'), ...pagesOf(p, 'about')];
  if (!videoOn(p, ['home', 'about'])) {
    if (!covered(p) || !introPages.length) out.push(mk('VO-O03', 'unknown', { reason: 'The home and About pages were not confirmed as scanned, so whether an introduction video exists is unknown.', limitations: [cov] }));
    else out.push(mk('VO-O03', 'supported', { reason: 'No video was found on the home or About pages that were scanned.', evidence: introPages.slice(0, 2).map((f) => ev(f, `Scanned: ${f.value.url}`)), limitations: [cov, KIND_LIMIT] }));
  }

  // VO-O04: promotion. Expired offers are excluded; undated offers are shown as unreviewed, never as current.
  const liveOffers = (p.offers || []).filter((o) => !o.value.expiresAt || Date.parse(o.value.expiresAt) > now).filter((o) => isFresh(o, 'offers', now) || o.value.freshness === 'unknown');
  if (liveOffers.length) {
    out.push(mk('VO-O04', 'supported', {
      reason: 'A published promotion was found. Confirm it is still running before mentioning it.',
      evidence: liveOffers.slice(0, 3).map((f) => ev(f, `Offer: ${f.value.title}`)),
      limitations: ['The offer has no verified end date; treat it as unreviewed, not as currently running.', 'It is the prospect’s own offer, never the sender’s.'],
    }));
  }

  // VO-O05: catalog
  const withImage = (p.products || []).filter((x) => x.value.imageUrl);
  if (withImage.length >= 3) out.push(mk('VO-O05', 'supported', { reason: `${withImage.length} products with images were found.`, evidence: withImage.slice(0, 3).map((f) => ev(f, `Product: ${f.value.name}`)), limitations: [cov] }));

  // VO-O06 / O07 / O10 / O11 / O12: a page of that kind was scanned. The contents of these pages are not extracted, and the suggestion says so.
  const byPage = (id, kind, label) => {
    const pages = pagesOf(p, kind);
    if (!pages.length) return;
    out.push(mk(id, 'supported', { reason: `A ${label} page was found; its contents were not read.`, evidence: pages.slice(0, 2).map((f) => ev(f, `${label} page: ${f.value.url}`)), limitations: [KIND_LIMIT, 'Specific facts (prices, dates, openings, answers) must be checked on the page before they are used.'] }));
  };
  // Where the page's own structured data was read (dishes, job posts, questions, listings), the suggestion is built on THOSE facts; a page of that kind alone only says a page exists.
  const content = (id, items, label, text, limits) => {
    if (!items.length) return false;
    out.push(mk(id, 'supported', { reason: `${items.length} ${label}${items.length === 1 ? '' : 's'} published on the site (read from its own structured data).`, evidence: items.slice(0, 3).map((f) => ev(f, text(f))), limitations: [...limits, cov] }));
    return true;
  };
  const priced = (f) => (f.value.price ? ` (${f.value.price})` : '');
  const hasMenu = content('VO-O07', p.menuItems || [], 'menu item', (f) => `Menu item: ${f.value.name}${priced(f)}`, ['Prices and availability change: check the menu before you mention a dish.']);
  const hasJobs = content('VO-O11', p.jobs || [], 'job post', (f) => `Job post: ${f.value.title}${f.value.posted ? ` (posted ${f.value.posted})` : ''}`, ['A post may be filled or old: check it is still open before mentioning it.']);
  const hasFaq = content('VO-O12', p.faqs || [], 'question and answer', (f) => `FAQ: ${f.value.question}`, ['The answers are the business’s own words; do not restate them as your claims.']);
  content('VO-O06', p.listings || [], 'listing', (f) => `Listing: ${f.value.name}${priced(f)}`, ['Listings sell or let quickly: check one is still available. Listing details belong to whoever published them.']);
  if (!hasMenu) byPage('VO-O07', 'menu', 'menu');
  byPage('VO-O10', 'events', 'events');
  if (!hasJobs) byPage('VO-O11', 'careers', 'careers');
  if (!hasFaq) byPage('VO-O12', 'faq', 'FAQ');
  // Listings: a "listings/properties" page is not a page kind the scanner infers, so none is claimed. Real estate stays unsupported until the worker reads listings.

  // VO-O08: location. Needs at least one sourced location; branch-specific.
  const locs = (p.locations || []).filter((l) => l.value?.address);
  if (locs.length) out.push(mk('VO-O08', 'supported', { reason: `${locs.length} business location${locs.length === 1 ? '' : 's'} found; a proposal can be specific to one branch.`, evidence: locs.slice(0, 3).map((f) => ev(f, `Location: ${f.value.address}`)), limitations: ['Only locations published on the pages scanned.'] }));

  // VO-O09: testimonial. Published quotes are research; they are not reusable without the customer's permission.
  const quotes = p.testimonials || [];
  if (quotes.length) out.push(mk('VO-O09', 'supported', { reason: 'Published customer quotes were found; a testimonial video would need the customer’s agreement.', evidence: quotes.slice(0, 2).map((f) => ev(f, `Published quote${f.value.attribution ? ` from ${f.value.attribution}` : ''}`)), limitations: ['Do not reuse a quote or a name without the customer’s permission.', 'No testimonial is invented or paraphrased.'] }));

  // VO-O14: service categories grouped by the web address's folder (e.g. /services/drains/..). Only a grouping that is actually in the sources.
  const groups = new Map();
  for (const s of p.services || []) {
    let seg = '';
    try { const parts = new URL(s.sourceUrl).pathname.split('/').filter(Boolean); seg = parts.length >= 2 ? parts[parts.length - 2] : ''; } catch { seg = ''; }
    if (seg && !/^(services?|what-we-do|solutions|treatments?)$/i.test(seg)) groups.set(seg, [...(groups.get(seg) || []), s]);
  }
  if (groups.size) {
    const [cat, items] = [...groups.entries()].sort((a, b) => b[1].length - a[1].length)[0];
    out.push(mk('VO-O14', 'supported', { reason: `${items.length} services sit under “${cat}” on the site.`, evidence: items.slice(0, 3).map((f) => ev(f, `Service: ${f.value.name}`)), limitations: ['Grouped by the page address; the site may group them differently.', 'No performance claim is made.'] }));
  }
  // VO-O13 credibility: awards, qualifications, memberships and a published rating, only as the business's own schema.org data says them. Never a claim of yours.
  const creds = p.credentials || [];
  if (creds.length) out.push(mk('VO-O13', 'supported', { reason: `${creds.length} award, qualification, membership or rating published by the business.`, evidence: creds.slice(0, 3).map((f) => ev(f, `${f.value.kind[0].toUpperCase()}${f.value.kind.slice(1)}: ${f.value.text}`)), limitations: ['Published by the business itself and not checked with the awarding body. Say “they publish …”, never state it as fact.', cov] }));
  return out;
}

/** Plain-language summary of one prospect's research, every line traced to a source (VO-P10). Deterministic; no generated claims. */
export function summarize(profile) {
  const p = profile; if (!p) return [];
  const lines = [];
  const add = (label, fact, text) => { if (fact) lines.push({ label, text, sourceUrl: fact.sourceUrl, discoveredAt: fact.discoveredAt, ...(fact.inferred ? { inferred: true } : {}) }); };
  add('Business', p.businessName, p.businessName?.value);
  for (const l of (p.locations || []).slice(0, 3)) add('Location', l, l.value.address || l.value.name);
  for (const c of (p.contacts || []).slice(0, 6)) add(c.value.kind.startsWith('social:') ? `Social (${c.value.kind.slice(7)})` : c.value.kind === 'email' ? 'Email' : 'Phone', c, c.value.value);
  for (const x of (p.products || []).slice(0, 3)) add('Product', x, x.value.name);
  for (const x of (p.services || []).slice(0, 3)) add('Service', x, x.value.name);
  for (const x of (p.offers || []).slice(0, 2)) add('Offer (unreviewed)', x, x.value.title);
  return lines;
}
