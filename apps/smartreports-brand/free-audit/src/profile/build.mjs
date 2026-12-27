// The normalised business profile: everything the audit learned about the business, in one shape that reports, proposals and marketing content can
// reuse. Every field says where it came from, when, and whether it was found, looked for and not found, or could not be looked for ("unavailable").
// Nothing is filled in from outside the audit; an empty field stays empty.
import { INDUSTRIES } from '../public/sources.mjs';

const cut = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const empty = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
export const PROFILE_VERSION = 1;

export function buildProfile(report, extras = {}, input = {}) {
  const at = report.startedAt || new Date().toISOString();
  const home = report.finalUrl || report.url || '';
  const cat = (id) => (report.categories || []).find((c) => c.id === id);
  const data = (id) => (cat(id) && cat(id).data) || {};
  // A field is "unavailable" when the check that would have found it crashed, or (for the public footprint) the public lookups were switched off;
  // "not_found" when the check ran and found nothing. A check that has nothing to report may leave no card at all, which also means "not found".
  const ran = (id) => (id === 'footprint' ? Boolean(cat(id)) : true) && !(cat(id) && cat(id).data && cat(id).data.error);
  const fld = (value, source, checkId) => ({ value: empty(value) ? null : value, availability: checkId && !ran(checkId) ? 'unavailable' : empty(value) ? 'not_found' : 'found', source: source || null, collectedAt: at });
  const local = data('local'); const seo = data('seo'); const offer = data('offerings'); const conv = data('conversion'); const content = data('content');
  const brand = data('brand'); const images = data('images'); const rep = data('reputation'); const social = data('social'); const foot = data('footprint'); const tech = data('technology');
  const kindTag = input.industry && INDUSTRIES.find((i) => i.tag === input.industry);
  const industry = kindTag ? { value: kindTag.plural, from: 'chosen by you' } : local.schema ? { value: cut(local.schema, 60), from: 'the site’s structured data' } : foot.kind ? { value: foot.kind, from: 'worked out from the site' } : null;
  const name = local.name || input.name || null;
  // The map lookups can fail (timeout, refusal) while the footprint check as a whole still returns; then "no competitors" means "could not look", not "none found".
  const mapFailed = (foot.skipped || []).some((s) => /^OpenStreetMap/.test(String(s)));
  const competitors = (foot.competitors || []).map((c) => ({ name: cut(c.name, 100), website: cut(c.website, 200), phone: cut(c.phone, 40), distanceM: c.distanceM === undefined ? null : c.distanceM }));

  return {
    version: PROFILE_VERSION, collectedAt: at, url: cut(home, 300), host: cut(report.host, 80),
    input: { name: cut(input.name, 80), industry: kindTag ? kindTag.tag : '', place: cut(input.place, 100), radiusKm: input.radiusKm || null },
    identity: {
      name: fld(name ? cut(name, 100) : null, local.name ? home : input.name ? 'entered by you' : null, local.name || !input.name ? 'local' : null),
      description: fld(cut(seo.description, 300), home, 'seo'),
      industry: { ...fld(industry && industry.value, industry && industry.from === 'chosen by you' ? 'entered by you' : home, industry && industry.from === 'chosen by you' ? null : 'local'), basis: industry ? industry.from : null },
      registered: fld(foot.identity ? { gleif: foot.identity.gleif && cut(foot.identity.gleif.name, 100), wikidata: foot.identity.wikidata && cut(foot.identity.wikidata.label || foot.identity.wikidata.name, 100) } : null, 'GLEIF and Wikidata public records', 'footprint'),
    },
    locations: fld(local.address ? [{ address: cut(local.address, 200), mapped: Boolean(foot.geo), mapLabel: foot.geo ? cut(foot.geo.label, 140) : null }] : (input.place ? [{ address: cut(input.place, 200), mapped: Boolean(foot.geo), mapLabel: foot.geo ? cut(foot.geo.label, 140) : null, enteredByYou: true }] : null), local.address ? home : input.place ? 'entered by you' : null, local.address || !input.place ? 'local' : null),
    contact: { phones: fld((local.phones || []).slice(0, 4).map((x) => cut(x, 40)), home, 'local'), emails: fld((local.emails || []).slice(0, 4).map((x) => cut(x, 100)), home, 'local'), hours: fld(local.hours === 'published' ? 'published on the site' : local.hours === 'on page' ? 'shown in the text of a page on the site' : null, home, 'local') },
    offerings: {
      services: fld((offer.services || []).map((x) => cut(typeof x === 'string' ? x : x && x.name, 80)), home, 'offerings'),
      products: fld((offer.products || []).map((x) => cut(typeof x === 'string' ? x : x && x.name, 80)), home, 'offerings'),
      prices: fld((offer.prices || []).slice(0, 12), home, 'offerings'),
      offers: fld((offer.offers || []).map((x) => cut(x, 120)), home, 'offerings'),
    },
    media: {
      logo: fld(brand.logo || images.logo, brand.logo || images.logo || home, 'brand'),
      photos: fld(extras.photos, home, 'brand'),
      brandColors: fld((report.palette || []).map((p) => p.hex), home, 'brand'),
      fonts: fld((brand.fonts || []).map((f) => cut(f.name, 40)), home, 'brand'),
      shareImage: fld(images.share, home, 'images'),
    },
    marketing: {
      headlines: fld(extras.headlines, home, 'seo'),
      callsToAction: fld((conv.ctas || []).map((x) => cut(x, 80)), home, 'conversion'),
      bookingLinks: fld(extras.bookingLinks, home, 'conversion'),
      purchaseLinks: fld(extras.purchaseLinks, home, 'conversion'),
      testimonials: fld((rep.examples || []).slice(0, 5).map((e) => cut(e.text, 240)), home, 'reputation'),
      videos: fld(content.videos && (content.videos.embeds || content.videos.files) ? { embeds: content.videos.embeds, files: content.videos.files, kinds: content.videos.kinds } : null, home, 'content'),
      faqs: fld(extras.faqs, home, 'content'),
    },
    digital: {
      socialProfiles: fld((social.profiles || []).map((p) => ({ platform: cut(p.platform, 30), url: cut(p.url, 300) })), home, 'social'),
      blog: fld(content.blog && (content.blog.feed || content.blog.posts) ? { feed: content.blog.feed, posts: content.blog.posts, latest: content.blog.latest, cadence: content.blog.cadence } : null, content.blog && content.blog.feed ? content.blog.feed : home, 'content'),
      technology: fld(tech.platform || (tech.frameworks && tech.frameworks.length) ? { platform: tech.platform, frameworks: (tech.frameworks || []).slice(0, 6) } : null, home, 'technology'),
    },
    competitors: { ...fld(competitors.slice(0, 8), 'OpenStreetMap (Overpass)', 'footprint'), ...(mapFailed && !competitors.length ? { availability: 'unavailable' } : {}), kind: foot.kind || (kindTag && kindTag.plural) || null, radiusKm: input.radiusKm || 5, note: 'A sample from OpenStreetMap; coverage varies by area.' },
    pagesRead: (report.pages || []).filter((p) => p.status === 200).slice(0, 12).map((p) => cut(p.url, 300)),
  };
}

/** How much of the profile was found: { found, notFound, unavailable, total }. */
export function profileCoverage(profile) {
  const counts = { found: 0, notFound: 0, unavailable: 0, total: 0 };
  const visit = (o) => {
    if (!o || typeof o !== 'object') return;
    if (typeof o.availability === 'string') { counts.total++; if (o.availability === 'found') counts.found++; else if (o.availability === 'not_found') counts.notFound++; else counts.unavailable++; return; }
    for (const v of Object.values(o)) if (v && typeof v === 'object' && !Array.isArray(v)) visit(v);
  };
  visit(profile.identity); visit(profile.locations); visit(profile.contact); visit(profile.offerings); visit(profile.media); visit(profile.marketing); visit(profile.digital); visit(profile.competitors);
  return counts;
}
