/**
 * Hierarchical template matching (Phase 7). Deterministic, free, runs in the browser; never calls a model.
 *
 *   detectIndustry(text)                      "emergency electrician" -> { industry:'electrician', group:'local-service', via:'specific' }
 *   matchTemplates(profile, templates, opts)  every design scored, with plain-language reasons and missing-asset warnings
 *
 * An industry maps to a PARENT GROUP (plumber, electrician, locksmith, HVAC -> local-service; restaurant, cafe -> food; ...).
 * A design made for the exact trade scores highest, a design made for the parent group next, and a short list of
 * general-purpose designs is always allowed as a fallback, so a business with no purpose-built design (an electrician,
 * a locksmith, a lawyer) still gets compatible designs rather than an arbitrary list. Ties break by design id.
 */

const clip = (v, n = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Design id fragments (after "puck-" or "editable-") per parent group. A fragment matches an id exactly or as a prefix of its family (pc-septic matches pc-septic-long). */
export const GROUPS = Object.freeze({
  'local-service': { label: 'local service', designs: ['pc-plumbing', 'pc-hvac', 'pc-roofing', 'pc-solar', 'pc-pest', 'pc-landscape', 'pc-cleaning', 'pc-moving', 'pc-septic', 'pc-radon', 'pc-crawl', 'pc-tub', 'pc-pool', 'pd-septic', 'pd-grease', 'pd-backflow', 'pd-crawl', 'pc-bees', 'pd-bees', 'pa-local', 'local'] },
  automotive: { label: 'automotive', designs: ['pb-auto', 'pa-motors', 'pc-detailing'] },
  food: { label: 'food and drink', designs: ['pb-eats', 'pa-bistro', 'pd-restaurant'] },
  health: { label: 'health and care', designs: ['pb-health', 'pd-dental', 'pd-chiro', 'pc-vet', 'pc-vision', 'pc-grooming', 'pd-grooming'] },
  beauty: { label: 'beauty and wellness', designs: ['pd-salon', 'pd-medspa', 'pa-spa'] },
  fitness: { label: 'fitness', designs: ['pa-fitness', 'pc-gym'] },
  professional: { label: 'professional services', designs: ['pb-pro', 'pa-business', 'pb-enterprise', 'pc-insurance', 'enterprise'] },
  property: { label: 'property', designs: ['pa-estate', 'pc-realestate', 'realtor', 'dreamhome', 'pb-agent'] },
  retail: { label: 'retail and shops', designs: ['pb-shop', 'pa-local'] },
  creative: { label: 'creative and marketing', designs: ['pb-agency', 'pa-creative', 'pb-creator', 'poster'] },
  education: { label: 'education and childcare', designs: ['pa-learn', 'pc-preschool'] },
  travel: { label: 'travel', designs: ['pa-travel'] },
  technology: { label: 'software and technology', designs: ['lead', 'leadiq', 'pb-analytics', 'reach', 'mono'] },
});

/** Always-allowed designs: sensible for almost any business, scored low so a purpose-built design wins. */
export const GENERAL_DESIGNS = Object.freeze(['starter', 'local', 'lead', 'pa-business', 'pb-pro']);

/** industry word -> [parent group, design fragments made for exactly this trade (may be empty)]. Longest word wins. */
export const INDUSTRIES = Object.freeze({
  plumber: ['local-service', ['pc-plumbing']], plumbing: ['local-service', ['pc-plumbing']], drain: ['local-service', ['pc-plumbing', 'pd-grease']],
  electrician: ['local-service', []], electrical: ['local-service', []], locksmith: ['local-service', []], handyman: ['local-service', []], carpenter: ['local-service', []], painter: ['local-service', []], 'garage door': ['local-service', []],
  hvac: ['local-service', ['pc-hvac']], heating: ['local-service', ['pc-hvac']], 'air conditioning': ['local-service', ['pc-hvac']],
  roofing: ['local-service', ['pc-roofing']], roofer: ['local-service', ['pc-roofing']], solar: ['local-service', ['pc-solar']], pest: ['local-service', ['pc-pest']], exterminator: ['local-service', ['pc-pest']],
  landscaping: ['local-service', ['pc-landscape']], lawn: ['local-service', ['pc-landscape']], cleaning: ['local-service', ['pc-cleaning']], maid: ['local-service', ['pc-cleaning']], moving: ['local-service', ['pc-moving']], movers: ['local-service', ['pc-moving']],
  septic: ['local-service', ['pc-septic']], radon: ['local-service', ['pc-radon']], pool: ['local-service', ['pc-pool']], 'crawl space': ['local-service', ['pc-crawl']], 'bathtub': ['local-service', ['pc-tub']],
  'local services': ['local-service', []], 'home services': ['local-service', []], contractor: ['local-service', []],
  automotive: ['automotive', []], auto: ['automotive', ['pb-auto']], mechanic: ['automotive', ['pb-auto']], dealership: ['automotive', ['pa-motors']], detailing: ['automotive', ['pc-detailing']], 'car wash': ['automotive', ['pc-detailing']], tyre: ['automotive', []], tire: ['automotive', []],
  restaurant: ['food', ['pd-restaurant', 'pa-bistro']], cafe: ['food', ['pa-bistro']], coffee: ['food', ['pa-bistro']], bistro: ['food', ['pa-bistro']], bar: ['food', ['pa-bistro']], bakery: ['food', []], catering: ['food', []], food: ['food', ['pb-eats']], pizzeria: ['food', ['pb-eats']], takeaway: ['food', ['pb-eats']],
  dentist: ['health', ['pd-dental']], dental: ['health', ['pd-dental']], chiropractor: ['health', ['pd-chiro']], chiropractic: ['health', ['pd-chiro']], physiotherapy: ['health', ['pd-chiro']], vet: ['health', ['pc-vet']], veterinary: ['health', ['pc-vet']], optometrist: ['health', ['pc-vision']], optician: ['health', ['pc-vision']], clinic: ['health', ['pb-health']], doctor: ['health', ['pb-health']], health: ['health', ['pb-health']], pharmacy: ['health', []], therapist: ['health', []], grooming: ['health', ['pc-grooming']],
  salon: ['beauty', ['pd-salon']], hair: ['beauty', ['pd-salon']], barber: ['beauty', ['pd-salon']], beauty: ['beauty', ['pd-salon']], nails: ['beauty', ['pd-salon']], spa: ['beauty', ['pa-spa']], medspa: ['beauty', ['pd-medspa']], massage: ['beauty', ['pa-spa']],
  fitness: ['fitness', ['pa-fitness']], gym: ['fitness', ['pc-gym']], yoga: ['fitness', ['pa-fitness']], pilates: ['fitness', ['pa-fitness']], 'personal trainer': ['fitness', ['pc-gym']], crossfit: ['fitness', ['pc-gym']],
  lawyer: ['professional', []], attorney: ['professional', []], solicitor: ['professional', []], law: ['professional', []], legal: ['professional', []], accountant: ['professional', ['pa-business']], accounting: ['professional', ['pa-business']], bookkeeping: ['professional', []], consulting: ['professional', ['pb-pro']], consultant: ['professional', ['pb-pro']], insurance: ['professional', ['pc-insurance']], 'financial advisor': ['professional', []], mortgage: ['professional', []], 'professional services': ['professional', ['pb-pro']],
  'real estate': ['property', ['pa-estate', 'pc-realestate']], realtor: ['property', ['realtor']], property: ['property', ['pa-estate']], 'estate agent': ['property', ['pa-estate']], 'letting': ['property', []],
  retail: ['retail', ['pb-shop']], shop: ['retail', ['pb-shop']], store: ['retail', ['pb-shop']], ecommerce: ['retail', ['pb-shop']], boutique: ['retail', ['pb-shop']], florist: ['retail', []],
  agency: ['creative', ['pb-agency']], marketing: ['creative', ['pb-agency']], design: ['creative', ['pa-creative']], photography: ['creative', ['pa-creative']], photographer: ['creative', ['pa-creative']], creator: ['creative', ['pb-creator']],
  school: ['education', ['pa-learn']], tutor: ['education', ['pa-learn']], education: ['education', ['pa-learn']], preschool: ['education', ['pc-preschool']], daycare: ['education', ['pc-preschool']], training: ['education', []],
  travel: ['travel', ['pa-travel']], 'travel agent': ['travel', ['pa-travel']], hotel: ['travel', []], tours: ['travel', ['pa-travel']],
  software: ['technology', ['lead']], saas: ['technology', ['lead', 'pb-analytics']], technology: ['technology', ['lead']], app: ['technology', []], it: ['technology', []],
});
const WORDS = Object.keys(INDUSTRIES).sort((a, b) => b.length - a.length || a.localeCompare(b));
const hasWord = (text, w) => new RegExp(`(^|[^a-z])${w.replace(/\s+/g, '[^a-z]+')}(s|es)?([^a-z]|$)`).test(text);

/**
 * @param {string} text industry, business name, services, description (any mix)
 * @returns {{industry:string, group:string, via:'specific'|'group'|'none', designs:string[]}}
 */
export function detectIndustry(text) {
  const t = ` ${String(text || '').toLowerCase()} `;
  const word = WORDS.find((w) => hasWord(t, w));
  if (!word) return { industry: '', group: '', via: 'none', designs: [] };
  const [group, designs] = INDUSTRIES[word];
  return { industry: word, group, via: designs.length ? 'specific' : 'group', designs: [...designs] };
}

const idMatches = (id, frag) => { const bare = String(id).replace(/^(?:puck|editable)-/, ''); return bare === frag || bare.startsWith(`${frag}-`); };
const matchesAny = (id, frags) => frags.some((f) => idMatches(id, f));

const walk = (data) => { const out = []; const rec = (l) => (Array.isArray(l) ? l : []).forEach((c) => { if (!c?.type) return; out.push(c); Object.values(c.props || {}).forEach((v) => { if (Array.isArray(v) && v[0]?.type && v[0]?.props) rec(v); }); }); rec(data?.content); return out; };

const OBJECTIVE_BLOCKS = Object.freeze({
  leads: { blocks: ['ContactBand', 'Hero'], label: 'capture leads' },
  bookings: { blocks: ['ContactBand', 'CtaBar'], label: 'get bookings' },
  awareness: { blocks: ['Showcase', 'FeaturesCard'], label: 'introduce the business' },
  sales: { blocks: ['Grid', 'CtaBar', 'FeaturesCard'], label: 'sell products' },
});
// Tone -> the page mode that usually suits it (a soft nudge, never a rule).
const TONE_MODE = Object.freeze({ premium: 'dark', energetic: 'dark', professional: 'light', friendly: 'light', calm: 'light' });

/** What the profile can supply, counting only approved, rights-cleared items. */
export function availableMedia(profile) {
  const assets = (profile?.assets || []).filter((a) => a && a.approved && !a.rejected && !a.broken && ['owned', 'licensed'].includes(a.rights));
  const images = assets.filter((a) => !a.isSiteLogo && a.category !== 'logo' && a.category !== 'video' && a.type !== 'video').length;
  const videos = (profile?.videos || []).filter((v) => v?.approved).length + assets.filter((a) => a.category === 'video' || a.type === 'video').length;
  const logo = !!(assets.find((a) => a.id === profile?.brand?.logoId) || assets.find((a) => a.isSiteLogo || a.category === 'logo'));
  return { images, videos, logo };
}

/**
 * Score every design for this business.
 * @param {object} profile approved business profile (see businessProfile.js); may be sparse
 * @param {{id:string,name:string,theme?:{mode?:string},puckData?:object}[]} templates
 * @param {{objective?:string, industry?:string, tone?:string, media?:{images?:number,videos?:number,logo?:boolean}}} [opts] `media` overrides what is counted from the profile
 * @returns {{id:string,name:string,score:number,group:string,reasons:string[],warnings:string[],missing:string[],fit:'exact'|'group'|'general'|'weak'}[]}
 */
export function matchTemplates(profile, templates, { objective = 'leads', industry = '', tone = '', media } = {}) {
  const text = `${industry} ${profile?.business?.industry?.value || ''} ${profile?.business?.name?.value || ''} ${(profile?.services || []).map((s) => s?.name || '').join(' ')} ${profile?.business?.description?.value || ''}`;
  // The explicit industry and the profile's industry field outrank words found in free text.
  const found = detectIndustry(`${industry} ${profile?.business?.industry?.value || ''}`).via !== 'none' ? detectIndustry(`${industry} ${profile?.business?.industry?.value || ''}`) : detectIndustry(text);
  const group = found.group ? GROUPS[found.group] : null;
  const have = { ...availableMedia(profile), ...(media || {}) };
  const obj = OBJECTIVE_BLOCKS[objective] || OBJECTIVE_BLOCKS.leads;
  const needProducts = (profile?.products || []).length > 0; const needServices = (profile?.services || []).length > 0; const needOffer = (profile?.offers || []).length > 0; const needFaq = (profile?.faqs || []).length > 0;
  const wantMode = TONE_MODE[tone] || '';

  return (templates || []).map((t) => {
    let score = 0; const reasons = []; const warnings = []; const missing = [];
    let fit = 'weak';
    const comps = walk((t.puckData || t.editorData)); const types = new Set(comps.map((c) => c.type));
    if (found.designs.length && matchesAny(t.id, found.designs)) { score += 14; fit = 'exact'; reasons.push(`Made for ${found.industry} businesses`); }
    else if (group && matchesAny(t.id, group.designs)) { score += 9; fit = 'group'; reasons.push(`Made for ${group.label} businesses, which suits ${found.industry}`); }
    else if (matchesAny(t.id, GENERAL_DESIGNS)) { score += 3; fit = 'general'; reasons.push('A flexible design that works for most businesses'); }
    if (group && fit !== 'exact' && fit !== 'group' && found.group === 'local-service' && matchesAny(t.id, ['local', 'pa-local'])) { score += 2; }

    const objFit = obj.blocks.filter((b) => types.has(b)).length;
    if (objFit) { score += objFit * 2; reasons.push(`Has the sections to ${obj.label}`); }
    if (needServices && types.has('FeaturesCard')) { score += 1; reasons.push('Has a section for your services'); }
    if (needProducts && types.has('FeaturesCard')) score += 1;
    if (needFaq && types.has('FaqCard')) { score += 2; reasons.push('Has an FAQ section for your questions'); }
    if (needOffer && types.has('CtaBar')) { score += 1; reasons.push('Has a banner for your offer'); }
    if (profile?.testimonials?.some((q) => q.approved && q.permission === 'granted') && types.has('QuoteCard')) score += 1;
    if (wantMode && t.theme?.mode === wantMode) { score += 1; reasons.push(`A ${wantMode} look that suits a ${tone} tone`); }

    // Components that would receive the profile's content. A design without them leaves that content out.
    if (!types.has('Hero')) { warnings.push('No headline section: your tagline and description would be left out.'); score -= 1; }
    if (needServices && !types.has('FeaturesCard')) warnings.push('No card section: your services would be left out.');
    if (have.logo && !types.has('NavBar')) warnings.push('No menu bar: your logo would be left out.');
    // Required media.
    if ((types.has('Showcase') || types.has('PageImage')) && have.images === 0) { missing.push('pictures'); warnings.push('This design shows pictures but no approved pictures were found. Add some or it will use sample ones.'); score -= 1; }
    if (types.has('Hero') && !have.logo && have.images === 0 && fit !== 'weak') missing.push('logo');
    return { id: t.id, name: t.name, score, group: found.group, reasons: [...new Set(reasons)].slice(0, 4), warnings: [...new Set(warnings)].slice(0, 3), missing: [...new Set(missing)], fit };
  }).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

/** One sentence per recommended design, for the picker. */
export const explainMatch = (m) => clip(`${m.reasons.length ? m.reasons.join('. ') : 'A flexible starting point'}${m.warnings.length ? `. Heads up: ${m.warnings[0]}` : ''}`, 280);
