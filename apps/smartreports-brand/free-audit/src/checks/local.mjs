import { finding as f, readable, result } from '../util.mjs';

const PHONE = /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const GENERIC = /^(WebSite|WebPage|BreadcrumbList|Article|BlogPosting|ImageObject|ListItem|FAQPage|Product|Offer|Person|Event)$/i;
const JUNK_MAIL = /(example|sentry|wixpress|yourdomain|domain\.com|email\.com)/i;

function jsonLd(pages) {
  const nodes = [];
  for (const p of pages) p.$('script[type="application/ld+json"]').each((_, el) => { try { const j = JSON.parse(p.$(el).text()); (Array.isArray(j) ? j : j['@graph'] || [j]).forEach((n) => n && typeof n === 'object' && nodes.push(n)); } catch { /* invalid JSON-LD */ } });
  return nodes;
}

/** The business's public contact details, as published on its own site. */
export function local(ctx) {
  const { home } = ctx;
  const pages = ctx.pages.filter(readable); // contact details on an error or refusal page are not the business's
  const $ = home.$;
  const out = [];
  const nodes = jsonLd(pages);
  // Schema.org has hundreds of local business types (Plumber, Dentist, Electrician ...), so a node counts when it carries an address or phone
  // and is not an obviously generic type, or when its type name says it is an organisation or business.
  const typesOf = (n) => [].concat(n['@type'] || []).join(' ');
  const biz = nodes.find((n) => (n.address || n.telephone) && !GENERIC.test(typesOf(n))) || nodes.find((n) => /Business|Organization|Store|Restaurant|Corporation/i.test(typesOf(n)));

  const phones = new Set($('a[href^="tel:"]').toArray().map((a) => $(a).attr('href').replace(/^tel:/i, '').trim()));
  for (const p of pages.slice(0, 4)) for (const m of (p.$('body').text().match(PHONE) || [])) phones.add(m.trim());
  if (biz?.telephone) phones.add(String(biz.telephone));
  const emails = new Set($('a[href^="mailto:"]').toArray().map((a) => $(a).attr('href').replace(/^mailto:/i, '').split('?')[0].trim().toLowerCase()));
  for (const p of pages.slice(0, 4)) for (const m of (p.$('body').text().match(EMAIL) || [])) emails.add(m.toLowerCase());
  const mail = [...emails].filter((e) => !JUNK_MAIL.test(e)).slice(0, 5);

  const a = biz?.address;
  const address = typeof a === 'string' ? a : a ? [a.streetAddress, a.addressLocality, a.addressRegion, a.postalCode].filter(Boolean).join(', ') : ($('address').first().text().replace(/\s+/g, ' ').trim() || null);
  const hours = biz?.openingHours || biz?.openingHoursSpecification ? 'published' : (/\b(mon|monday)[^.]{0,40}(am|pm|\d{1,2}:\d{2})/i.test($('body').text()) ? 'on page' : null);
  const map = pages.filter(readable).some((p) => p.$('iframe[src*="google.com/maps"],iframe[src*="maps.google"],iframe[src*="openstreetmap.org"]').length);
  const name = biz?.name || $('meta[property="og:site_name"]').attr('content') || ($('head > title').text().split(/[|–—-]/).pop() || '').trim() || null;

  out.push(phones.size ? f('pass', `A phone number is published (${[...phones][0]}).`, undefined, 2) : f('warn', 'No phone number found on the pages checked.', 'Publish a phone number in the header and footer.', 2));
  out.push(mail.length ? f('pass', `A contact email is published (${mail[0]}).`) : f('info', 'No email address is published (a form may be used instead).'));
  out.push(address ? f('pass', `A business address is published (${address.slice(0, 90)}).`, undefined, 2) : f('warn', 'No street address found, which weakens trust and local search.', 'Publish the business address in the footer, marked up with <address>.', 2));
  out.push(hours ? f('pass', 'Opening hours are published.') : f('info', 'No opening hours found.'));
  out.push(map ? f('pass', 'A map is embedded.') : f('info', 'No embedded map found.'));
  out.push(biz ? f('pass', `LocalBusiness / Organization structured data is present (${[].concat(biz['@type']).join(', ')}).`, undefined, 2) : f('warn', 'No LocalBusiness structured data, so search engines cannot read the name, address and hours reliably.', 'Add LocalBusiness JSON-LD with name, address, phone, hours and social profiles.', 2));
  return result('local', 'Local business details', out, { name, phones: [...phones].slice(0, 5), emails: mail, address, hours, map, schema: biz ? [].concat(biz['@type']).join(', ') : null });
}
