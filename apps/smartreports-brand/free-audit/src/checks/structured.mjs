// Structured data (schema.org markup): reads every JSON-LD block and microdata item on the pages checked, reports blocks that do not parse, and for
// the business, product and service types says exactly which recommended properties are missing. The page text is untrusted, so only type names
// and property names are copied into the report, clipped; values are never repeated.
import { clip, finding as f, readable, result } from '../util.mjs';

// The recommended properties per schema.org type, as search engines document them. A property is present when the item has a non-empty value.
const RECOMMENDED = {
  LocalBusiness: ['name', 'address', 'telephone', 'url', 'openingHoursSpecification|openingHours', 'geo', 'image|logo', 'priceRange', 'sameAs', 'aggregateRating|review'],
  Organization: ['name', 'url', 'logo', 'sameAs', 'contactPoint|telephone'],
  Product: ['name', 'image', 'description', 'offers', 'brand|sku|gtin', 'aggregateRating|review'],
  Service: ['name', 'description', 'provider', 'areaServed', 'serviceType|category', 'offers'],
  Article: ['headline', 'image', 'datePublished', 'author', 'publisher|dateModified'],
  FAQPage: ['mainEntity'],
  Event: ['name', 'startDate', 'location', 'description'],
  Person: ['name'],
};
const BUSINESS_TYPES = /^(LocalBusiness|Store|Restaurant|CafeOrCoffeeShop|BarOrPub|Bakery|Dentist|Physician|MedicalBusiness|MedicalClinic|Pharmacy|VeterinaryCare|LegalService|Attorney|AccountingService|FinancialService|InsuranceAgency|RealEstateAgent|AutoRepair|AutoDealer|HomeAndConstructionBusiness|Plumber|Electrician|HVACBusiness|RoofingContractor|Locksmith|GeneralContractor|HealthAndBeautyBusiness|BeautySalon|HairSalon|DaySpa|HealthClub|ExerciseGym|Florist|ProfessionalService|LodgingBusiness|Hotel|EntertainmentBusiness|TravelAgency|ChildCare|ShoppingCenter|SportsActivityLocation|FoodEstablishment)$/;
const FAMILY = (type) => (BUSINESS_TYPES.test(type) ? 'LocalBusiness' : /^(Organization|Corporation|NGO|EducationalOrganization|GovernmentOrganization)$/.test(type) ? 'Organization' : /^(NewsArticle|BlogPosting|Article|TechArticle)$/.test(type) ? 'Article' : RECOMMENDED[type] ? type : null);

const asArray = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const filled = (v) => (Array.isArray(v) ? v.some(filled) : v && typeof v === 'object' ? Object.keys(v).some((k) => !k.startsWith('@') && filled(v[k])) || Boolean(v['@id']) : typeof v === 'string' ? v.trim().length > 0 : v !== undefined && v !== null && v !== false);

// Every item in a JSON-LD document, following @graph, nested arrays and top-level lists. Bounded so a hostile block cannot hold the pod.
function items(doc, out = [], depth = 0) {
  if (depth > 6 || out.length > 200) return out;
  if (Array.isArray(doc)) { for (const d of doc.slice(0, 100)) items(d, out, depth + 1); return out; }
  if (!doc || typeof doc !== 'object') return out;
  if (doc['@graph']) items(doc['@graph'], out, depth + 1);
  if (doc['@type']) out.push(doc);
  return out;
}

/** Reads JSON-LD and microdata from one page: { items: [{ type, props: Set }], invalid: n, microdata: [type] }. */
export function readStructured(page) {
  const $ = page.$;
  const found = []; let invalid = 0; let noContext = 0;
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).contents().text().trim();
    if (!raw) return;
    if (raw.length > 400_000) return; // too large to read here; not counted as broken
    let doc;
    try { doc = JSON.parse(raw); } catch { invalid++; return; }
    if (!(doc && typeof doc === 'object' && (doc['@context'] || asArray(doc).some((d) => d && d['@context'])))) noContext++;
    for (const it of items(doc)) {
      for (const t of asArray(it['@type']).filter((x) => typeof x === 'string').slice(0, 3)) found.push({ type: clip(t.replace(/^.*[/#]/, ''), 40), props: new Set(Object.keys(it).filter((k) => !k.startsWith('@') && filled(it[k]))) });
    }
  });
  const microdata = [];
  $('[itemscope][itemtype]').each((_, el) => {
    const t = ($(el).attr('itemtype') || '').replace(/^.*[/#]/, '');
    if (!/^[A-Za-z]{2,40}$/.test(t)) return;
    const props = new Set(); $(el).find('[itemprop]').each((__, p) => { props.add(($(p).attr('itemprop') || '').split(/\s+/)[0]); });
    microdata.push({ type: t, props });
  });
  return { items: found, invalid, noContext, microdata };
}

export async function structured(ctx) {
  const pages = ctx.pages.filter(readable);
  const out = [];
  const byType = new Map(); // type -> { pages: n, missing: Map(prop -> n) }
  let invalid = 0; let noContext = 0; let blocks = 0;
  const invalidPages = [];
  for (const p of pages) {
    const s = readStructured(p);
    invalid += s.invalid; noContext += s.noContext;
    if (s.invalid) invalidPages.push(p.url);
    const all = [...s.items, ...s.microdata.map((m) => ({ ...m, micro: true }))];
    blocks += all.length;
    const seenHere = new Set();
    for (const it of all) {
      const entry = byType.get(it.type) || { pages: 0, micro: false, missing: new Map(), family: FAMILY(it.type), examined: 0 };
      if (!seenHere.has(it.type)) { entry.pages++; seenHere.add(it.type); }
      entry.micro = entry.micro || Boolean(it.micro);
      if (entry.family) {
        entry.examined++;
        for (const want of RECOMMENDED[entry.family]) if (!want.split('|').some((alt) => it.props.has(alt))) entry.missing.set(want, (entry.missing.get(want) || 0) + 1);
      }
      byType.set(it.type, entry);
    }
  }
  const types = [...byType.entries()].map(([type, e]) => ({ type, pages: e.pages, microdata: e.micro, family: e.family, missing: [...e.missing.keys()], examined: e.examined }));

  if (invalid) out.push(f('fail', `${invalid} structured-data block${invalid > 1 ? 's' : ''} on ${invalidPages.length} page${invalidPages.length > 1 ? 's' : ''} could not be read because the JSON is broken, so search engines ignore ${invalid > 1 ? 'them' : 'it'}.`, 'Paste the markup into Google’s Rich Results Test or the Schema.org validator and fix the syntax error (usually a trailing comma or an unescaped quote).', 2, invalidPages[0]));
  if (noContext && blocks) out.push(f('warn', `${noContext} JSON-LD block${noContext > 1 ? 's' : ''} lack an @context, so ${noContext > 1 ? 'they are' : 'it is'} not valid schema.org markup.`, 'Start each block with "@context": "https://schema.org".'));

  if (!types.length) {
    out.push(f('info', 'No structured data was found, so there was nothing to validate. Businesses should at least describe themselves as a LocalBusiness or Organization (name, address, phone, opening hours, logo and social links).'));
    return result('structured', 'Structured data', out, { types: [], invalid, blocks: 0, suggestions: ['LocalBusiness or Organization'] });
  }

  out.push(f('pass', `Structured data is present (${types.slice(0, 6).map((t) => t.type).join(', ')}${types.length > 6 ? ` and ${types.length - 6} more` : ''}).`));
  for (const t of types.filter((x) => x.family && x.missing.length)) {
    const sev = (t.family === 'LocalBusiness' || t.family === 'Product' || t.family === 'Service') && t.missing.length >= 3 ? 'warn' : 'info';
    out.push(f(sev, `The ${t.type} markup is missing ${t.missing.slice(0, 6).map((m) => m.split('|')[0]).join(', ')}${t.missing.length > 6 ? ` and ${t.missing.length - 6} more` : ''}.`, `Add the missing properties to the ${t.type} block (${t.missing.map((m) => m.replace('|', ' or ')).slice(0, 6).join(', ')}) so search results can show richer details.`, t.family === 'LocalBusiness' ? 2 : 1));
  }
  for (const t of types.filter((x) => x.family && !x.missing.length)) out.push(f('pass', `The ${t.type} markup has all the recommended properties.`, undefined, t.family === 'LocalBusiness' ? 2 : 1));

  const names = new Set(types.map((t) => t.type));
  const hasBusiness = types.some((t) => t.family === 'LocalBusiness' || t.family === 'Organization');
  if (!hasBusiness) out.push(f('warn', 'There is structured data but none that describes the business itself (LocalBusiness or Organization).', 'Add a LocalBusiness or Organization block with name, address, phone, logo and social profile links.'));
  // FAQ-style content without FAQPage markup.
  const faqish = pages.some((p) => p.$('h2,h3,h4,summary,dt').toArray().filter((e) => /\?\s*$/.test(p.$(e).text().trim())).length >= 3);
  if (faqish && !names.has('FAQPage')) out.push(f('info', 'Several headings read as questions, but there is no FAQPage markup. Marking them up makes them eligible for expanded answers in search.', 'Add FAQPage markup for the questions and answers on the page.'));
  return result('structured', 'Structured data', out, { types, invalid, blocks, pagesChecked: pages.length });
}
