// Services, products and offers: what the business sells, as far as its public pages show it. Names come from structured data (Service, Product,
// Offer), service and product pages, the menu and the homepage's own service lists; prices and incentives from the text. This is a reading of
// the pages, not a catalogue: it says "detected", clips every name and never repeats a page's text beyond a short label.
import { clip, finding as f, pageText, readable, result } from '../util.mjs';
import { readStructured } from './structured.mjs';

const SERVICE_PATH = /\/(services?|products?|shop|store|menu|treatments?|solutions|what-we-do|our-services|packages|pricing|rates|specials|offers|classes|programs?|repairs?|installation)(\/|$)/i;
const SERVICE_HEADING = /\b(services?|what we (do|offer)|solutions|products?|treatments?|our work|specialt(y|ies)|we (offer|provide)|menu)\b/i;
const PRICE = /(?:\$|£|€|USD\s?|CAD\s?|AUD\s?)\s?\d[\d,]*(?:\.\d{2})?|\b(?:from|starting at|starts at|only|just)\s+(?:\$|£|€)\s?\d[\d,]*(?:\.\d{2})?/gi;
const OFFER = [
  [/\b\d{1,2}\s?%\s?off\b|\bsave\s+(?:up to\s+)?(?:\$|£|€)?\d+/i, 'a discount'], [/\bfree\s+(?:quote|estimate|consultation|inspection|assessment|trial|shipping|delivery|diagnostic)\b/i, 'a free quote, trial or consultation'],
  [/\b(?:special offer|limited[- ]time|this month only|seasonal (?:offer|special)|new customer|first[- ](?:visit|order|time))\b/i, 'a limited or first-time offer'], [/\b(?:financing|payment plans?|0\s?% (?:apr|interest)|buy now,? pay later)\b/i, 'financing'],
  [/\b(?:coupon|promo code|voucher|referral (?:bonus|reward|discount))\b/i, 'a coupon or referral reward'], [/\b(?:satisfaction|money[- ]back|lifetime|\d+[- ]year)\s+(?:guarantee|warranty)\b/i, 'a guarantee or warranty'],
];
const label = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const goodName = (s) => s.length >= 3 && s.length <= 48 && /[A-Za-z]/.test(s) && !/^(home|about|contact|blog|news|login|sign in|cart|search|menu|more|learn more|read more|get started|book now|call now|privacy|terms)$/i.test(s) && !/https?:|@|\.com\b/i.test(s);

export async function offerings(ctx) {
  const pages = ctx.pages.filter(readable);
  const { home } = ctx;
  const out = [];
  const services = new Map(); const products = new Map(); // lower-case name -> label
  const add = (map, name) => { const n = label(name); if (goodName(n) && map.size < 24 && !map.has(n.toLowerCase())) map.set(n.toLowerCase(), clip(n, 48)); };

  // 1. Structured data names the offering outright.
  let schemaOffers = 0;
  for (const p of pages) {
    const s = readStructured(p);
    for (const it of s.items) {
      if (it.type === 'Offer' || it.type === 'AggregateOffer') schemaOffers++;
    }
    p.$('script[type="application/ld+json"]').each((_, el) => {
      let doc; try { doc = JSON.parse(p.$(el).contents().text()); } catch { return; }
      const walk = (n, depth = 0) => {
        if (depth > 5 || !n || typeof n !== 'object') return;
        if (Array.isArray(n)) { n.slice(0, 80).forEach((x) => walk(x, depth + 1)); return; }
        const types = [].concat(n['@type'] || []);
        if (types.includes('Service') && typeof n.name === 'string') add(services, n.name);
        if (types.includes('Product') && typeof n.name === 'string') add(products, n.name);
        if (Array.isArray(n['@graph'])) walk(n['@graph'], depth + 1);
        for (const k of ['hasOfferCatalog', 'itemListElement', 'makesOffer', 'offers', 'itemOffered']) if (n[k]) walk(n[k], depth + 1);
      };
      walk(doc);
    });
  }

  // 2. Pages and menu links that look like a service or product.
  const servicePages = pages.filter((p) => { try { return p.url !== home.url && SERVICE_PATH.test(new URL(p.url).pathname); } catch { return false; } }).map((p) => ({ url: p.url, title: clip(label(p.$('h1').first().text() || p.$('head > title').text()), 60) }));
  const menu = new Map();
  for (const a of home.$('nav a[href], header a[href]').toArray()) {
    const href = home.$(a).attr('href') || '';
    let path = ''; try { path = new URL(href, home.url).pathname; } catch { continue; }
    if (SERVICE_PATH.test(path) && !/^\/(services?|products?|shop|store|menu|pricing)\/?$/i.test(path)) { const t = label(home.$(a).text()); if (goodName(t)) menu.set(path, t); }
  }
  for (const [path, t] of menu) add(/\/(products?|shop|store|menu)(\/|$)/i.test(path) ? products : services, t);

  // 3. The homepage's own service list: the headings or list items under an "our services" heading.
  home.$('h2').each((_, el) => {
    if (!SERVICE_HEADING.test(label(home.$(el).text()))) return;
    const scope = home.$(el).parent();
    scope.find('h3, h4, li').slice(0, 20).each((__, x) => { const t = label(home.$(x).clone().children('ul,ol').remove().end().text()); if (goodName(t) && t.split(' ').length <= 6) add(services, t); });
  });

  // 4. Prices and incentives in the pages' text.
  const texts = pages.map((p) => ({ url: p.url, text: pageText(p.$) }));
  const prices = []; const offers = new Map();
  for (const { text } of texts) {
    for (const m of text.match(PRICE) || []) if (prices.length < 6) prices.push(clip(m, 24));
    for (const [re, name] of OFFER) if (re.test(text) && !offers.has(name)) offers.set(name, true);
  }
  const homeText = texts.find((t) => t.url === home.url);
  const homeOffer = [...offers.keys()].filter((name) => OFFER.some(([re, n]) => n === name && homeText && re.test(homeText.text)));
  const pricingLink = pages.some((p) => p.$('a[href]').toArray().some((a) => /pricing|prices?|rates|packages|plans/i.test(`${p.$(a).attr('href') || ''} ${p.$(a).text()}`)));

  const sNames = [...services.values()]; const pNames = [...products.values()];
  const offeringNames = sNames.length + pNames.length;
  if (servicePages.length >= 3) out.push(f('pass', `The site has ${servicePages.length} service or product pages, so each offering can rank on its own.`, undefined, 2));
  else if (servicePages.length >= 1) out.push(f('warn', `Only ${servicePages.length} service or product page${servicePages.length > 1 ? 's were' : ' was'} found${sNames.length > servicePages.length ? ` although about ${sNames.length} services are listed` : ''}.`, 'Give each main service its own page with a clear headline, a short description, pricing guidance, photos and a call to action. One page per service is how local searches find you.', 2));
  else out.push(f(offeringNames ? 'warn' : 'info', offeringNames ? `The site lists about ${offeringNames} offerings but none has its own page.` : 'No dedicated service or product pages were found, and the offering could not be read from the pages.', 'Create a page for each main service or product. Each should target the words customers search for, such as “emergency plumber in <town>”.', 2));
  if (offeringNames) out.push(f('info', `Detected offerings: ${[...sNames, ...pNames].slice(0, 10).join(', ')}${offeringNames > 10 ? ` and ${offeringNames - 10} more` : ''}.`));

  if (prices.length || pricingLink) out.push(f('pass', `Prices or pricing guidance appear on the site${prices.length ? ` (for example ${prices.slice(0, 2).join(', ')})` : ''}.`));
  else out.push(f('warn', 'No prices, “from” prices or pricing page were found. Visitors who cannot gauge the cost often leave for a competitor who shows it.', 'Add starting prices, typical ranges or at least a pricing page that explains what affects the cost.'));

  if (offers.size) out.push(f('pass', `The site makes an offer to visitors (${[...offers.keys()].slice(0, 3).join(', ')}).`, undefined, 2));
  else out.push(f('warn', 'No offer, free quote, guarantee or incentive was found, so there is little reason to act today.', 'Add one clear offer to the homepage, such as a free quote, a first-visit discount or a satisfaction guarantee.', 2));
  if (offers.size && !homeOffer.length) out.push(f('info', 'The offers are not on the homepage, where most visitors start. Surface the best one there.'));

  return result('offerings', 'Services and offers', out, { services: sNames, products: pNames, servicePages: servicePages.slice(0, 12), offers: [...offers.keys()], prices: prices.slice(0, 6), pricingLink, schemaOffers });
}
