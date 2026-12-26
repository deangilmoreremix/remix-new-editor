// The practice briefing another studio hands to SmartSales AI: who the business is, what is KNOWN about it and what is only ASSUMED.
//
// Why a second channel next to the URL: the deep link (smartsalesLinks.js) carries only identifiers, never records. The facts a
// customer already discovered (Lead Finder listing, Scrapling website profile, Asset Finder results) are copied from memory
// into ONE local slot and read once by the studio. Nothing here makes a request: building a briefing never triggers discovery,
// and saving one never contacts the business.
//
// Provenance is the point of the shape: every fact is `discovered` (read from the business's own website or listing) or `assumed`
// (generated locally from the industry; a guess that the practice call should test). Unknown provenance reads as `assumed`.
import { CONTEXT_VALUE_MAX } from '../smartsalesContext';

export type Provenance = 'discovered' | 'assumed';
export type BriefingSource = 'leadfinder' | 'scrapling' | 'assetfinder' | 'video' | 'smartreports';
export const BRIEFING_SOURCES: readonly BriefingSource[] = ['leadfinder', 'scrapling', 'assetfinder', 'video', 'smartreports'];

export interface BriefingFact {
  text: string;
  provenance: Provenance;
  /** Where a discovered fact was read: the business's website or its directory listing. */
  from?: 'website' | 'listing';
}

export interface PracticeBriefing {
  v: 1;
  source: BriefingSource;
  businessName: string;
  businessId?: string;
  industryId?: string;
  /** The category as the business or its listing words it ("Dentist"), before it is matched to a practice industry. */
  category?: string;
  website?: string;
  videoTitle?: string;
  facts: BriefingFact[];
  at: string;
}

export const BRIEFING_KEY = 'smartsales.briefing.v1';
export const MAX_FACTS = 12;
export const FACT_MAX = 200;
export const PROVENANCE_LABEL: Record<Provenance, string> = {
  discovered: "Discovered from the business's website/listing",
  assumed: 'AI-generated assumption',
};

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/g;
const text = (value: unknown, max: number): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value).replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** Industry id (src/data/smartsales/industries.js) for a free-text category, or undefined when nothing matches. First match wins. */
const INDUSTRY_KEYWORDS: Array<[string, RegExp]> = [
  ['medical-spas', /med(ical)?[- ]?spa|aesthetic|botox/i],
  ['dentists', /dent|orthodont/i],
  ['restaurants', /restaurant|cafe|café|bistro|pizzeria|diner|bar\b|grill|eatery|bakery/i],
  ['real-estate-agents', /real[- ]?estate|realtor|estate agent|property/i],
  ['chiropractors', /chiropract/i],
  ['attorneys', /attorney|lawyer|law (firm|office)|solicitor/i],
  ['accountants', /account|bookkeep|tax prep/i],
  ['roofing-companies', /roof/i],
  ['hvac-companies', /hvac|heating|air condition|cooling/i],
  ['plumbers', /plumb/i],
  ['electricians', /electric/i],
  ['auto-dealerships', /car dealer|auto dealer|dealership|motors/i],
  ['auto-repair-businesses', /auto repair|car repair|mechanic|garage|tyre|tire|body ?shop/i],
  ['barbershops', /barber/i],
  ['beauty-salons', /salon|hair|beauty|nail|spa\b/i],
  ['personal-trainers', /personal train/i],
  ['fitness-centers', /fitness|gym|yoga|pilates|crossfit/i],
  ['landscaping-companies', /landscap|lawn|garden/i],
  ['cleaning-companies', /clean|janitor|maid/i],
  ['e-commerce-businesses', /e-?commerce|online (store|shop)|shop\b|store\b|boutique|retail/i],
  ['hotels', /hotel|motel|resort|lodging|b&b|guest ?house|inn\b/i],
  ['insurance-agencies', /insurance/i],
  ['marketing-agencies', /marketing|advertis|agency|seo\b/i],
  ['coaches', /coach/i],
  ['consultants', /consult/i],
];

export function industryIdFor(category: unknown): string | undefined {
  const c = text(category, 120);
  if (!c) return undefined;
  for (const [id, rx] of INDUSTRY_KEYWORDS) if (rx.test(c)) return id;
  return undefined;
}

const fact = (value: unknown, provenance: Provenance, from?: BriefingFact['from']): BriefingFact | null => {
  const t = text(value, FACT_MAX);
  return t ? { text: t, provenance, ...(from ? { from } : {}) } : null;
};
const compact = (list: Array<BriefingFact | null>): BriefingFact[] => {
  const seen = new Set<string>();
  const out: BriefingFact[] = [];
  for (const f of list) {
    if (!f) continue;
    const k = `${f.provenance}|${f.text.toLowerCase()}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(f);
    if (out.length >= MAX_FACTS) break;
  }
  return out;
};

interface LooseRecord { [key: string]: unknown }
const rec = (v: unknown): LooseRecord => (v && typeof v === 'object' && !Array.isArray(v) ? (v as LooseRecord) : {});
const list = (v: unknown): LooseRecord[] => (Array.isArray(v) ? v.map(rec) : []);

/** Facts read from a Lead Finder record: a directory listing (OpenStreetMap). Accepts a BusinessDiscoveryRecord or a saved lead `{ id, business }`. */
export function briefingFromLead(input: unknown, source: BriefingSource = 'leadfinder'): PracticeBriefing | null {
  const lead = rec(input);
  const b = Object.keys(rec(lead.business)).length ? rec(lead.business) : lead;
  const name = text(b.name ?? lead.name, 160);
  if (!name) return null;
  const place = [text(b.city, 60), text(b.region, 60)].filter(Boolean).join(', ');
  const score = rec(b.scoreBreakdown);
  const opp = rec(b.videoOpportunity);
  const facts = compact([
    fact(b.category && `Listed as: ${text(b.category, 80)}`, 'discovered', 'listing'),
    fact(place && `Based in ${place}`, 'discovered', 'listing'),
    fact(b.website && 'Has a website on its listing', 'discovered', 'listing'),
    fact(b.phone && 'Has a phone number on its listing', 'discovered', 'listing'),
    fact(b.openingHours && `Opening hours listed: ${text(b.openingHours, 80)}`, 'discovered', 'listing'),
    fact(opp.hasPromoVideo === false && 'No promotional video was found for it', 'discovered', 'listing'),
    ...(Array.isArray(score.rationale) ? (score.rationale as unknown[]).slice(0, 3).map((r) => fact(r, 'discovered', 'listing')) : []),
  ]);
  const id = text(lead.id ?? lead.leadId ?? lead.lead_id ?? b.placeId ?? b.place_id ?? b.id, 120);
  const industryId = industryIdFor(b.category);
  return {
    v: 1, source, businessName: name,
    ...(id ? { businessId: id } : {}), ...(industryId ? { industryId } : {}),
    ...(text(b.category, 80) ? { category: text(b.category, 80) } : {}),
    ...(text(b.website, 200) ? { website: text(b.website, 200) } : {}),
    facts, at: new Date().toISOString(),
  };
}

/** Facts read from the business's own website: the Scrapling profile (and, for Asset Finder, what it found). Reads memory only. */
export function briefingFromProfile(
  profileInput: unknown,
  opts: { source?: BriefingSource; businessId?: string | null; name?: string | null; category?: string | null; website?: string | null; assetCount?: number; videoTitle?: string | null } = {},
): PracticeBriefing | null {
  const p = rec(profileInput);
  const name = text(opts.name ?? p.name, 160);
  if (!name) return null;
  const category = text(opts.category ?? p.category, 80);
  const names = (v: unknown, n: number) => list(v).map((x) => text(x.name ?? x.text, 80)).filter(Boolean).slice(0, n);
  const services = names(p.services, 4);
  const products = names(p.products, 3);
  const offers = names(p.offers, 2);
  const points = names(p.selling_points, 2);
  const rating = rec(p.rating_summary);
  const about = text(p.about_text, FACT_MAX);
  const website = text(opts.website ?? p.website, 200);
  const hasAssets = typeof opts.assetCount === 'number' && opts.assetCount > 0;
  const facts = compact([
    fact(category && `Describes itself as: ${category}`, 'discovered', 'website'),
    fact(services.length && `Services on its website: ${services.join(', ')}`, 'discovered', 'website'),
    fact(products.length && `Products on its website: ${products.join(', ')}`, 'discovered', 'website'),
    fact(offers.length && `Current offers published: ${offers.join('; ')}`, 'discovered', 'website'),
    fact(points.length && `Selling points it states: ${points.join('; ')}`, 'discovered', 'website'),
    fact(typeof rating.value === 'number' && `Its site publishes a rating of ${rating.value}${typeof rating.count === 'number' ? ` from ${rating.count} reviews` : ''}`, 'discovered', 'website'),
    fact(list(p.testimonials).length && `Shows ${list(p.testimonials).length} customer testimonial(s)`, 'discovered', 'website'),
    fact(list(p.ctas).some((c) => c.intent === 'booking') && 'Offers online booking', 'discovered', 'website'),
    fact(about && `About text: ${about}`, 'discovered', 'website'),
    fact(hasAssets && `${opts.assetCount} photos/logos found on its website`, 'discovered', 'website'),
  ]);
  const id = text(opts.businessId, 120);
  const industryId = industryIdFor(category);
  const source: BriefingSource = opts.source ?? 'scrapling';
  return {
    v: 1, source, businessName: name,
    ...(id ? { businessId: id } : {}), ...(industryId ? { industryId } : {}),
    ...(category ? { category } : {}), ...(website ? { website } : {}),
    ...(text(opts.videoTitle, 160) ? { videoTitle: text(opts.videoTitle, 160) } : {}),
    facts, at: new Date().toISOString(),
  };
}

/** Adds the title of the video being sold (the personalization modal's preview step). */
export const withVideo = (b: PracticeBriefing, title: unknown): PracticeBriefing => {
  const t = text(title, 160);
  return t ? { ...b, source: 'video', videoTitle: t } : b;
};

/** Validates anything read back from storage or a URL: only known keys, capped lengths, provenance defaults to the cautious `assumed`. */
export function sanitizeBriefing(raw: unknown): PracticeBriefing | null {
  const r = rec(raw);
  if (r.v !== 1) return null;
  const name = text(r.businessName, 160);
  if (!name) return null;
  const source = BRIEFING_SOURCES.includes(r.source as BriefingSource) ? (r.source as BriefingSource) : null;
  if (!source) return null;
  const facts: BriefingFact[] = [];
  for (const f of list(r.facts).slice(0, MAX_FACTS)) {
    const t = text(f.text, FACT_MAX);
    if (!t) continue;
    const provenance: Provenance = f.provenance === 'discovered' ? 'discovered' : 'assumed';
    const from = provenance === 'discovered' && (f.from === 'website' || f.from === 'listing') ? f.from : undefined;
    facts.push({ text: t, provenance, ...(from ? { from } : {}) });
  }
  const out: PracticeBriefing = { v: 1, source, businessName: name, facts, at: text(r.at, 40) || new Date(0).toISOString() };
  const id = text(r.businessId, 120); if (id) out.businessId = id;
  const ind = text(r.industryId, 60); if (ind) out.industryId = ind;
  const cat = text(r.category, 80); if (cat) out.category = cat;
  const site = text(r.website, CONTEXT_VALUE_MAX); if (site) out.website = site;
  const vt = text(r.videoTitle, 160); if (vt) out.videoTitle = vt;
  return out;
}

const storage = (): Storage | null => {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
};

/** One slot: saving replaces. Returns the stored briefing, or null when there is nothing usable or storage is unavailable. */
export function saveBriefing(b: PracticeBriefing | null | undefined): PracticeBriefing | null {
  const clean = sanitizeBriefing(b);
  const s = storage();
  if (!clean || !s) return null;
  try { s.setItem(BRIEFING_KEY, JSON.stringify(clean)); return clean; } catch { return null; }
}

export function peekBriefing(): PracticeBriefing | null {
  const s = storage();
  if (!s) return null;
  try { const raw = s.getItem(BRIEFING_KEY); return raw ? sanitizeBriefing(JSON.parse(raw)) : null; } catch { return null; }
}

export function clearBriefing(): void {
  try { storage()?.removeItem(BRIEFING_KEY); } catch { /* ignore */ }
}

export function takeBriefing(): PracticeBriefing | null {
  const b = peekBriefing();
  clearBriefing();
  return b;
}
