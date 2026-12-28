/**
 * Which existing Video Pages design suits this business.
 *
 * Deterministic scoring over the designs that already ship (no second template library, no model). A business is placed
 * in an industry tree (plumbing -> home services -> local service), so a plumber still gets good local-service pages when
 * a plumbing page does not exist, and a business no keyword fits still gets the general-purpose designs.
 *
 * Every score comes with its reasons and with warnings about content the design shows that the profile cannot supply
 * (for example a testimonial design for a business with no testimonials we may use).
 */

// design class -> { industries it is made for, light or dark, the card types it shows }
const D = (designClass, industries, mode, needs = []) => [`editable-${designClass}`, { designClass, industries, mode, needs }];
export const DESIGN_INDEX = Object.fromEntries([
  D('pc-plumbing', ['plumbing', 'plumber'], 'dark', ['testimonials']), D('pc-pest', ['pest control', 'exterminator'], 'dark', ['testimonials']),
  D('pc-landscape', ['landscaping', 'lawn care', 'garden'], 'dark', ['testimonials']), D('pc-cleaning', ['house cleaning', 'cleaning', 'maid'], 'dark', ['testimonials']),
  D('pc-vet', ['veterinary', 'vet', 'pet care'], 'dark', ['testimonials']), D('pc-vision', ['optometry', 'eye care', 'vision'], 'dark', ['testimonials']),
  D('pc-insurance', ['insurance'], 'dark', ['testimonials']), D('pc-preschool', ['preschool', 'daycare', 'child care'], 'dark', ['testimonials']),
  D('pc-moving', ['moving', 'movers'], 'dark', ['testimonials']), D('pc-solar', ['solar'], 'dark', ['testimonials']),
  D('pd-dental', ['dental', 'dentist'], 'light', ['testimonials']), D('pd-chiro', ['chiropractic', 'chiropractor'], 'light', ['testimonials']),
  D('pd-medspa', ['med spa', 'medspa'], 'light', ['testimonials']), D('pd-salon', ['hair salon', 'salon', 'barber'], 'light', ['testimonials']),
  D('pd-restaurant', ['restaurant', 'cafe', 'bakery', 'bar'], 'dark', []), D('pc-roofing', ['roofing', 'roofer'], 'dark', ['testimonials']),
  D('pc-hvac', ['hvac', 'heating', 'air conditioning'], 'dark', ['testimonials']), D('pc-detailing', ['auto detailing', 'car wash', 'detailing'], 'dark', ['testimonials']),
  D('pc-realestate', ['real estate', 'realtor', 'property'], 'dark', ['testimonials']), D('pc-gym', ['gym', 'fitness', 'personal training'], 'dark', ['testimonials']),
  D('pc-septic-long', ['septic'], 'dark', []), D('pc-radon-long', ['radon'], 'dark', []), D('pc-crawl-long', ['crawl space'], 'dark', []),
  D('pc-tub-long', ['bathtub refinishing', 'refinishing'], 'dark', []), D('pc-pool-long', ['pool'], 'dark', []), D('pc-drone-short', ['drone inspection'], 'dark', []),
  D('pc-grooming-short', ['pet grooming', 'grooming'], 'dark', []), D('pd-bees-long', ['beekeeping'], 'dark', []), D('pd-grease-long', ['grease trap'], 'dark', []),
  D('pd-backflow-long', ['backflow'], 'dark', []),
  D('pb-agent', ['agent', 'real estate'], 'dark', []), D('pb-eats', ['restaurant'], 'dark', []), D('pb-auto', ['auto dealer', 'car dealer'], 'dark', []),
  D('pb-health', ['health', 'clinic'], 'light', []), D('pb-creator', ['creator', 'video production'], 'dark', []), D('pb-pro', ['professional services', 'consulting'], 'light', []),
  D('pb-agency', ['agency', 'marketing'], 'dark', []), D('pb-shop', ['shop', 'retail', 'local business'], 'light', []), D('pb-enterprise', ['enterprise', 'software'], 'dark', []),
  D('pa-estate', ['real estate'], 'light', []), D('pa-bistro', ['restaurant'], 'dark', []), D('pa-motors', ['car dealer'], 'dark', []), D('pa-business', ['business services'], 'light', []),
  D('pa-travel', ['travel'], 'light', []), D('pa-fitness', ['fitness'], 'dark', []), D('pa-learn', ['education', 'tutoring', 'school'], 'light', []),
  D('pa-local', ['local shop'], 'dark', []), D('pa-spa', ['spa', 'wellness'], 'light', []), D('pa-creative', ['creative studio', 'design'], 'dark', []),
]);

// A business type -> its broader groups, nearest first. The last group of every chain is a general-purpose fallback.
const TREE = [
  ['home services', ['plumbing', 'plumber', 'hvac', 'heating', 'air conditioning', 'roofing', 'roofer', 'electrician', 'electrical', 'pest control', 'exterminator', 'landscaping', 'lawn care', 'garden',
    'house cleaning', 'cleaning', 'maid', 'moving', 'movers', 'solar', 'septic', 'radon', 'crawl space', 'pool', 'pressure washing', 'handyman', 'locksmith', 'garage door', 'painting', 'flooring', 'bathtub refinishing', 'refinishing', 'backflow', 'grease trap']],
  ['health and wellness', ['dental', 'dentist', 'chiropractic', 'chiropractor', 'med spa', 'medspa', 'spa', 'wellness', 'health', 'clinic', 'optometry', 'eye care', 'vision', 'veterinary', 'vet', 'physio', 'therapy']],
  ['personal care', ['hair salon', 'salon', 'barber', 'nails', 'beauty', 'massage']],
  ['food and drink', ['restaurant', 'cafe', 'bakery', 'bar', 'catering', 'food truck', 'pizza']],
  ['property', ['real estate', 'realtor', 'property', 'agent', 'property management']],
  ['automotive', ['auto detailing', 'car wash', 'detailing', 'auto dealer', 'car dealer', 'mechanic', 'auto repair', 'tires']],
  ['fitness', ['gym', 'fitness', 'personal training', 'yoga', 'pilates']],
  ['professional services', ['insurance', 'law', 'attorney', 'accounting', 'consulting', 'professional services', 'financial', 'business services', 'agency', 'marketing']],
  ['family and education', ['preschool', 'daycare', 'child care', 'education', 'tutoring', 'school', 'pet care', 'pet grooming', 'grooming']],
];
// A group -> the designs that suit it when no design names the exact business type. Last resort for everyone: the local-service pages.
const GROUP_DESIGNS = {
  'home services': ['pc-plumbing', 'pc-hvac', 'pc-roofing', 'pc-cleaning'], 'health and wellness': ['pd-dental', 'pd-chiro', 'pb-health'], 'personal care': ['pd-salon', 'pd-medspa', 'pa-spa'],
  'food and drink': ['pd-restaurant', 'pa-bistro', 'pb-eats'], property: ['pc-realestate', 'pa-estate', 'pb-agent'], automotive: ['pc-detailing', 'pb-auto', 'pa-motors'],
  fitness: ['pc-gym', 'pa-fitness'], 'professional services': ['pb-pro', 'pa-business', 'pc-insurance'], 'family and education': ['pc-preschool', 'pa-learn', 'pc-vet'],
};
const LOCAL_SERVICE_FALLBACK = ['pb-shop', 'pa-local', 'pb-pro', 'pa-business'];

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const has = (hay, needle) => ` ${hay} `.includes(` ${needle} `);

/** The business type phrases a profile suggests: an explicit industry first, then words in the name, services and products. */
export function industryHints(profile, industry = '') {
  const val = (f) => (f && typeof f === 'object' && 'value' in f ? f.value : f);
  const text = [industry, val(profile?.businessName), ...(profile?.services || []).map((s) => val(s)?.name), ...(profile?.products || []).map((s) => val(s)?.name)].map(norm).filter(Boolean);
  return { explicit: norm(industry), text: text.join(' | ') };
}

function groupsOf(term) { return TREE.filter(([, members]) => members.includes(term)).map(([g]) => g); }

/**
 * @param {object} profile  vo-public-profile/1 (may be sparse)
 * @param {{industry?:string, tone?:'bold'|'calm'|'', hasVideo?:boolean, approvedAssets?:number, testimonialsAvailable?:number}} [o]
 * @returns {{id:string, designClass:string, score:number, level:'exact'|'group'|'general', reasons:string[], warnings:string[]}[]} best first
 */
export function recommendTemplates(profile, o = {}) {
  const { explicit, text } = industryHints(profile, o.industry);
  const haystack = `${explicit} | ${text}`;
  // which business types does this profile look like? (exact phrase matches only: nothing is guessed from a single letter)
  const terms = Object.values(DESIGN_INDEX).flatMap((d) => d.industries).concat(TREE.flatMap(([, m]) => m));
  const matched = [...new Set(terms.filter((t) => has(haystack, norm(t))))];
  const groups = [...new Set(matched.flatMap(groupsOf))];
  const testimonials = o.testimonialsAvailable ?? ((profile?.testimonials || []).filter((t) => (t?.value ?? t)?.permission === 'granted').length);

  const out = Object.entries(DESIGN_INDEX).map(([id, d]) => {
    const reasons = []; const warnings = []; let score = 0; let level = 'general';
    const exact = d.industries.find((t) => matched.includes(t));
    if (exact) { score += explicit && has(explicit, norm(exact)) ? 60 : 45; level = 'exact'; reasons.push(`Made for ${exact} businesses.`); }
    else {
      const g = groups.find((x) => (GROUP_DESIGNS[x] || []).includes(d.designClass));
      if (g) { score += 30 - (GROUP_DESIGNS[g].indexOf(d.designClass) * 3); level = 'group'; reasons.push(`A good fit for ${g}.`); }
      else if (LOCAL_SERVICE_FALLBACK.includes(d.designClass)) { score += 10 - LOCAL_SERVICE_FALLBACK.indexOf(d.designClass); reasons.push('A general-purpose local business page.'); }
    }
    // Industry pages (pc-, pd-) are built to win leads for one trade; pa-/pb- pages are showcase samples. Break ties toward the former.
    if (/^p[cd]-/.test(d.designClass) && score > 0) score += 2;
    if (o.tone === 'bold' && d.mode === 'dark') { score += 4; reasons.push('Dark look for a bold tone.'); }
    if (o.tone === 'calm' && d.mode === 'light') { score += 4; reasons.push('Light look for a calm tone.'); }
    if (d.needs.includes('testimonials') && testimonials === 0) { score -= 3; warnings.push('This design shows testimonials, but none is available with permission. Replace them or remove the section.'); }
    if (!o.hasVideo) warnings.push('No video is attached yet; the video card will show a picture only.');
    return { id, designClass: d.designClass, score, level, reasons, warnings };
  });
  return out.filter((r) => r.score > 0).sort((a, b) => b.score - a.score || a.designClass.localeCompare(b.designClass));
}
