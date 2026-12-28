// apps/video-outreach/src/lib/outreach/research/categories.js
//
// VO-05: look again at only the kinds of content the user ticks (products, offers, ...), WITHOUT reading the whole site again and WITHOUT touching anything the
// user already decided. The twelve kinds, their image categories and the worker's profile sections mirror src/shared/personalization/discoveryContent.ts (the
// personalization modal's own list); tests/outreach/research/categories.vitest.test.ts fails if the two lists drift apart.
//
//   resolveContent(ids)            { categories, profileSections, includeAssets } to send with the discovery request ('' ids = everything)
//   scopeProfile(before, after, ids)  the earlier profile with ONLY the ticked kinds replaced by the new reading (everything else is kept as it was)
// Pure.
export const CONTENT = Object.freeze([
  { id: 'logos', label: 'Logos & branding', assets: ['logo', 'brand'], profileSections: ['brand'], keys: ['brand.logos', 'brand.colors', 'brand.fonts'] },
  { id: 'products', label: 'Products', assets: ['product'], profileSections: ['products'], keys: ['products'] },
  { id: 'services', label: 'Services', assets: ['service', 'completed_work'], profileSections: ['services'], keys: ['services'] },
  { id: 'people', label: 'People & team', assets: ['team', 'person'], profileSections: [], keys: ['people'] },
  { id: 'locations', label: 'Locations', assets: ['storefront', 'office', 'branded_vehicle'], profileSections: ['locations'], keys: ['locations'] },
  { id: 'videos', label: 'Website videos', assets: [], profileSections: ['videos'], keys: ['videos'] },
  { id: 'offers', label: 'Offers & promotions', assets: [], profileSections: ['offers'], keys: ['offers'] },
  { id: 'testimonials', label: 'Testimonials', assets: [], profileSections: ['testimonials'], keys: ['testimonials'] },
  { id: 'info', label: 'Business information', assets: [], profileSections: ['info'], keys: ['businessName', 'faqs', 'jobs', 'menuItems', 'listings', 'credentials'] },
  { id: 'contact', label: 'Contact & social links', assets: [], profileSections: ['contact'], keys: ['contacts'] },
  { id: 'messaging', label: 'Headlines & messaging', assets: [], profileSections: ['messaging'], keys: ['brand.messaging', 'headlines'] },
  { id: 'ctas', label: 'Calls to action', assets: [], profileSections: ['ctas'], keys: ['ctas'] },
]);
export const CONTENT_IDS = Object.freeze(CONTENT.map((c) => c.id));

const uniq = (xs) => [...new Set(xs)];
/** The request fields for the chosen kinds. Unknown ids are ignored; none chosen means "everything" (nothing is narrowed). */
export function resolveContent(ids) {
  const chosen = CONTENT.filter((c) => (ids || []).includes(c.id));
  if (!chosen.length) return { ids: [], categories: [], profileSections: [], includeAssets: true };
  const categories = uniq(chosen.flatMap((c) => c.assets));
  return { ids: chosen.map((c) => c.id), categories, profileSections: uniq(chosen.flatMap((c) => c.profileSections)), includeAssets: categories.length > 0 };
}

const getKey = (p, k) => (k.startsWith('brand.') ? p?.brand?.[k.slice(6)] : p?.[k]);
/**
 * The earlier profile with the ticked kinds replaced by the new reading. A kind the new reading did not return at all stays as it was (so a scan that
 * failed to read a page cannot erase what was found before). Pictures are replaced only in the ticked kinds' image categories.
 */
export function scopeProfile(before, after, ids) {
  const sel = resolveContent(ids);
  if (!before || !sel.ids.length) return after || before;
  const out = { ...before, brand: { ...(before.brand || {}) }, coverage: after?.coverage || before.coverage };
  for (const c of CONTENT.filter((x) => sel.ids.includes(x.id))) {
    for (const k of c.keys) {
      const next = getKey(after, k);
      if (k.startsWith('brand.')) { if (Array.isArray(next) && next.length) out.brand[k.slice(6)] = next; }
      else if (k === 'businessName') { if (next) out.businessName = next; }
      else if (Array.isArray(next) && next.length) out[k] = next;
    }
  }
  if (sel.categories.length) {
    const cat = new Set(sel.categories);
    const fresh = (after?.assets || []).filter((a) => cat.has(a.category));
    if (fresh.length) out.assets = [...(before.assets || []).filter((a) => !cat.has(a.category)), ...fresh];
  }
  return out;
}
