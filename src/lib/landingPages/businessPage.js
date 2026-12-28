/**
 * Business profile -> an editable Video Page.
 *
 * One approved business profile (the Video Outreach research contract, schema "vo-public-profile/1") becomes valid editor
 * editor data that uses the page editor's EXISTING components (NavBar, Hero, Strip, TextBlock, Grid with FeaturesCard /
 * FaqCard / QuoteCard / ChecklistCard, ContactBand, CtaBar, Footer). The page is original layout and copy: only short
 * facts are carried across, never copied website HTML.
 *
 * Rules:
 *   - Nothing is invented. A section appears only when the profile holds the facts for it; what was left out is reported in `skipped`.
 *   - Every carried fact keeps the page it came from (`sources`), so the editor can show where a line came from.
 *   - Images need approval before public use: only URLs listed in `approved.assetUrls` are placed (https only).
 *   - A testimonial needs recorded permission ('granted') or an explicit approval index.
 *   - Offers are placed only while fresh (a day), never as a stale promise.
 *   - Nothing is published here. The result is a draft for the editor.
 *
 * Pure: no network, no storage.
 */
import { cleanText, isFresh } from '../outreach/research/profile.js';
import { FONT_OPTIONS } from './editor/fontChoices.js';

const HEX = /^#[0-9a-f]{6}$/i;
const clip = (v, n = 200) => cleanText(v, n);
const https = (v) => { try { const u = new URL(String(v || '').trim()); return u.protocol === 'https:' && !u.username && !u.password ? u.toString() : ''; } catch { return ''; } };
const val = (fact) => (fact && typeof fact === 'object' && 'value' in fact ? fact.value : fact);
const slug = (s) => clip(s, 40).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'business';

/** Contrast ratio between two #rrggbb colours (WCAG relative luminance). */
export function contrastRatio(a, b) {
  const lum = (h) => { const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  if (!HEX.test(a) || !HEX.test(b)) return 0;
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Websites name their fonts; the editor offers a fixed list of open-licence families. A discovered name maps to the same family
// when it is offered, otherwise to a compatible one, otherwise to the design default. A proprietary font is never copied.
const FONT_ALIASES = [
  [/proxima|gotham|avenir|futura|brandon/i, 'montserrat'], [/helvetica|arial|segoe|roboto|system-ui|sans-serif|verdana|tahoma/i, 'inter'],
  [/open sans|source sans|lato|noto sans|ubuntu/i, 'dm-sans'], [/georgia|times|garamond|baskerville|palatino/i, 'lora'],
  [/playfair|didot|bodoni/i, 'playfair'], [/serif/i, 'lora'], [/impact|oswald|league gothic/i, 'anton'],
];
export function matchFont(name) {
  const n = clip(name, 80).toLowerCase();
  if (!n) return { key: '', exact: false, note: '' };
  const exact = FONT_OPTIONS.find((o) => o.value && (o.label.toLowerCase().replace(/\s*\(.*\)$/, '') === n || o.value === n.replace(/\s+/g, '-')));
  if (exact) return { key: exact.value, exact: true, note: `${clip(name, 80)} is offered, so it is used as it is.` };
  const alias = FONT_ALIASES.find(([re]) => re.test(n));
  if (alias) return { key: alias[1], exact: false, note: `${clip(name, 80)} is not offered; a similar open-licence font is used instead.` };
  return { key: '', exact: false, note: `${clip(name, 80)} is not offered, so the design's own font is kept.` };
}

const facts = (list) => (Array.isArray(list) ? list.filter(Boolean) : []);
const messaging = (p, kind) => facts(p?.brand?.messaging).find((m) => val(m)?.kind === kind);
const contact = (p, kind) => facts(p?.contacts).find((c) => val(c)?.kind === kind);

/** Short price line, only when the page published a price. */
const priced = (o) => [clip(o.description, 160), o.price ? `From the site: ${clip(o.price, 40)}` : ''].filter(Boolean).join(' ');

/**
 * @param {object} profile  vo-public-profile/1
 * @param {object} [o]
 * @param {string} [o.videoUrl]       https link of the video to place in the hero
 * @param {string} [o.posterUrl]      https picture for the video slot
 * @param {{assetUrls?:string[], testimonials?:number[]}} [o.approved]
 * @param {string} [o.bookingUrl] [o.purchaseUrl]  https links
 * @param {string} [o.ctaLabel]
 * @param {number} [o.now]
 * @returns {{ editorData:object, sources:{section:string,sourceUrl:string}[], skipped:{section:string,reason:string}[], warnings:string[], used:string[], font:object }}
 */
export function buildPageFromBusiness(profile, o = {}) {
  const p = profile || {};
  const approvedUrls = new Set(facts(o.approved?.assetUrls).map(https).filter(Boolean));
  const approvedQuotes = new Set(o.approved?.testimonials || []);
  const now = o.now ?? Date.now();
  const sources = []; const skipped = []; const warnings = []; const used = [];
  const mark = (section, fact) => { used.push(section); const u = fact?.sourceUrl; if (u) sources.push({ section, sourceUrl: u }); };
  const skip = (section, reason) => skipped.push({ section, reason });
  const id = slug(val(p.businessName) || p.website || 'business');
  const cid = (s) => `${id}-${s}`;

  const name = clip(val(p.businessName), 120) || '';
  if (!name) warnings.push('No business name was found, so the page says "Your business". Type the name in the editor.');
  const display = name || 'Your business';
  const color = facts(p.brand?.colors).map(val).find((c) => HEX.test(c)) || '';
  const accent = color || '#2563eb';
  if (!color) skip('brand colour', 'No brand colour was found, so a default blue is used.');
  else if (contrastRatio(accent, '#ffffff') < 3) warnings.push(`The brand colour ${accent} is pale on a white page (contrast ${contrastRatio(accent, '#ffffff').toFixed(1)}:1). Buttons stay readable, but check headings.`);
  const fontFact = facts(p.brand?.fonts)[0];
  const font = matchFont(val(fontFact));
  if (font.note) warnings.push(font.note);

  const logoFact = facts(p.brand?.logos).find((l) => approvedUrls.has(https(val(l)?.url)));
  const logo = https(val(logoFact)?.url);
  if (!logo) skip('logo', facts(p.brand?.logos).length ? 'The logo found has not been approved for public use.' : 'No logo was found.');

  const slogan = val(messaging(p, 'slogan'))?.text || '';
  const headline = val(messaging(p, 'headline'))?.text || '';
  const about = val(messaging(p, 'messaging'))?.text || '';
  const phone = clip(val(contact(p, 'phone'))?.value, 60);
  const email = clip(val(contact(p, 'email'))?.value, 200);
  const booking = https(o.bookingUrl); const purchase = https(o.purchaseUrl);
  const ctaLabel = clip(o.ctaLabel, 40) || (booking ? 'Book now' : 'Get in touch');
  const ctaUrl = booking || '#contact';

  const content = [];
  const nav = [];
  const link = (label, anchor) => nav.push({ label, url: anchor });

  // ---------- Hero (always) ----------
  const heroImage = facts(p.assets).map((a) => https(a.url)).find((u) => approvedUrls.has(u) && u !== logo) || '';
  const poster = https(o.posterUrl) || heroImage;
  const bullets = [slogan && { text: clip(slogan, 90) }, phone && { text: `Call ${phone}` }].filter(Boolean);
  content.push({
    type: 'Hero', props: {
      id: cid('hero'), variant: 'copy-video-form', eyebrow: 'A video made for {{firstname|you}}', headline: clip(headline || `${display}: [[welcome]]`, 120),
      subhead: clip(about || slogan, 220), bullets, buttons: [{ label: ctaLabel, url: ctaUrl, style: 'primary' }], chip: '', photo: poster,
      slotImage: poster, slotVideo: https(o.videoUrl), bakedPlay: 'no', viewerType: https(o.videoUrl) ? 'video' : 'auto', viewerAlt: `Video from ${display}`,
      viewerAspect: '', viewerControls: 'yes', viewerAutoplay: 'no', viewerLoop: 'no', viewerCaption: '', showForm: 'no', formTitle: '', formSubtitle: '', formFields: [], submitLabel: 'Send', privacy: '',
    },
  });
  mark('hero', messaging(p, 'headline') || messaging(p, 'slogan') || p.businessName);
  if (!https(o.videoUrl)) skip('video', 'No video was attached yet. Add one in the hero.');

  // ---------- Services / products ----------
  const services = facts(p.services).filter((f) => clip(val(f)?.name));
  if (services.length) {
    link('Services', '#services');
    content.push({ type: 'TextBlock', props: { id: cid('services-h'), anchor: 'services', eyebrow: '', title: 'What we do', text: '', align: 'center' } });
    content.push({ type: 'Grid', props: { id: cid('services'), columns: 2, items: [{ type: 'FeaturesCard', props: { id: cid('services-list'), columns: 2, title: '', items: services.slice(0, 8).map((f) => ({ icon: 'check', title: clip(val(f).name, 80), text: priced(val(f)) })) } }] } });
    services.slice(0, 8).forEach((f) => mark('services', f));
  } else skip('services', 'No services were found on the pages read.');
  const products = facts(p.products).filter((f) => clip(val(f)?.name));
  if (products.length) {
    link('Products', '#products');
    content.push({ type: 'TextBlock', props: { id: cid('products-h'), anchor: 'products', eyebrow: '', title: 'Products', text: '', align: 'center' } });
    content.push({ type: 'Grid', props: { id: cid('products'), columns: 2, items: [{ type: 'FeaturesCard', props: { id: cid('products-list'), columns: 2, title: '', items: products.slice(0, 8).map((f) => ({ icon: 'check', title: clip(val(f).name, 80), text: priced(val(f)) })) } }] } });
    products.slice(0, 8).forEach((f) => mark('products', f));
    if (purchase) content.push({ type: 'CtaBar', props: { id: cid('buy'), text: 'Ready to order?', label: 'Buy online', url: purchase, icon: '' } });
  } else skip('products', 'No products were found on the pages read.');

  // ---------- Gallery (approved pictures only) ----------
  const gallery = facts(p.assets).filter((a) => ['product', 'service', 'storefront', 'office', 'team', 'completed_work', 'location'].includes(a.category) && approvedUrls.has(https(a.url)) && https(a.url) !== poster).slice(0, 6);
  if (gallery.length) {
    link('Gallery', '#gallery');
    content.push({ type: 'TextBlock', props: { id: cid('gallery-h'), anchor: 'gallery', eyebrow: '', title: 'Gallery', text: '', align: 'center' } });
    content.push({ type: 'Grid', props: { id: cid('gallery'), columns: Math.min(3, gallery.length), items: gallery.map((a, i) => ({ type: 'PageImage', props: { id: cid(`photo-${i + 1}`), src: https(a.url), alt: clip(a.altText, 120) || `${display}: ${a.category.replace(/_/g, ' ')}`, rounded: 'yes' } })) } });
    gallery.forEach((a) => { used.push('gallery'); if (a.sourceUrl) sources.push({ section: 'gallery', sourceUrl: a.sourceUrl }); });
  } else skip('gallery', facts(p.assets).length ? 'Pictures were found, but none is approved for public use yet.' : 'No pictures were found.');

  // ---------- Offers (fresh only) ----------
  const offers = facts(p.offers).filter((f) => val(f)?.title && isFresh(f, 'offers', now));
  if (offers.length) {
    content.push({ type: 'CtaBar', props: { id: cid('offer'), text: clip(val(offers[0]).title, 140), label: ctaLabel, url: ctaUrl, icon: '' } });
    mark('offers', offers[0]);
  } else skip('offers', facts(p.offers).length ? 'The offers found are more than a day old, so none is shown. Check the site and add one yourself.' : 'No offers were found.');

  // ---------- Testimonials (permission required) ----------
  const quotes = facts(p.testimonials).filter((f, i) => val(f)?.quote && (val(f).permission === 'granted' || approvedQuotes.has(i)));
  if (quotes.length) {
    link('Reviews', '#reviews');
    content.push({ type: 'TextBlock', props: { id: cid('reviews-h'), anchor: 'reviews', eyebrow: '', title: 'What customers say', text: '', align: 'center' } });
    content.push({ type: 'Grid', props: { id: cid('reviews'), columns: Math.min(3, quotes.length), items: quotes.slice(0, 3).map((f, i) => ({ type: 'QuoteCard', props: { id: cid(`quote-${i + 1}`), columns: 1, heading: '', quotes: [{ text: clip(val(f).quote, 300), name: clip(val(f).attribution, 80), role: '', avatar: '', avatarAlt: '' }] } })) } });
    quotes.slice(0, 3).forEach((f) => mark('testimonials', f));
  } else skip('testimonials', facts(p.testimonials).length ? 'Testimonials were found, but permission to use them has not been recorded.' : 'No testimonials were found.');

  // ---------- FAQs ----------
  const faqs = facts(p.faqs).filter((f) => val(f)?.question && val(f)?.answer);
  if (faqs.length) {
    link('FAQ', '#faq');
    content.push({ type: 'TextBlock', props: { id: cid('faq-h'), anchor: 'faq', eyebrow: '', title: 'Questions', text: '', align: 'center' } });
    content.push({ type: 'Grid', props: { id: cid('faq'), columns: 1, items: [{ type: 'FaqCard', props: { id: cid('faq-list'), columns: 1, title: '', items: faqs.slice(0, 8).map((f) => ({ q: clip(val(f).question, 160), a: clip(val(f).answer, 400) })) } }] } });
    faqs.slice(0, 8).forEach((f) => mark('faqs', f));
  } else skip('faqs', 'No questions and answers were found.');

  // ---------- Locations and hours ----------
  const places = facts(p.locations).filter((f) => val(f)?.address || val(f)?.hours);
  if (places.length) {
    link('Visit', '#visit');
    content.push({ type: 'TextBlock', props: { id: cid('visit-h'), anchor: 'visit', eyebrow: '', title: 'Find us', text: '', align: 'center' } });
    content.push({ type: 'Grid', props: { id: cid('visit'), columns: 1, items: [{ type: 'ChecklistCard', props: { id: cid('visit-list'), columns: 1, title: '', text: '', items: places.slice(0, 4).flatMap((f) => [val(f).address && { label: clip(val(f).address, 160), value: '' }, val(f).hours && { label: `Hours: ${clip(val(f).hours, 160)}`, value: '' }].filter(Boolean)) } }] } });
    places.slice(0, 4).forEach((f) => mark('locations', f));
  } else skip('locations', 'No address or opening hours were found.');

  // ---------- Lead form (always) ----------
  content.push({
    type: 'ContactBand', props: {
      id: cid('contact'), eyebrow: '', title: booking ? `Book with ${display}` : `Talk to ${display}`, text: 'Leave your details and we will get back to you.',
      fields: [{ key: 'name', label: 'Name', type: 'text', required: true }, { key: 'email', label: 'Email', type: 'email', required: true }, { key: 'phone', label: 'Phone', type: 'tel', required: false }, { key: 'message', label: 'How can we help?', type: 'textarea', required: false }],
      submitLabel: ctaLabel, successMessage: 'Thanks! We will be in touch.',
    },
  });
  if (booking) content.push({ type: 'CtaBar', props: { id: cid('book'), text: 'Prefer to pick a time?', label: 'Book now', url: booking, icon: 'calendar' } });

  // ---------- Footer ----------
  const social = facts(p.contacts).map(val).filter((c) => /^social:/.test(c?.kind || '') && https(c.value)).slice(0, 5)
    .map((c) => ({ icon: c.kind.slice(7), url: https(c.value) }));
  content.push({ type: 'Footer', props: { id: cid('footer'), logo: '', logoAlt: '', text: [`© ${display}`, phone, email].filter(Boolean).join('  ·  '), links: [], social } });
  if (phone) mark('contact', contact(p, 'phone'));
  if (email) mark('contact', contact(p, 'email'));

  content.unshift({ type: 'NavBar', props: { id: cid('nav'), brand: display, logo, logoAlt: logo ? `${display} logo` : '', links: nav, loginLabel: '', loginUrl: '', ctaLabel, ctaUrl } });
  if (logo) mark('logo', logoFact);

  return {
    editorData: { root: { props: { design: 'clean', accent, background: '#ffffff', text: '#0f172a', surface: '', headingFont: font.key, bodyFont: font.key } }, content },
    sources, skipped, warnings, used: [...new Set(used)], font, brandAccent: !!color,
  };
}
