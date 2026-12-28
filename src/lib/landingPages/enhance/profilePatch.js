/**
 * Reviewable page patch (VP-013..022, VP-034 as an undoable transaction).
 *
 * buildProposals(profile, puckData)   what the profile would change in THIS page, field by field: old value, new
 *                                     value, where it came from, and whether it may be applied yet.
 * applyProposals(data, proposals, ids, { manualPaths })
 *                                     writes only the chosen proposals, skips conflicts and manual edits, and hands
 *                                     back `previous` so the editor can undo the whole thing in one step.
 *
 * Existing Puck components and their existing props are written first. When a design has no place for approved
 * products, services, team, events, ratings or extra pictures and `opts.insert` is on, a ProfileCards / ImageGallery
 * section (puck/profileBlocks.jsx) is added before the closing sections; without `insert` they are reported as unplaced.
 * The sender's conversion buttons and links (CtaBar url, hero buttons, the timed video button, the lead form) are never
 * touched. All text is stripped of markup and {{token}} markers, links and pictures must be https. Nothing here publishes anything.
 */
import { ICON_KEYS } from '../siteIcons.js';
import { rankAssetsForRole } from './assetIntel.js';
import { cleanPhone, contrastRatio } from '../templates.js';
import { planBrandColours } from './brand.js';
import { assetKey, ratingLabel } from './businessProfile.js';
import { videoPlayerSource, videoKindLabel, offerStatus, offerIsLive, offerStatusLabel, validatePhone, countryHint, contactDisplay, PROVIDER_LABEL } from './factUtils.js';
import { plainText, httpsLink } from './profileBlocks.js';
import { CATALOG_KINDS, approvedCatalog, buildSection, catalogTargets, readMarker, isStillAuto, selectionFromMarker, AUTO_KEY } from './catalogItems.js';
import { extraTarget, buildExtra, newExtraBlock, extraBlockId, extraStillAuto, EXTRA_LABEL } from './extraSections.js';
import { choosePrimary, addressKey } from './locations.js';
import { planLogos, LOGO_AUTO_KEY, LOGO_SLOT_LABEL, LOGO_PROPS, logoCandidates, designOwnedLogo } from './logos.js';
import { isUsable as quoteUsable, isAnonymousName, ratingText, aggregateShowable, PLATFORM_LABEL } from './testimonials.js';

const clone = (v) => JSON.parse(JSON.stringify(v ?? null));
const clip = (v, n) => plainText(v, n);
const BLOCK_ANCHORS = ['ContactBand', 'CtaBar', 'Footer'];   // new sections go before the first of these
const HEX6 = /^#[0-9a-f]{6}$/i;

/**
 * THE SENDER'S OWN DESTINATIONS. A page has two kinds of contact detail: the prospect business's (found by discovery, reviewed and approved by the owner) and the
 * sender's (the booking link, the button links, the lead form's destination, the sender's phone and email). Discovery only ever fills the first kind. Any prop whose
 * name says it is a link, address, form target or phone/email of the page's own conversion path is sender-owned, and no proposal may write to it:
 * `isSenderOwnedPath` keeps such a proposal from being built, `applyProposals` refuses it if one is handed in, and `restoreSenderOwned` puts back anything
 * that changed (appended items in a list are fine; an existing item's link is not).
 */
export const SENDER_OWNED_KEY = /^(?:url|href|link|buttonUrl|ctaUrl|ctaHref|primaryUrl|secondaryUrl|bookingUrl|calendarUrl|checkoutUrl|afterSubmitUrl|loginUrl|redirectUrl|formAction|action|webhook\w*|destination|replyTo|senderPhone|senderEmail|toEmail|notifyEmail|phone|email|tel|mailto|slotVideoCtaUrl|viewerCues|formOptions)$/i;
export const isSenderOwnedPath = (path) => String(path).split('#')[1]?.split(/\.|\[|\]/).filter(Boolean).some((k) => SENDER_OWNED_KEY.test(k)) || false;

/** `after` with every sender-owned value of an existing component put back to what `before` had. Returns a copy; never throws. */
export function restoreSenderOwned(before, after) {
  const fix = (b, a) => {
    if (Array.isArray(a) && Array.isArray(b)) return a.map((x, i) => (i < b.length ? fix(b[i], x) : x));
    if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
      const out = { ...a };
      Object.keys(b).forEach((k) => { out[k] = SENDER_OWNED_KEY.test(k) ? b[k] : (k in a ? fix(b[k], a[k]) : b[k]); });
      Object.keys(a).forEach((k) => { if (SENDER_OWNED_KEY.test(k) && !(k in b)) delete out[k]; });
      return out;
    }
    return a;
  };
  try {
    const out = clone(after);
    const was = new Map(componentsOf(before).map((c) => [c.props?.id, c]));
    componentsOf(out).forEach((c) => {
      const w = was.get(c.props?.id);
      if (!w || w.type !== c.type) return;
      const ours = c.props?.[AUTO_KEY] && Array.isArray(c.props.items) ? c.props.items : null;   // an automatically filled section holds the business's own approved items: their approved links stay
      c.props = fix(w.props, c.props);
      if (ours) c.props.items = ours;
    });
    return out;
  } catch { return after; }
}

/** Every component in the page (including those nested in Grid-like slots), with the id it can be found by. */
export function componentsOf(data) {
  const out = [];
  const walk = (list) => (Array.isArray(list) ? list : []).forEach((c) => {
    if (!c || typeof c.type !== 'string') return;
    out.push(c);
    Object.values(c.props || {}).forEach((v) => { if (Array.isArray(v) && v.length && v.every((x) => x && typeof x.type === 'string' && x.props)) walk(v); });
  });
  walk(data?.content);
  return out;
}

export const findComponent = (data, id) => componentsOf(data).find((c) => c.props?.id === id) || null;

/** Read "id#prop", "id#prop[2].title" or "root#accent" from the page data. */
export function getAt(data, path) {
  const [id, rest] = String(path).split('#');
  const holder = id === 'root' ? data?.root : findComponent(data, id);
  const target = holder?.props;
  if (!target || !rest) return undefined;
  return rest.split(/\.|\[|\]/).filter(Boolean).reduce((o, k) => (o == null ? undefined : o[k]), target);
}

function setAt(data, path, value) {
  const [id, rest] = String(path).split('#');
  const holder = id === 'root' ? data?.root : findComponent(data, id);
  if (!holder?.props || !rest) return false;
  const keys = rest.split(/\.|\[|\]/).filter(Boolean);
  let o = holder.props;
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (o[keys[i]] == null) o[keys[i]] = /^\d+$/.test(keys[i + 1]) ? [] : {};
    o = o[keys[i]];
  }
  o[keys[keys.length - 1]] = value;
  return true;
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const factValue = (f) => (f && typeof f === 'object' && 'value' in f ? f.value : null);
const provenanceOf = (f) => (f ? { sourceUrl: f.sourceUrl || '', method: f.method || 'unknown', kind: f.kind || 'observed', observedAt: f.observedAt || '' } : { sourceUrl: '', method: 'unknown', kind: 'suggested', observedAt: '' });

let seq = 0;
const proposal = (o) => ({ status: 'proposed', warnings: [], approved: false, ...o, id: `p${(seq += 1)}-${String(o.path).replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}` });

/** The component data of a section this module may add (props are the ones its Puck fields edit). */
const newBlock = (type, role, props) => ({ type, props: { id: `${type === 'ProfileCards' ? 'pc' : 'ig'}-${role}`, ...props } });

/** Days between two ISO dates; used to refuse expired offers. */
const expired = (endsAt, now) => { const t = Date.parse(`${endsAt}T23:59:59Z`); return Number.isFinite(t) && t < now; };

/**
 * @param {object} profile  from normalizeDiscovery (items carry `approved`, `rights`, `permission`)
 * @param {object} puckData the page's Puck data
 * @param {{now?:number, useSuggestions?:boolean, mode?:'light'|'dark', insert?:boolean, prefer?:{locationId?:string, branch?:string, city?:string}}} [opts]  `prefer`: the page's chosen branch / city; the matching approved location is the primary one  `insert`: add a ProfileCards / ImageGallery section when the design has no place for approved items
 * @returns {{proposals:object[], unplaced:{what:string, why:string}[]}}
 */
export function buildProposals(profile, puckData, opts = {}) {
  const now = opts.now ?? Date.now();
  const useSuggestions = opts.useSuggestions !== false;
  const insert = opts.insert === true;
  const comps = componentsOf(puckData);
  const first = (type) => comps.filter((c) => c.type === type);
  const out = [];
  const unplaced = [];
  const biz = profile?.business || {};
  const name = clip(factValue(biz.name), 120);
  const add = (o) => {
    if (isSenderOwnedPath(o.path) || (o.also || []).some((a) => isSenderOwnedPath(a.path))) return;   // never a sender-owned destination (see SENDER_OWNED_KEY)
    const old = getAt(puckData, o.path);
    const also = (o.also || []).map((a) => ({ ...a, old: getAt(puckData, a.path) }));
    if (!same(old, o.next) || also.some((a) => !same(a.old, a.next))) {
      // `opts.original` (the design's own starting data): wording the owner already changed from the design's text is theirs, so a profile change to it is offered but never ticked by default.
      const orig = opts.original ? getAt(opts.original, o.path) : undefined;
      const theirs = o.group === 'copy' && typeof old === 'string' && old.trim() && typeof orig === 'string' && old !== orig;
      out.push(proposal({ old, ...o, ...(theirs ? { warnings: [...(o.warnings || []), 'You changed these words. Applying this replaces them.'] } : {}), ...(also.length ? { also } : {}) }));
    }
  };

  // ---- brand slots (the same slots applyCustomerToPuck owns)
  const nav = first('NavBar')[0];
  if (nav && name) add({ path: `${nav.props.id}#brand`, label: 'Menu bar: business name', group: 'brand', next: name, source: provenanceOf(biz.name) });
  // Logos (VP-023 / VP-024): the approved logo picture(s) in the design's logo fields (menu bar, hero, footer), each with its own size limit, alt text (the business name)
  // and a backing chip when the logo and the background would not contrast. A hand-placed logo is a warning, not a silent replacement. Only approved, rights-cleared pictures.
  const logoAssets = logoCandidates(profile, { approvedOnly: true });
  const logoPlan = planLogos(profile, puckData, { brandColour: (profile?.brand?.colors || []).find((c) => HEX6.test(c)) });
  logoPlan.forEach((lp) => {
    const a = logoAssets.find((x) => x.id === lp.assetId);
    const holder = comps.find((c) => c.props?.id === lp.id);
    const hand = !!String(holder?.props?.logo || '').trim() && !designOwnedLogo(holder.props.logo) && !holder.props?.[LOGO_AUTO_KEY];
    const also = LOGO_PROPS.filter((k) => k !== 'logo').map((k) => ({ path: `${lp.id}#${k}`, next: lp.props[k] ?? '' })).filter((x) => !(x.next === '' && (getAt(puckData, x.path) ?? '') === ''));
    also.push({ path: `${lp.id}#${LOGO_AUTO_KEY}`, next: lp.marker });
    add({ path: `${lp.id}#logo`, label: lp.slot === 'header' ? 'Menu bar: logo' : `${LOGO_SLOT_LABEL[lp.slot]}: logo`, group: 'brand', next: lp.props.logo, source: provenanceOf(a?.provenance), itemIds: [lp.assetId], also,
      warnings: hand ? ['This replaces a logo address you put in this design.'] : [], notes: lp.warnings, logo: { slot: lp.slot, assetId: lp.assetId, by: lp.by, reason: lp.reason, backing: lp.props.logoBacking || '' } });
  });
  // No approved logo for a slot: a design's own SAMPLE logo picture (the stock "/landing-art/" brand mark) must not stand in for the business, so it is replaced by the
  // business name (the menu bar shows its brand text when there is no logo). A logo the owner typed, a {{companylogo}} token and a slot with an approved logo are never touched.
  if (name) {
    const planned = new Set(logoPlan.map((l) => l.id));
    comps.filter((c) => ['NavBar', 'Hero', 'Footer'].includes(c.type) && c.props?.id && !planned.has(c.props.id) && /^\/landing-art\//.test(String(c.props.logo || '').trim())).forEach((c) => {
      add({ path: `${c.props.id}#logo`, label: `${c.type === 'NavBar' ? 'Menu bar' : c.type}: sample logo replaced by the business name`, group: 'brand', next: '', source: provenanceOf(biz.name), notes: ['No approved logo was found, so the business name is shown instead of the design\'s sample logo.'] });
    });
  }
  const offColours = (profile?.brand?.rejectedColors || []).map((x) => String(x).toLowerCase());
  const colourPlan = planBrandColours((profile?.brand?.colors || []).filter((c) => !offColours.includes(String(c).toLowerCase())), puckData?.root?.props || {});
  if (colourPlan.accent && puckData?.root?.props) {
    // VP-025: a site colour that already reads is used as is; otherwise the primary colour is darkened (or lightened on a dark page) just enough to reach 4.5:1 (it is also used as text).
    add({ path: 'root#accent', label: 'Page accent colour', group: 'brand', next: colourPlan.accent.toLowerCase(), source: provenanceOf({ ...biz.name, method: 'css', kind: 'observed' }), warnings: colourPlan.adjusted ? [`Your site colour ${colourPlan.from} was too hard to read on this page, so it was adjusted to ${colourPlan.accent} (${colourPlan.contrast}:1).`] : [] });
  }

  // ---- headline and description (observed text first, clearly labelled suggestion otherwise)
  const hero = first('Hero')[0];
  if (hero) {
    const tag = clip(factValue(biz.tagline), 160);
    const hl = (profile?.headlines || []).find((h) => ['h1', 'hero', 'headline'].includes(h.kind) && clip(h.text, 160)) || (profile?.headlines || []).find((h) => clip(h.text, 160));
    if (!tag && hl) add({ path: `${hero.props.id}#headline`, label: 'Hero headline (from your website)', group: 'copy', next: clip(hl.text, 160), source: provenanceOf(hl.provenance), itemIds: [hl.id] });
    else if (tag) add({ path: `${hero.props.id}#headline`, label: 'Hero headline', group: 'copy', next: tag, source: provenanceOf(biz.tagline) });
    else if (name && useSuggestions) add({ path: `${hero.props.id}#headline`, label: 'Hero headline (suggestion)', group: 'copy', next: `Welcome to ${name}`, source: { sourceUrl: '', method: 'unknown', kind: 'suggested', observedAt: '' }, warnings: ['A starting point we wrote. Edit it before publishing.'] });
    const desc = clip(factValue(biz.description), 300);
    if (desc) add({ path: `${hero.props.id}#subhead`, label: 'Hero description', group: 'copy', next: desc, source: provenanceOf(biz.description) });
    else if (hl && clip(hl.subtext, 300)) add({ path: `${hero.props.id}#subhead`, label: 'Hero description (from your website)', group: 'copy', next: clip(hl.subtext, 300), source: provenanceOf(hl.provenance), itemIds: [hl.id] });
    // Approved selling points become the tick list under the headline (opt-in when it would replace words already there).
    const points = (profile?.sellingPoints || []).map((sp) => ({ sp, text: clip(sp.text, 90) })).filter((x) => x.text).slice(0, 4);
    if (points.length) {
      const had = (hero.props.bullets || []).some((b) => clip(b?.text, 90));
      add({ path: `${hero.props.id}#bullets`, label: 'Hero tick list (selling points)', group: 'copy', next: points.map((x) => ({ text: x.text })), source: provenanceOf(points[0].sp.provenance), itemIds: points.map((x) => x.sp.id), warnings: had ? ['Replaces the tick list under the headline.'] : [] });
    }
  } else if (factValue(biz.tagline) || factValue(biz.description)) unplaced.push({ what: 'Headline and description', why: 'This design has no Hero section. Pick a design that does, or paste the text into a text block.' });

  // ---- about text: the first heading-and-text block (opt-in: it replaces the design's own wording there)
  const textBlock = first('TextBlock')[0];
  const about = clip(factValue(biz.description), 400);
  if (textBlock && about && name) {
    add({ path: `${textBlock.props.id}#title`, label: 'Text block heading', group: 'copy', next: `About ${name}`.slice(0, 120), source: { sourceUrl: '', method: 'unknown', kind: 'suggested', observedAt: '' }, warnings: ['A heading we wrote. It replaces the design\'s own heading.'] });
    add({ path: `${textBlock.props.id}#text`, label: 'Text block (about the business)', group: 'copy', next: about, source: provenanceOf(biz.description), warnings: ['Replaces the design\'s own text in this block.'] });
  }

  // ---- services / products: a feature-card section, else (with `insert`) a ProfileCards section with pictures and prices.
  // The items come from catalogItems.js (VP-017/018): approved ones only, no duplicates, the owner's pick and order (read back from the section's own
  // `autoFilled` marker when it has one), a prospect-fit item pinned first, capped to what fits. Filling a section also marks it `autoFilled` (applyProposals).
  const rightsOk = (a) => a && !a.rejected && !a.broken && ['owned', 'licensed'].includes(a.rights);
  const assetFor = (url) => { const k = assetKey(url); return k ? (profile?.assets || []).find((a) => a.type !== 'video' && rightsOk(a) && assetKey(a.url) === k) : null; };
  // The first of an item's pictures the owner approved (and cleared the rights for): its main picture, else another one it published, else one the crawl linked to it.
  const pictureOf = (s, coll) => {
    for (const u of [s.image, ...(s.images || [])]) { const a = assetFor(u); if (a) return a; }
    return (profile?.assets || []).find((a) => a.type !== 'video' && rightsOk(a) && a.linkedTo && a.linkedTo.coll === coll && a.linkedTo.id === s.id) || null;
  };
  const priceOf = (s) => (s.price != null ? (s.priceText || `${s.currency || ''} ${s.price}`.trim()) : '');   // only a price the page published (or the owner typed)
  const catalogOpt = opts.catalog || {};
  const targets = catalogTargets(comps, { kinds: CATALOG_KINDS.filter((k) => approvedCatalog(profile, k).length), cards: CATALOG_KINDS.filter((k) => catalogOpt[k]?.layout === 'cards') });
  const asProfileCards = (role, heading, list, label, group = 'sections', mk, limit = 8) => {
    const items = list.slice(0, limit).map(mk).filter((c) => c.title || c.text);
    if (!items.length) return true;
    const own = first('ProfileCards').find((c) => c.props.role === role);
    const src = provenanceOf(list[0]?.provenance);
    const itemIds = list.slice(0, limit).map((x) => x.id).filter(Boolean);
    if (own) { add({ path: `${own.props.id}#items`, label, group, next: items, source: src, itemIds }); return true; }
    if (!insert) return false;
    const blk = newBlock('ProfileCards', role, { role, title: heading, text: '', items: [] });
    out.push(proposal({ path: `${blk.props.id}#items`, label: `${label} (new section)`, group, old: undefined, next: items, source: src, itemIds, insert: { block: blk, before: BLOCK_ANCHORS } }));
    return true;
  };
  const catalog = (kind, heading, noun, label) => {
    const target = targets[kind];
    if (!target) return;
    const holder = target.id ? comps.find((c) => c.props?.id === target.id) : null;
    const sel = catalogOpt[kind] || selectionFromMarker(holder?.props) || {};
    const sec = buildSection(profile, kind, target, sel, { now });
    if (!sec.items.length) return;
    const src = provenanceOf(approvedCatalog(profile, kind)[0]?.provenance);
    const meta = { catalog: { kind, section: target.type === 'FeaturesCard' ? 'cards' : 'section', shown: sec.shown, total: sec.total, hidden: sec.hidden, mode: sec.mode, pinned: sec.pinned.length }, autoFill: { ...sec.marker } };
    const hand = holder && readMarker(holder.props) && !isStillAuto(holder.props);   // the owner changed this section by hand since it was filled
    const warnings = hand ? ['You changed this section by hand. Applying it replaces your changes.'] : [];
    if (target.id) {
      add({ path: `${target.id}#items`, label, group: 'sections', next: sec.items, source: src, itemIds: sec.ids, warnings, ...meta });
      return;
    }
    if (!insert) { unplaced.push({ what: noun, why: noun === 'Services' ? 'This design has no feature-card section for them.' : 'This design has no feature-card section left for them.' }); return; }
    const blk = newBlock('ProfileCards', kind, { role: kind, title: heading, text: '', items: [] });
    out.push(proposal({ path: `${blk.props.id}#items`, label: `${label} (new section)`, group: 'sections', old: undefined, next: sec.items, source: src, itemIds: sec.ids, insert: { block: blk, before: BLOCK_ANCHORS }, ...meta }));
  };
  catalog('services', 'Our services', 'Services', 'Services section');
  catalog('products', 'Our products', 'Products', 'Products section');

  // ---- team (name and role only), upcoming events, published ratings (value and count only; never a reviewer's words)
  const team = profile?.team || [];
  if (team.length && !asProfileCards('team', 'Meet the team', team, 'Team section', 'sections', (m) => ({ image: '', imageAlt: '', title: clip(m.name, 100), text: clip(m.role, 120), meta: '', url: '', linkLabel: '' }), 8)) unplaced.push({ what: 'Team', why: 'This design has no section for people.' });
  const upcoming = (profile?.events || []).filter((e) => { const t = Date.parse(e.endDate || e.startDate || ''); return !/cancel/i.test(e.status || '') && !(Number.isFinite(t) && t < now - 864e5); });
  if (upcoming.length && !asProfileCards('events', 'Upcoming events', upcoming, 'Events section', 'sections', (e) => ({ image: '', imageAlt: '', title: clip(e.name, 100), text: clip([e.location, e.description].filter(Boolean).join(' · '), 300), meta: clip([String(e.startDate || '').slice(0, 10), e.endDate && e.endDate !== e.startDate ? String(e.endDate).slice(0, 10) : ''].filter(Boolean).join(' to '), 80), url: httpsLink(e.url), linkLabel: e.url ? 'Details' : '' }), 6)) unplaced.push({ what: 'Events', why: 'This design has no section for events.' });
  const rated = (profile?.ratings || []).filter((r) => typeof r.value === 'number' && (r.kind === 'aggregate' || r.reviewCount || r.ratingCount) && aggregateShowable(r));   // a published aggregate rating is shown only with its count and its source, exactly as published
  if (rated.length && !asProfileCards('ratings', 'What people say about us', rated, 'Ratings section', 'sections', (r) => ({ image: '', imageAlt: '', title: clip(r.label || ratingLabel(r.value, r.best, r.reviewCount), 80), text: clip([r.itemName, r.sourceName && `via ${r.sourceName}`].filter(Boolean).join(' · '), 160), meta: '', url: '', linkLabel: '' }), 4)) unplaced.push({ what: 'Ratings', why: 'This design has no section for ratings.' });

  // ---- locations (approved branches only). The branch that matches the page's chosen city / branch comes first and is the primary one.
  const locOrder = choosePrimary(profile?.locations || [], opts.prefer || {});
  const primaryLoc = locOrder.primary;
  const contactCoversLocations = locOrder.ordered.length >= 2 && (insert || comps.some((c) => c.type === 'ContactDetails'));   // the contact section shows one card per branch (VP-022), so the separate branch cards are not repeated
  if (locOrder.ordered.length && !contactCoversLocations) {
    const locCard = (l) => ({ image: '', imageAlt: '', title: clip(l.name, 100), text: clip([l.address, l.hours && `Hours: ${l.hours}`, l.phone, l.email].filter(Boolean).join(' · '), 300), meta: l === primaryLoc ? 'Your nearest branch' : '', url: httpsLink(l.mapUrl || l.pageUrl), linkLabel: l.mapUrl ? 'Get directions' : l.pageUrl ? 'Branch page' : '' });
    if (!asProfileCards('locations', 'Our locations', locOrder.ordered, 'Locations section', 'contact', locCard, 6)) unplaced.push({ what: 'Locations', why: 'This design has no section for branches.' });
  }

  // ---- pictures, FAQ and offers (VP-019..021): one section each, from what the owner approved, picked / ordered / pinned like products and services
  const EXTRA_COLL = { gallery: 'assets', faqs: 'faqs', offers: 'offers', contact: 'contacts' };
  const extraSection = (kind, { exclude = [] } = {}) => {
    const target = extraTarget(comps, kind);
    const holder = target.id ? comps.find((c) => c.props?.id === target.id) : null;
    const sel = catalogOpt[kind] || selectionFromMarker(holder?.props) || {};
    const sec = buildExtra(profile, kind, sel, { comps, now, exclude, prefer: opts.prefer });
    if (!sec.rows.length) return false;
    const first0 = (profile?.[EXTRA_COLL[kind]] || []).find((x) => x.id === sec.ids[0]) || (kind === 'contact' ? (profile?.contacts || [])[0] || (profile?.locations || [])[0] : null);
    const src = provenanceOf(first0?.provenance || (kind === 'contact' ? (biz.phone || biz.email || biz.address) : null));
    const group = kind === 'gallery' ? 'gallery' : kind === 'contact' ? 'contact' : 'sections';
    const label = `${EXTRA_LABEL[kind]} section`;
    const meta = { catalog: { kind, section: 'section', shown: sec.shown, total: sec.total, hidden: sec.hidden, mode: sec.mode, pinned: sec.pinned.length }, autoFill: { ...sec.marker } };
    const layout = kind === 'gallery' && ['grid', 'carousel', 'masonry'].includes(sel.layout) ? sel.layout : '';
    const alsoFor = (id) => [{ path: `${id}#total`, next: sec.extra.total }, ...(layout ? [{ path: `${id}#layout`, next: layout }] : []), ...(kind === 'contact' ? [{ path: `${id}#name`, next: sec.extra.name || '' }, ...(catalogOpt.contact?.protect === 'yes' ? [{ path: `${id}#protect`, next: 'yes' }] : [])] : [])];
    const hand = holder && readMarker(holder.props)?.kind === kind && !extraStillAuto(holder.props);
    if (target.id) {
      add({ path: `${target.id}#${sec.prop}`, label, group, next: sec.rows, source: src, itemIds: sec.ids, warnings: hand ? ['You changed this section by hand. Applying it replaces your changes.'] : [], also: alsoFor(target.id), ...meta });
      return true;
    }
    if (!insert) return false;
    const blk = newExtraBlock(kind, extraBlockId(kind), [], {}, undefined, { layout, protect: catalogOpt.contact?.protect });
    out.push(proposal({ path: `${blk.props.id}#${sec.prop}`, label: `${label} (new section)`, group, old: undefined, next: sec.rows, source: src, itemIds: sec.ids, insert: { block: blk, before: BLOCK_ANCHORS }, also: alsoFor(blk.props.id), ...meta }));
    return true;
  };

  // ---- FAQ (approved pairs word for word; suggested questions are never auto-filled): the design's own question card, else (with `insert`) an accordion section
  if ((profile?.faqs || []).length && !extraSection('faqs')) unplaced.push({ what: 'FAQ', why: 'This design has no FAQ section.' });

  // ---- offers (approved ones only; the words, discount, price and dates are the ones the site published; an ended offer is never put on a page, an offer that has
  // not started yet is put on it WITH its start date so the page itself shows it only from then; a countdown exists only for a real published end date)
  const bar = first('CtaBar')[0];
  const offers = profile?.offers || [];
  if (offers.length) {
    const statusOf = (x) => offerStatus(x, now);
    const liveNow = offers.filter((x) => offerIsLive(x, now));
    const runnable = offers.filter((x) => statusOf(x) !== 'expired');   // live now, or starting later
    const o = liveNow[0] || runnable[0] || offers[0];
    const isExpired = statusOf(o) === 'expired';
    const startsLater = statusOf(o) === 'upcoming';
    const when = startsLater ? ` (starts ${o.startsAt})` : '';
    const dayEnd = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? d : '');
    const line = (x) => clip([x.name, x.discount && !String(x.name).toLowerCase().includes(String(x.discount).toLowerCase()) ? x.discount : '', x.terms].filter(Boolean).join(' — '), 140);
    const blockedWhy = isExpired ? `This offer ended on ${o.endsAt}.` : '';
    if (bar) {
      add({ path: `${bar.props.id}#text`, label: `Offer banner text${when}`, group: 'sections', next: line(o), source: provenanceOf(o.provenance), itemIds: [o.id], status: isExpired ? 'blocked' : 'proposed', reason: blockedWhy,
        warnings: !isExpired && o.validity === 'unknown' ? ['No end date was found on the site. Check the offer is still running.'] : [],
        also: isExpired ? [] : [{ path: `${bar.props.id}#offerFrom`, next: dayEnd(o.startsAt) }, { path: `${bar.props.id}#offerUntil`, next: dayEnd(o.endsAt) }] });
    }
    // The dedicated offer section: approved offers that are running NOW, as cards (each carries its own published window, so the page hides one when it ends).
    if (!runnable.length) unplaced.push({ what: 'Offer', why: `Every approved offer has ended${o.endsAt ? ` (the latest on ${o.endsAt})` : ''}.` });
    else if (liveNow.length && !extraSection('offers') && !bar) unplaced.push({ what: 'Offer', why: 'This design has no banner or card section for it.' });
    // A countdown and a packages section's offer clock exist only for a REAL published end date. An offer with none gets no clock: a sample deadline the design carries is cleared.
    const ends = dayEnd(o.endsAt) ? `${o.endsAt}T23:59:00Z` : '';
    const clock = first('Countdown')[0];
    const blockedFields = { status: isExpired ? 'blocked' : 'proposed', reason: blockedWhy };
    if (clock && !isExpired) {
      if (ends) add({ path: `${clock.props.id}#endsAt`, label: `Countdown deadline${when}`, group: 'sections', next: ends, source: provenanceOf(o.provenance), itemIds: [o.id], ...blockedFields, also: [{ path: `${clock.props.id}#offerFrom`, next: dayEnd(o.startsAt) }] });
      else if (String(clock.props.endsAt || '').trim()) add({ path: `${clock.props.id}#endsAt`, label: 'Countdown removed (this offer has no published end date)', group: 'sections', next: '', source: provenanceOf(o.provenance), itemIds: [o.id], warnings: ['The website gave no end date, so no countdown is shown. This clears the deadline already on the page.'] });
    } else if (clock && ends) add({ path: `${clock.props.id}#endsAt`, label: 'Countdown deadline', group: 'sections', next: ends, source: provenanceOf(o.provenance), itemIds: [o.id], ...blockedFields });
    const pack = first('PackagesCard')[0];
    if (pack && !isExpired) {
      if (ends) {
        add({ path: `${pack.props.id}#offerEndsAt`, label: `Packages: offer deadline${when}`, group: 'sections', next: ends, source: provenanceOf(o.provenance), itemIds: [o.id], ...blockedFields, also: [{ path: `${pack.props.id}#offerFrom`, next: dayEnd(o.startsAt) }] });
        add({ path: `${pack.props.id}#offerLabel`, label: 'Packages: offer name', group: 'sections', next: clip(o.name, 60), source: provenanceOf(o.provenance), itemIds: [o.id], ...blockedFields });
      } else if (String(pack.props.offerEndsAt || '').trim()) add({ path: `${pack.props.id}#offerEndsAt`, label: 'Packages: offer clock removed (no published end date)', group: 'sections', next: '', source: provenanceOf(o.provenance), itemIds: [o.id], warnings: ['The website gave no end date, so no offer clock is shown. This clears the deadline already on the page.'] });
    } else if (pack && ends) {
      add({ path: `${pack.props.id}#offerEndsAt`, label: 'Packages: offer deadline', group: 'sections', next: ends, source: provenanceOf(o.provenance), itemIds: [o.id], ...blockedFields });
    }
  }

  // ---- testimonials (need permission)
  const quoteCard = first('QuoteCard')[0];
  const quotes = profile?.testimonials || [];
  if (quotes.length) {
    if (quoteCard) {
      const allowed = quotes.filter(quoteUsable);   // approved, owner permission, and (review platforms) the platform's and the reviewer's permission
      const card = (q) => ({ text: q.quote, name: isAnonymousName(q.by) ? '' : q.by, role: clip([q.authorRole, q.authorCompany].filter(Boolean).join(', '), 100),
        meta: clip([q.rating && q.sourceUrl ? ratingText(q.rating) : '', PLATFORM_LABEL[q.platform] ? `via ${PLATFORM_LABEL[q.platform]}` : ''].filter(Boolean).join(' · '), 80), ...(q.useAuthorImage && q.authorImage ? { avatar: httpsLink(q.authorImage) } : {}) });
      if (allowed.length) add({ path: `${quoteCard.props.id}#quotes`, label: 'Testimonials (permission confirmed)', group: 'sections', next: allowed.slice(0, 4).map(card), source: provenanceOf(allowed[0].provenance), itemIds: allowed.slice(0, 4).map((q) => q.id) });
      else out.push(proposal({ path: `${quoteCard.props.id}#quotes`, label: 'Testimonials', group: 'sections', old: getAt(puckData, `${quoteCard.props.id}#quotes`), next: [], source: provenanceOf(quotes[0].provenance), status: 'blocked', reason: 'Confirm you have the customer’s permission to show each quote.' }));
    } else unplaced.push({ what: 'Testimonials', why: 'This design has no testimonial section.' });
  }

  // ---- gallery pictures (rights reviewed, alt text required)
  const gallery = first('PageImage');
  const pics = rankAssetsForRole((profile?.assets || []).filter((a) => a.type === 'image' && !a.isSiteLogo && !a.rejected && !a.broken && ['product', 'service', 'completed_work', 'storefront', 'office', 'team', 'branded_vehicle', 'brand', 'hero', 'gallery'].includes(a.category)), 'gallery', { profile }).filter((r) => !r.duplicateOf).map((r) => r.asset);   // best fit first (see assetIntel.rankAssetsForRole); near-duplicates left out when measured
  pics.slice(0, gallery.length).forEach((a, i) => {
    const ok = ['owned', 'licensed'].includes(a.rights);
    add({ path: `${gallery[i].props.id}#src`, label: `Picture ${i + 1}`, group: 'gallery', next: httpsLink(a.url), source: provenanceOf(a.provenance), itemIds: [a.id], status: ok ? 'proposed' : 'blocked', reason: ok ? '' : 'Confirm you own or may use this picture.', warnings: a.alt || a.context ? [] : ['No description for screen readers was found. Add one after applying.'] });
    const alt = clip(a.alt || a.context, 120);
    if (ok && alt) add({ path: `${gallery[i].props.id}#alt`, label: `Picture ${i + 1} description`, group: 'gallery', next: alt, source: provenanceOf(a.provenance), itemIds: [a.id] });
  });
  // ---- hero and about pictures (VP-006 / VP-027): the best approved, rights-cleared main picture for the Hero (behind the headline in the photo-story
  // arrangement, else the picture shown before the video plays) and a different one for the first Text + picture section. The Hero and About pictures may also appear in the gallery (a small set of pictures still gives a gallery). Only pictures in `profile.assets` (already reduced to approved + rights-cleared by approvedView) are ever used.
  const imageAssets = (profile?.assets || []).filter((a) => a.type === 'image' && !a.isSiteLogo && a.category !== 'logo' && !a.rejected && !a.broken && ['owned', 'licensed'].includes(a.rights) && httpsLink(a.url));
  const usedPics = [];
  const pictureProposal = (comp, field, role, label, notIds) => {
    if (!comp) return;
    const ranked = rankAssetsForRole(imageAssets.filter((a) => !notIds.includes(a.id)), role, { profile }).filter((r) => !r.duplicateOf).map((r) => r.asset);
    const a = ranked[0];
    if (!a) return;
    add({ path: `${comp.props.id}#${field}`, label, group: 'gallery', next: httpsLink(a.url), source: provenanceOf(a.provenance), itemIds: [a.id], warnings: a.alt || a.context ? [] : ['No description for screen readers was found. Add one after applying.'] });
    usedPics.push(a.id);
  };
  pictureProposal(hero, hero?.props?.variant === 'story' ? 'background' : 'photo', 'hero', 'Hero picture', usedPics);
  const aboutBlock = first('Showcase')[0];
  if (aboutBlock) pictureProposal(aboutBlock, aboutBlock.props.variant === 'band' ? 'background' : 'image', 'gallery', 'About picture', usedPics);
  // The other approved pictures go into one gallery section (the owner picks which, in what order and the layout; the ones above are not repeated).
  const placedIds = pics.slice(0, gallery.length).map((a) => a.id);
  if (!extraSection('gallery', { exclude: placedIds }) && pics.length && !gallery.length && !insert) unplaced.push({ what: 'Pictures', why: 'This design has no picture section. Use the picture picker in a section instead.' });

  // ---- contact details (VP-022): the prospect business's own approved phone, email, address, hours, branches and social links in one section. The sender's booking link,
  // buttons, lead form and own phone / email are never written (SENDER_OWNED_KEY); this section holds none of them.
  if (!extraSection('contact') && (profile?.contacts || []).length + (profile?.locations || []).length + (factValue(biz.phone) || factValue(biz.email) || factValue(biz.address) ? 1 : 0) > 0 && !insert) unplaced.push({ what: 'Contact details', why: 'This design has no contact section for them. Add a Contact details section from the editor.' });

  // ---- an approved, rights-cleared video file into the video player (opt-in: it plays INSTEAD of the page's own video, so it is never ticked for the owner)
  const playable = (profile?.videos || []).map((v) => ({ v, src: videoPlayerSource(v) })).filter((x) => x.src);
  const player = comps.find((c) => c.props && (c.type === 'Hero' || /Video/.test(c.type) || Object.prototype.hasOwnProperty.call(c.props, 'slotVideo')));   // a design's video card keeps `slotVideo` (slotFields) even when the saved data omits the empty prop
  if (playable.length && player) {
    const { v, src } = playable[0];
    const had = String(player.props.slotVideo || '').trim();
    add({ path: `${player.props.id}#slotVideo`, label: `Video player: ${clip(v.title, 60) || videoKindLabel(v)}`, group: 'sections', next: src, source: provenanceOf(v.provenance), itemIds: [v.id], warnings: [had ? 'Replaces the video already in this player.' : 'This video plays instead of the page\'s own video. Tick it only if you want that.'] });
  } else if (playable.length) unplaced.push({ what: 'Video', why: 'This design has no video player section for it.' });

  // ---- contact details into the footer (sender buttons and booking links stay untouched). Only approved details get here (approvedView).
  const foot = first('Footer')[0];
  const approvedContacts = profile?.contacts || [];
  const ofKind = (k) => approvedContacts.filter((c) => c.kind === k);
  const phoneFact = factValue(biz.phone);
  const country = countryHint(factValue(biz.address), profile?.website);
  // Phone numbers: the business's main number first, then the approved extra ones. A number tied to a branch is labelled with the branch; every one is checked
  // (libphonenumber-js) and shown in its national form, and dialled in E.164.
  const locRows = (k) => (primaryLoc ? [primaryLoc] : []).concat(locOrder.ordered.filter((l) => l !== primaryLoc)).filter((l) => l[k]).slice(0, 3);
  const phoneRows = [...(primaryLoc?.phone ? [{ value: primaryLoc.phone, loc: primaryLoc.name }] : []), ...(phoneFact ? [{ value: phoneFact, loc: '' }] : []), ...ofKind('phone').map((c) => ({ value: c.value, loc: c.locationName || '' })), ...locRows('phone').filter((l) => l !== primaryLoc).map((l) => ({ value: l.phone, loc: l.name }))]
    .map(({ value, loc }) => { const r = validatePhone(value, { country }); return r.ok ? { tel: cleanPhone(r.e164 || r.value), shown: r.display, loc: clip(loc, 40) } : null; })
    .filter((r, i, all) => r && r.tel && all.findIndex((x) => x && x.tel === r.tel) === i);
  const phones = phoneRows.map((r) => r.tel);
  const phoneLines = phoneRows.map((r) => (r.loc ? `${r.loc}: ${r.shown}` : r.shown));
  const emails = [...(factValue(biz.email) ? [factValue(biz.email)] : []), ...ofKind('email').map((c) => (c.locationName ? `${clip(c.locationName, 40)}: ${c.value}` : c.value))].map((v) => clip(v, 90)).filter((v, i, all) => v && all.indexOf(v) === i);
  const addresses = [...(primaryLoc?.address ? [primaryLoc.address] : []), ...(factValue(biz.address) ? [factValue(biz.address)] : []), ...locRows('address').filter((l) => l !== primaryLoc).map((l) => `${clip(l.name, 40)}: ${l.address}`), ...ofKind('address').map((c) => (c.locationName && c.label !== c.locationName ? `${clip(c.locationName, 40)}: ${c.value}` : c.value))].map((v) => clip(v, 140)).filter((v, i, all) => { const key = (x) => addressKey(String(x).replace(/^[^:]{1,40}:\s+(?=\d)/, '')); return v && all.findIndex((x) => key(x) === key(v)) === i; });
  const hoursText = [...(primaryLoc?.hours ? [primaryLoc.hours] : []), ...(factValue(biz.hours) ? [factValue(biz.hours)] : []), ...ofKind('hours').map((c) => (c.locationName ? `${clip(c.locationName, 40)}: ${c.value}` : c.value))].map((v) => clip(v, 120)).filter((v, i, all) => v && all.indexOf(v) === i);
  const firstPhone = phones[0] || '';
  if (foot) {
    const phone = phoneRows[0]?.shown || firstPhone;
    const site = String(profile?.website || '').replace(/^https:\/\//, '');
    const text = [name, phone, site].filter(Boolean).join(' · ');
    // A footer that already carries its own phone number or email address is the sender's contact line: the business's line is added after it, never in its place.
    const hadText = String(foot.props.text || '');
    const ownContact = /@|\d[\d\s().-]{6,}\d/.test(hadText);
    if (text) add({ path: `${foot.props.id}#text`, label: ownContact ? 'Footer contact line (added after your own)' : 'Footer contact line', group: 'contact', next: (ownContact && !hadText.includes(text) ? `${hadText} · ${text}` : text).slice(0, 160), source: provenanceOf(biz.phone || biz.name) });
    // Approved social profiles and booking / contact links join the footer links (the ones already there are kept).
    const nice = (k) => clip(k, 20).replace(/^./, (c) => c.toUpperCase());
    const wanted = [
      ...Object.entries(profile?.socialProfiles || {}).map(([k, u]) => ({ label: nice(k), url: httpsLink(u) })),
      ...(profile?.ctas || []).filter((c) => ['booking', 'contact', 'quote'].includes(c.intent)).map((c) => ({ label: clip(c.text, 30) || (c.intent === 'booking' ? 'Book online' : 'Contact us'), url: httpsLink(c.url) })),
      ...ofKind('contact_page').map((c) => ({ label: clip(c.label, 30) || 'Contact us', url: httpsLink(c.value) })),
      ...ofKind('contact_form').map((c) => ({ label: clip(c.label, 30) || 'Send us a message', url: httpsLink(c.value) })),
      // Fallback link: an approved video the player cannot play, or an embed that is not the one placed in the player.
      // (an embed that is proposed into the player is not repeated here; one that cannot be placed stays reachable as a link)
      ...(profile?.videos || []).filter((v) => !videoPlayerSource(v) || (v.kind === 'embed' && !(player && playable[0]?.v === v))).map((v) => ({ label: clip(`Watch: ${v.title || PROVIDER_LABEL[v.provider] || 'video'}`, 30), url: httpsLink(v.url) })),
    ].filter((l) => l.url && l.label);
    const have = Array.isArray(foot.props.links) ? foot.props.links : [];
    const merged = [...have];
    wanted.forEach((l) => { if (merged.length < 8 && !merged.some((m) => m.url === l.url)) merged.push({ label: merged.some((m) => String(m.label || '').toLowerCase() === l.label.toLowerCase()) ? clip(`${l.label} (business)`, 30) : l.label, url: l.url }); });   // the page's own links stay exactly as they are; ours are only added
    if (wanted.length) add({ path: `${foot.props.id}#links`, label: 'Footer links (social, booking, contact and video pages)', group: 'contact', next: merged, source: provenanceOf((profile?.ctas || [])[0]?.provenance) });
  }
  // Address, phone, email and opening hours under the contact form heading (opt-in: it replaces the sentence there).
  const contactBand = first('ContactBand')[0];
  if (contactBand) {
    const details = [addresses.slice(0, 2).join(' / '), phoneLines.slice(0, 3).join(' / '), emails.slice(0, 2).join(' / '), hoursText.slice(0, 2).join(' / ')].filter(Boolean).join(' · ').slice(0, 300);
    if (details) add({ path: `${contactBand.props.id}#text`, label: 'Contact form text (address, phone, email, hours)', group: 'contact', next: details, source: provenanceOf(biz.phone || biz.address || biz.email || approvedContacts[0]?.provenance), warnings: contactBand.props.text ? ['Replaces the sentence under the contact heading.'] : [] });
  }
  return { proposals: out, unplaced };
}

/**
 * Apply the chosen proposals. A proposal is skipped when it is blocked, when the page's current value is no longer the
 * one the proposal was based on (the person edited it meanwhile), or when its path is a manual override.
 * @returns {{data:object, applied:string[], skipped:{id:string, reason:string}[], previous:object}}
 */
export function applyProposals(puckData, proposals, selectedIds, { manualPaths = [] } = {}) {
  const chosen = new Set(selectedIds instanceof Set ? [...selectedIds] : selectedIds || []);
  const manual = new Set(manualPaths);
  const data = clone(puckData);
  const applied = [];
  const skipped = [];
  (proposals || []).filter((p) => chosen.has(p.id)).forEach((p) => {
    if (p.status === 'blocked') { skipped.push({ id: p.id, reason: p.reason || 'Blocked' }); return; }
    if (isSenderOwnedPath(p.path) || (p.also || []).some((a) => isSenderOwnedPath(a.path))) { skipped.push({ id: p.id, reason: 'This is your own booking, button or contact destination; details found on the business\'s website never replace it.' }); return; }
    if (manual.has(p.path)) { skipped.push({ id: p.id, reason: 'You edited this by hand; it was kept.' }); return; }
    const missing = !!p.insert && !findComponent(data, String(p.path).split('#')[0]);
    if (!missing && !same(getAt(data, p.path), p.old)) { skipped.push({ id: p.id, reason: 'Changed since the preview; it was kept.' }); return; }
    if (missing) {
      // A new section: placed before the first closing section (contact form, button bar, footer), else at the end.
      const at = (data.content || []).findIndex((c) => (p.insert.before || []).includes(c?.type));
      data.content = Array.isArray(data.content) ? data.content : [];
      data.content.splice(at < 0 ? data.content.length : at, 0, clone(p.insert.block));
    }
    if (!setAt(data, p.path, clone(p.next))) { skipped.push({ id: p.id, reason: 'That section is no longer on the page.' }); return; }
    if (p.autoFill) setAt(data, `${String(p.path).split('#')[0]}#${AUTO_KEY}`, clone(p.autoFill));   // the section now says it was filled automatically (and with which items), so a refresh may replace it while it still matches
    (p.also || []).forEach((a) => { setAt(data, a.path, clone(a.next)); });   // the offer's own window travels with its words
    applied.push(p.id);
  });
  return { data: restoreSenderOwned(puckData, data), applied, skipped, previous: clone(puckData) };
}

/** Paths the owner changed by hand since a snapshot (so a later profile refresh can leave them alone). */
export function manualPathsSince(before, after, proposals) {
  return (proposals || []).filter((p) => !same(getAt(before, p.path), getAt(after, p.path))).map((p) => p.path);
}

/** Group proposals for the review list: brand, copy, sections, gallery, contact. */
export function groupProposals(proposals) {
  const order = ['brand', 'copy', 'sections', 'gallery', 'contact'];
  return order.map((g) => ({ group: g, items: (proposals || []).filter((p) => p.group === g) })).filter((g) => g.items.length);
}

/** The ids that are safe to tick by default: not blocked, no warnings, observed (not suggested) text. */
export const defaultSelection = (proposals) => (proposals || []).filter((p) => p.status !== 'blocked' && !p.warnings.length && p.source?.kind !== 'suggested').map((p) => p.id);
