/**
 * VP-014 Automatic Template Matching: which of the designs fits THIS business best, from the owner-approved facts only.
 *
 *   recommendDesigns(profile, templates, { objective, tone, industry, videoPicked, now, top })
 *     -> { top: Recommendation[], all: Recommendation[], fallback, fallbackWhy, signals, objective }
 *
 * Deterministic and free: no model, no network. The base score is templateMatch.matchTemplates (industry keywords, parent group,
 * page objective, sections the profile can fill); on top of it this module adds
 *   - what the business HAS, against what the design can show: products/services -> card sections, a live offer -> an offer banner,
 *     approved quotes -> quote sections, locations -> contact/map sections, a video -> a video-first hero, few pictures -> text-led
 *     designs, many pictures -> gallery designs, approved questions -> an FAQ section;
 *   - the brand's colour fit: do the approved brand colours stay readable on the design's own background, and is the design's accent
 *     already close to the brand's.
 * Every recommendation carries its reasons, the data it is still missing and a plain-language "why this one". Ties break by design id,
 * so the same profile always gives the same order. An empty profile falls back to flexible general-purpose designs and says why.
 * Only approved, usable items count (approvedView); an unapproved product, an expired offer or a quote without permission adds nothing.
 */
import { approvedView } from './approvedView.js';
import { matchTemplates, availableMedia, GENERAL_DESIGNS, detectIndustry } from './templateMatch.js';
import { pickPalette } from './brand.js';
import { offerIsLive } from './factUtils.js';
import { contrastRatio } from '../templates.js';
import { objectiveOf, objectiveGoal } from './objectives.js';

const HEX6 = /^#[0-9a-f]{6}$/i;
const OBJECTIVE_LABEL = new Proxy({}, { get: (_t, k) => objectiveGoal(k) });
const GOAL_CAP_WORDS = Object.freeze({ videoFirst: 'video first', form: 'a contact form', cards: 'service or product cards', quotes: 'customer quotes', gallery: 'picture sections', faq: 'an FAQ', offerBanner: 'an offer banner', countdown: 'a countdown', booking: 'booking buttons', location: 'a contact and hours section' });

const walk = (data) => { const out = []; const rec = (l) => (Array.isArray(l) ? l : []).forEach((c) => { if (!c?.type) return; out.push(c); Object.values(c.props || {}).forEach((v) => { if (Array.isArray(v) && v[0]?.type && v[0]?.props) rec(v); }); }); rec(data?.content); return out; };

/** What a design can show, read from its own sections. */
export function designCapabilities(t) {
  const comps = walk((t?.puckData || t?.editorData));
  const count = (...types) => comps.filter((c) => types.includes(c.type)).length;
  const hero = comps.find((c) => c.type === 'Hero');
  const variant = String(hero?.props?.variant || '');
  const buttons = Array.isArray(hero?.props?.buttons) ? hero.props.buttons.length : 0;
  return {
    hero: !!hero,
    videoFirst: /video/.test(variant),
    form: hero?.props?.showForm === 'yes' || count('ContactBand') > 0,
    gallery: count('Showcase', 'PageImage'),
    cards: count('FeaturesCard', 'Grid', 'LeadCardGrid', 'ReachFeaturesCard'),
    quotes: count('QuoteCard', 'ReachQuotesCard', 'PersonaTestimonials', 'LeadiqTestimonials', 'EnterpriseTestimonials', 'ResultsTestimonials'),
    offerBanner: count('CtaBar', 'Countdown'),
    countdown: count('Countdown'),
    location: count('ContactBand', 'LocalMapCard'),
    map: count('LocalMapCard'),
    faq: count('FaqCard'),
    booking: buttons + count('CtaBar', 'ScheduleCard'),
  };
}

/** What the approved profile can supply (counts only; live offers only; usable quotes only). */
export function profileFacts(profile, { now = Date.now(), videoPicked = false } = {}) {
  let view = {};
  try { view = approvedView(profile) || {}; } catch { view = {}; }   // a malformed profile counts as having no approved facts
  const media = availableMedia(view);
  const offersLive = (view.offers || []).filter((o) => offerIsLive(o, now));
  const biz = view.business || {};
  const colours = (view.brand?.colors || []).filter((c) => HEX6.test(c));
  return {
    view,
    name: !!biz.name?.value,
    industryText: [biz.industry?.value, ...(view.industryHints || []).map((h) => h.text || h.name || h.value || '')].filter(Boolean).join(' '),
    products: (view.products || []).length, services: (view.services || []).length, offers: offersLive.length,
    quotes: (view.testimonials || []).length, locations: (view.locations || []).length, faqs: (view.faqs || []).length,
    videos: media.videos + (videoPicked ? 1 : 0), images: media.images, logo: media.logo, colours,
    offersLive,
  };
}

const hue = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const d = max - min;
  if (d < 0.08) return null;   // grey: no hue to compare
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return ((h * 60) + 360) % 360;
};
const hueGap = (a, b) => { const x = hue(a); const y = hue(b); if (x == null || y == null) return null; const d = Math.abs(x - y); return Math.min(d, 360 - d); };
const designBg = (t) => (HEX6.test(t?.theme?.bg || '') ? t.theme.bg : t?.theme?.mode === 'dark' ? '#0b0f19' : '#ffffff');

/**
 * @param {object} profile  the reviewed business profile (approvals are read from it; unapproved items are ignored)
 * @param {{id:string,name:string,theme?:object,puckData?:object}[]} templates
 * @param {{objective?:string, tone?:string, industry?:string, videoPicked?:boolean, now?:number, top?:number}} [opts]
 */
export function recommendDesigns(profile, templates, { objective = 'leads', tone = '', industry = '', videoPicked = false, now = Date.now(), top = 3 } = {}) {
  const f = profileFacts(profile, { now, videoPicked });
  const facts = { ...f.view, offers: f.offersLive };
  const base = matchTemplates(facts, templates, { objective, industry: `${industry} ${f.industryText}`.trim(), tone: tone || (typeof f.view?.brand?.tone === 'string' ? f.view.brand.tone : f.view?.brand?.tone?.tone) || '', media: { images: f.images, videos: f.videos, logo: f.logo } });
  const byId = new Map((templates || []).map((t) => [t.id, t]));
  const found = detectIndustry(`${industry} ${f.industryText} ${f.view?.business?.name?.value || ''} ${(f.view?.services || []).map((s) => s?.name || '').join(' ')} ${f.view?.business?.description?.value || ''}`);
  const signals = [f.name, !!found.group, f.products, f.services, f.offers, f.quotes, f.locations, f.faqs, f.videos, f.images, f.colours.length].filter(Boolean).length;
  const fallback = !found.group && signals <= 1;
  const palette = pickPalette(f.colours, { mode: 'light' });

  const all = base.map((m) => {
    const t = byId.get(m.id); const cap = designCapabilities(t);
    let score = m.score; const reasons = [...m.reasons]; const missing = [...m.missing]; const warnings = [...m.warnings];
    const add = (n, text) => { score += n; reasons.push(text); };

    if (f.products && cap.cards >= 2) add(2, `Has card sections for your ${f.products === 1 ? 'product' : `${f.products} products`}`);
    else if (f.products && cap.cards === 0) warnings.push('No card sections: a products section would be added for you.');
    if (f.services && cap.cards >= 2) add(1, `Has sections that fit your ${f.services === 1 ? 'service' : `${f.services} services`}`);
    if (f.offers && cap.offerBanner) add(cap.countdown ? 2 : 1, 'Has a banner for your current offer');
    if (f.quotes) { if (cap.quotes) add(Math.min(2, cap.quotes), `Has quote sections for your ${f.quotes === 1 ? 'approved customer quote' : `${f.quotes} approved customer quotes`}`); }
    else if (cap.quotes) missing.push('approved customer quotes (the design keeps its sample quotes until you add real ones)');
    if (f.locations && cap.location) add(f.locations > 1 && cap.map ? 2 : 1, f.locations > 1 ? 'Has a contact section for your locations' : 'Has a contact section for your address and hours');
    if (f.faqs && cap.faq) add(0, 'Has an FAQ section for your approved questions');
    else if (cap.faq && !f.faqs) missing.push('approved questions and answers');
    if (f.videos) { if (cap.videoFirst) add(2, 'Puts the video first in the page'); }
    else if (cap.videoFirst) reasons.push('Puts the video first (pick or add the video in the next step)');
    if (f.images <= 2) { if (cap.gallery === 0) add(1, 'Text-led, so it looks complete with few pictures'); else if (cap.gallery >= 2) { score -= 1; if (!missing.includes('pictures')) missing.push('more approved pictures'); } }
    else if (f.images >= 6 && cap.gallery >= 1) add(2, `Has picture sections for your ${f.images} approved pictures`);
    if (!f.products && !f.services && objective === 'sales') missing.push('approved products');
    // The goal: what the design can SHOW for it (deterministic weights from objectives.js). Video goals count only when there is a video to show.
    const shown = [];
    Object.entries(objectiveOf(objective).prefer).forEach(([k, w]) => { if (!cap[k]) return; if (k === 'videoFirst' && !f.videos) return; score += w; shown.push(k); });
    if (shown.length) reasons.push(`Suits the goal "${objectiveGoal(objective)}": ${shown.map((k) => GOAL_CAP_WORDS[k] || k).join(', ')}`);
    else if (objective !== 'leads') warnings.push(`Not built for the goal "${objectiveGoal(objective)}".`);
    if ((objective === 'video_outreach' || objective === 'demo') && !f.videos) missing.push('a video (pick or add one in the next step)');

    // Brand colour fit: readable on this design's own background, and close to the design's own accent.
    if (f.colours.length) {
      const bg = designBg(t);
      const readable = f.colours.find((c) => contrastRatio(c, bg) >= 3);
      if (readable) {
        add(1, `Your brand colour ${readable.toLowerCase()} stays readable on this design`);
        const gap = hueGap(readable, t?.theme?.accent || '');
        if (gap != null && gap <= 30) add(1, "The design's own accent is already close to your brand colour");
      } else { score -= 1; warnings.push('Your brand colours are hard to read on this design; a readable colour is used instead.'); }
    }
    const reasonList = [...new Set(reasons)].slice(0, 6);
    return { id: m.id, name: m.name, score, fit: m.fit, group: m.group, reasons: reasonList, missing: [...new Set(missing)].slice(0, 4), warnings: [...new Set(warnings)].slice(0, 3), caps: cap, brandFit: f.colours.length ? !!f.colours.find((c) => contrastRatio(c, designBg(t)) >= 3) : null };
  }).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const fallbackWhy = fallback
    ? `No approved business details to match yet (no trade, products, services, offers, quotes, locations or pictures), so these are flexible general-purpose designs for the goal "${OBJECTIVE_LABEL[objective] || OBJECTIVE_LABEL.leads}". Approve a few facts and the ranking will improve.`
    : '';
  const ranked = all.map((r, i) => ({ ...r, rank: i + 1, whyThis: whyThis(r, i, { fallback, fallbackWhy, objective, general: GENERAL_DESIGNS }) }));
  return { top: ranked.slice(0, top), all: ranked, fallback, fallbackWhy, signals, objective, industry: found.industry || '' };
}

/** The "why this one" sentence for one recommendation. */
export function whyThis(r, index = 0, { fallback = false, fallbackWhy = '', objective = 'leads' } = {}) {
  const lead = index === 0 ? 'Best fit' : `Fit number ${index + 1}`;
  const why = r.reasons.length ? r.reasons.join('. ') : 'A flexible starting point';
  const miss = r.missing.length ? ` To fill it better we would need: ${r.missing.join('; ')}.` : '';
  const tail = fallback ? ` ${fallbackWhy}` : '';
  return `${lead} for the goal "${OBJECTIVE_LABEL[objective] || OBJECTIVE_LABEL.leads}": ${why}.${miss}${tail}`.replace(/\.\./g, '.').trim();
}
