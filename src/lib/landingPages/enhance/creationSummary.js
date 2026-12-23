/**
 * VP-013 Website-to-Video-Page, the step before the page exists: "this is what will be filled, from which approved items, and
 * what stays as the design's own words". Pure; nothing is created or saved here.
 *
 *   previewCreation(site, templateId|template, { tone, now, objective }) -> {
 *     config,         // exactly what the picker will open in the editor (applySiteProfile output; nothing is published)
 *     filled,         // [{ id, label, group, from, sourceUrl, suggestion, catalog? }]   written into the page (a products / services section also says "n of m" and whether it is a new section)
 *     reviewLater,    // [{ id, label, why }]       found, but not written until the owner ticks it in the editor (warnings, suggestions, blocked)
 *     placeholders,   // [{ id, type, title, sample }] sections that keep the design's own text (sample: made-up names / numbers / quotes)
 *     unplaced,       // [{ what, why }]            approved details this design has no place for
 *     notUsed,        // { products, services, ... } counts of items the owner did NOT approve; they are never used
 *     approved,       // counts of approved items by kind
 *     brand           // { logo, colours, fonts } what the brand step takes (approved only)
 *   }
 *
 * The same buildProposals / defaultSelection / applySiteProfile code the picker runs is used, so the summary cannot drift from the page.
 */
import { approvedView } from './approvedView.js';
import { buildProposals, defaultSelection, componentsOf } from './profilePatch.js';
import { applySiteProfile } from './applySiteProfile.js';
import { sampleSections } from '../sampleContent.js';
import { defaultConfig, TEMPLATES } from '../templates.js';
import { brandKitFrom } from './brand.js';
import { assetKey } from './businessProfile.js';
import { planLogos, chooseSlots, LOGO_SLOT_LABEL, logoCandidates } from './logos.js';
import { CONTACT_SENDER_NOTE } from './contactSections.js';
import { catalogSelections, approvedCatalog, CATALOG_KINDS } from './catalogItems.js';

const KINDS = ['products', 'services', 'offers', 'testimonials', 'faqs', 'locations', 'videos', 'contacts', 'assets'];
const LIST_LABEL = { products: 'products', services: 'services', offers: 'offers', testimonials: 'customer quotes', faqs: 'questions and answers', locations: 'locations', videos: 'videos', contacts: 'contact details', assets: 'pictures' };
export const KIND_LABEL = LIST_LABEL;
const clip = (v, n = 60) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const nameOf = (i) => clip(i?.name || i?.title || i?.q || i?.quote || i?.label || i?.value || i?.text || i?.alt || i?.url, 60);

const countBy = (list, test) => (Array.isArray(list) ? list.filter((x) => x && test(x)).length : 0);

/** Counts of what the owner approved and of what stays unused. */
export function factCounts(site) {
  let view = null;
  try { view = approvedView(site); } catch { view = null; }
  const approved = {}; const notUsed = {};
  KINDS.forEach((k) => {
    const have = Array.isArray(site?.[k]) ? site[k].filter(Boolean) : [];
    const ok = Array.isArray(view?.[k]) ? view[k].length : 0;
    approved[k] = ok;
    notUsed[k] = Math.max(0, have.filter((x) => !x.rejected).length - ok);
  });
  return { approved, notUsed, view };
}

const walkTop = (data) => (Array.isArray(data?.content) ? data.content : []);
const titleOf = (c) => clip(String(c?.props?.title || c?.props?.heading || c?.props?.headline || c?.props?.eyebrow || '').replace(/\[\[|\]\]|\{\{[^}]*\}\}/g, ''), 70);
const SKIP_TYPES = new Set(['NavBar', 'Footer']);

// The page data lives on `config.puck` in OpenHiggsBolt and on `config.editor` in remix.
const pageOf = (c) => (c?.editor !== undefined && c?.puck === undefined ? c.editor : c?.puck);

/**
 * @param {object} site  the owner-reviewed profile (the one the picker hands to applySiteProfile)
 * @param {string|object} template  design id or template object
 */
export function previewCreation(site, template, { tone = '', now = Date.now(), title = '', catalog } = {}) {
  const tpl = typeof template === 'string' ? TEMPLATES.find((t) => t.id === template) : template;
  if (!tpl) return null;
  const base = defaultConfig(tpl.id, { title });
  const config = applySiteProfile(base, site, tone, { catalog });
  const { approved, notUsed, view } = factCounts(site);
  const lookup = new Map();
  KINDS.concat(['sellingPoints', 'headlines', 'ratings', 'events', 'team']).forEach((k) => (view?.[k] || []).forEach((i) => { if (i?.id) lookup.set(i.id, { k, name: nameOf(i) }); }));
  const { proposals, unplaced } = buildProposals(view, pageOf(base), { insert: true, prefer: { locationId: site?.locationId }, now, catalog: catalogSelections(view, catalog) });
  const chosen = new Set(defaultSelection(proposals));
  const filled = []; const reviewLater = [];
  proposals.forEach((p) => {
    if (chosen.has(p.id)) {
      const items = (p.itemIds || []).map((id) => lookup.get(id)).filter(Boolean);
      const names = items.map((x) => x.name).filter(Boolean);
      const kinds = [...new Set(items.map((x) => LIST_LABEL[x.k] || x.k))];
      const cat = p.catalog || null;   // a products / services section: every shown item is named, with "n of m"
      filled.push({
        id: p.id, label: p.label, group: p.group,
        ...(cat ? { catalog: { kind: cat.kind, shown: cat.shown, total: cat.total, hidden: cat.hidden, mode: cat.mode, pinned: cat.pinned, newSection: !!p.insert } } : {}),
        from: cat ? `${kinds.join(', ') || LIST_LABEL[cat.kind]}: ${names.join(', ')} (showing ${cat.shown} of ${cat.total})` : names.length ? `${kinds.join(', ')}: ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` and ${names.length - 4} more` : ''}` : (p.source?.kind === 'suggested' ? 'a starting point we wrote' : 'your approved business details'),
        sourceUrl: p.source?.sourceUrl || '', suggestion: p.source?.kind === 'suggested',
      });
    } else reviewLater.push({ id: p.id, label: p.label, why: p.status === 'blocked' ? (p.reason || 'Blocked') : (p.warnings?.[0] || (p.source?.kind === 'suggested' ? 'A suggestion. Review it in the editor before using it.' : 'Needs your review.')) });
  });
  // Sections that keep the design's own text: unchanged since the design was opened.
  const was = new Map(componentsOf(pageOf(base)).map((c) => [c.props?.id, JSON.stringify(c.props)]));
  const sample = new Set(sampleSections(pageOf(config), (tpl.puckData || tpl.editorData), tpl.sampleTypes || []).map((s) => s.id));
  const placeholders = walkTop(pageOf(config)).filter((c) => c?.props?.id && !SKIP_TYPES.has(c.type) && was.get(c.props.id) === JSON.stringify(c.props))
    .map((c) => ({ id: c.props.id, type: c.type, title: titleOf(c), sample: sample.has(c.props.id) }));
  const kit = brandKitFrom(view || {}, {});
  const logo = (view?.assets || []).find((a) => a.id === view?.brand?.logoId) || (view?.assets || []).find((a) => a.isSiteLogo);
  const brand = { logo: !!(logo && assetKey(logo.url)), colours: (view?.brand?.colors || []).length, fonts: (view?.brand?.fonts || []).length || (kit?.fonts ? 1 : 0) };
  // VP-023 / VP-024: which approved logo each slot of this design takes and why; owner-only slots (hero, tab icon, share image) are listed only when assigned.
  const planned = view ? planLogos(view, pageOf(base), {}) : [];
  const owned = chooseSlots(view || {}, {});
  const logos = planned.map((p) => ({ slot: p.slot, label: LOGO_SLOT_LABEL[p.slot], assetId: p.assetId, by: p.by, reason: p.reason, warnings: p.warnings }))
    .concat(['favicon', 'share'].filter((s) => owned[s]).map((s) => ({ slot: s, label: LOGO_SLOT_LABEL[s], assetId: owned[s].assetId, by: owned[s].by, reason: owned[s].reason, warnings: [] })));
  const logoChoices = view ? logoCandidates(view, { approvedOnly: true }).length : 0;
  const contactNote = componentsOf(pageOf(config)).some((c) => c.type === 'ContactDetails') ? CONTACT_SENDER_NOTE : '';
  if (logos.length) brand.logo = true;
  return { config, template: tpl, filled, reviewLater, placeholders, unplaced: unplaced || [], notUsed, approved, brand, logos, logoChoices, contactNote, anyApproved: Object.values(approved).some((n) => n > 0) || filled.length > 0 };
}

/** One line per group for a compact view. */
export function summaryLine(s) {
  if (!s) return '';
  const parts = [];
  parts.push(`${s.filled.length} thing${s.filled.length === 1 ? '' : 's'} filled from your approved details`);
  if (s.reviewLater.length) parts.push(`${s.reviewLater.length} left for you to review`);
  const sample = s.placeholders.filter((p) => p.sample).length;
  parts.push(`${s.placeholders.length} section${s.placeholders.length === 1 ? '' : 's'} keep the design's own text${sample ? ` (${sample} with sample names, numbers or quotes)` : ''}`);
  return parts.join('. ') + '.';
}
