// How easy the site is to move around and trust, and whether each thing it sells (and the town it is in) has a page of its own. Everything here is read from
// the pages already crawled, so a statement like "no About page" means "no link to one on the pages read", which the finding says in plain words.
import { clip, finding as f, readable, result, sameSite, abs, baseOf } from '../util.mjs';

const ABOUT = /\/(about|about-us|our-story|who-we-are|our-team|meet-the-team|company)(\/|$|\.)/i;
const TEAM = /\/(team|our-team|meet-the-team|staff|people|our-people|leadership)(\/|$|\.)/i;
const PRIVACY = /privacy|cookie-policy|data-protection/i;
const TERMS = /terms|conditions|legal|disclaimer/i;
const STREET = /\b\d{1,5}\s+(?:[A-Z][\w.'-]*\s+){1,4}(?:street|st|road|rd|avenue|ave|boulevard|blvd|lane|ln|drive|dr|way|court|ct|place|pl|highway|hwy|parkway|pkwy|square|sq|terrace|close)\b\.?/i;
const GENERIC = /^(click here|here|read more|learn more|more|more info|this|link|view|details|see more|continue|continue reading|find out more)$/i;
const AUTH = /guarantee|certified|licensed|insured|accredited|award|years of experience|bbb|since\s+(19|20)\d\d|family[- ]owned|locally owned/i;

const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const words = (s) => slug(s).split(' ').filter((w) => w.length > 3);
const pathOf = (u) => { try { return new URL(u).pathname; } catch { return ''; } };

/** The links in a page's own text: inside <main>/<article> if there is one, otherwise the body without its menu, header, footer and sidebar. */
function contextual($) {
  const main = $('main, article, [role=main]').first();
  if (main.length) return main.find('a[href]').toArray().map((a) => $(a));
  const body = $('body').clone();
  body.find('nav,header,footer,aside,[role=navigation],script,style').remove();
  return body.find('a[href]').toArray().map((a) => $(a));
}

/** Does any page or link on the site stand for this service? Matches when every long word of the service name is in a page's address, title or main heading, or in a link's words. */
export function hasPageFor(service, site) {
  const need = words(service);
  if (!need.length) return true;
  const hit = (text) => { const have = new Set(words(text)); return need.every((w) => have.has(w) || [...have].some((x) => x.startsWith(w.slice(0, Math.max(4, w.length - 2))))); };
  for (const p of site.pages) {
    if (p.url === site.home.url || !readable(p)) continue;
    if (hit(`${pathOf(p.url)} ${p.$('head > title').first().text()} ${p.$('h1').first().text()}`)) return true;
  }
  // A page the crawl already found broken (404, 5xx) is not a service page, even when a link points at it.
  const key = (u) => String(u).replace(/#.*$/, '').replace(/\/+$/, '');
  const failed = new Set(site.pages.filter((p) => !readable(p)).map((p) => key(p.url)));
  for (const p of site.pages.filter(readable)) {
    for (const a of p.$('a[href]').toArray()) {
      const u = abs(p.$(a).attr('href') || '', baseOf(p));
      if (!u || !sameSite(u, site.home.url) || pathOf(u) === '/' || pathOf(u) === '' || failed.has(key(u))) continue;
      if (hit(`${pathOf(u)} ${p.$(a).text()}`)) return true;
    }
  }
  return false;
}

export function experience(ctx) {
  const { home } = ctx;
  const pages = ctx.pages.filter(readable);
  const $ = home.$;
  const out = [];
  const prior = ctx.prior || (() => ({}));
  const nameOf = (p) => pathOf(p.url) || p.url;

  // ---- Navigation ----
  const menu = new Map();
  for (const a of $('nav a[href], header a[href], [role=navigation] a[href]').toArray()) {
    const u = abs($(a).attr('href') || '', baseOf(home));
    const t = $(a).text().replace(/\s+/g, ' ').trim();
    if (!u || !sameSite(u, home.url) || !t || t.length > 40 || /^(skip|jump)/i.test(t)) continue;
    const key = u.replace(/#.*$/, '').replace(/\/+$/, '');
    if (!menu.has(key)) menu.set(key, { text: t, url: u });
  }
  const menuLinks = [...menu.values()].filter((m) => pathOf(m.url) !== '/' && pathOf(m.url) !== '');
  if (!menuLinks.length) out.push(f('warn', 'No menu links were found in the homepage the server sends, so visitors (and search engines) may have no clear way to the other pages. (A menu drawn only by JavaScript would not show here.)', 'Add a plain HTML menu with links to the main pages.', 2, home.url));
  else if (menuLinks.length > 9) out.push(f('warn', `The menu has ${menuLinks.length} links. Visitors choose faster from five to seven.`, 'Group the smaller pages under a few headings.', 1, home.url));
  else out.push(f('pass', `The menu has ${menuLinks.length} link${menuLinks.length > 1 ? 's' : ''} to the main pages (${menuLinks.slice(0, 5).map((m) => clip(m.text, 20)).join(', ')}).`, undefined, 2, home.url));
  const contactInMenu = menuLinks.some((m) => /contact|get in touch|quote|book|call/i.test(`${m.text} ${pathOf(m.url)}`));
  if (menuLinks.length) out.push(contactInMenu ? f('pass', 'The menu leads to a contact or booking page.', undefined, 1, home.url) : f('warn', 'The menu has no link to a contact, quote or booking page.', 'Add a Contact link to the menu on every page.', 1, home.url));
  const inner = pages.filter((p) => p !== home).slice(0, 5);
  const withMenu = inner.filter((p) => p.$('nav a[href], header a[href], [role=navigation] a[href]').length >= 2);
  if (inner.length >= 2 && withMenu.length < inner.length) out.push(f('warn', `${inner.length - withMenu.length} of the ${inner.length} inner pages read have no menu, so visitors who land on them have nowhere to go next.`, 'Show the same header menu on every page.', 1, inner.find((p) => !withMenu.includes(p)).url));

  // ---- Trust signals ----
  const allLinks = pages.flatMap((p) => p.$('a[href]').toArray().map((a) => ({ text: p.$(a).text().replace(/\s+/g, ' ').trim(), href: p.$(a).attr('href') || '', page: p.url })));
  const find = (re) => allLinks.find((l) => re.test(l.href) || re.test(l.text));
  const bodyText = pages.map((p) => p.$('body').text()).join(' ').replace(/\s+/g, ' ');
  const hasAddress = Boolean(home.$('address').length || /"streetAddress"/i.test(pages.map((p) => p.html).join('\n')) || STREET.test(bodyText));
  const trust = [
    { id: 'about', label: 'An About page', found: Boolean(find(ABOUT) || find(/^about( us)?$/i)), source: (find(ABOUT) || find(/^about( us)?$/i) || {}).page },
    { id: 'team', label: 'A team or people page', found: Boolean(find(TEAM)), source: (find(TEAM) || {}).page },
    { id: 'privacy', label: 'A privacy policy', found: Boolean(find(PRIVACY)), source: (find(PRIVACY) || {}).page },
    { id: 'terms', label: 'Terms or legal information', found: Boolean(find(TERMS)), source: (find(TERMS) || {}).page },
    { id: 'address', label: 'A street address', found: hasAddress, source: hasAddress ? home.url : undefined },
    { id: 'credentials', label: 'Guarantees, licences, awards or years in business', found: AUTH.test(bodyText), source: AUTH.test(bodyText) ? home.url : undefined },
  ];
  const have = trust.filter((t) => t.found);
  out.push(f(have.length ? 'pass' : 'warn', `${have.length} of ${trust.length} common trust signals are visible on the ${pages.length} page${pages.length > 1 ? 's' : ''} read (${have.map((t) => t.label.toLowerCase().replace(/^an? /, '')).join(', ') || 'none'}).`, have.length ? undefined : 'Add the basics visitors look for: an About page, a privacy policy, and your address or credentials.', 1, home.url));
  const asWarn = ['about', 'privacy'];
  for (const t of trust.filter((x) => !x.found)) {
    const text = `${t.label} was not found among the links and text on the ${pages.length} page${pages.length > 1 ? 's' : ''} read.`;
    const fix = { about: 'Add an About page with who runs the business, how long it has been going and a photo of the team.', privacy: 'Publish a short privacy policy and link it from the footer; visitors and ad platforms look for it.', team: 'Show the people behind the business; named, photographed staff build trust.', terms: 'Link your terms (or a short legal notice) from the footer.', address: 'Show the street address, or at least the service area, in the footer and on the contact page.', credentials: 'State any guarantee, licence, insurance, award or year established near the top of the homepage.' }[t.id];
    out.push(f(asWarn.includes(t.id) ? 'warn' : 'info', text, fix, asWarn.includes(t.id) ? 1 : 1, home.url));
  }

  // ---- Services and towns with a page of their own ----
  const off = prior('offerings');
  const services = (off.services || []).slice(0, 8);
  const gaps = services.filter((s) => !hasPageFor(s, ctx));
  if (services.length >= 2) {
    if (gaps.length) out.push(f('warn', `${gaps.length} of the ${services.length} services named on the site have no page of their own among the pages and links read (${gaps.slice(0, 4).map((g) => `“${clip(g, 28)}”`).join(', ')}).`, 'Give each service its own page with a plain description, a price guide and a call to action, so each can be found in search.', 2, home.url));
    else out.push(f('pass', `Each of the ${services.length} services named on the site has a page of its own.`, undefined, 2, home.url));
  }
  const addr = String((prior('local') || {}).address || '').split(',').map((s) => s.trim());
  const city = (ctx.hint && ctx.hint.place ? String(ctx.hint.place).split(',')[0].trim() : '') || (addr.length >= 3 ? addr[1] : '');
  let locationPage = null;
  if (city && city.length >= 3) {
    const c = slug(city);
    const target = pages.find((p) => p !== home && slug(`${pathOf(p.url)} ${p.$('head > title').first().text()} ${p.$('h1').first().text()}`).includes(c))
      || allLinks.map((l) => ({ url: abs(l.href, home.url), text: l.text })).find((l) => l.url && sameSite(l.url, home.url) && l.url !== home.url && slug(`${pathOf(l.url)} ${l.text}`).includes(c));
    locationPage = target ? (target.url || target) : null;
    const inHome = slug(`${$('head > title').text()} ${$('h1').first().text()}`).includes(c);
    out.push(locationPage ? f('pass', `A page speaks to customers in ${city} by name (${clip(pathOf(locationPage) || locationPage, 40)}).`, undefined, 1, locationPage) : inHome ? f('pass', `The homepage title or main heading names ${city}.`, undefined, 1, home.url) : f('warn', `Nothing among the pages and links read names ${city}: no page, title or main heading for the town the business is in.`, `Add a page (or at least a heading) for each area served, such as “${clip(services[0] || 'Our services', 24)} in ${city}”.`, 1, home.url));
  }

  // ---- Internal links ----
  const internal = [];
  const isolated = [];
  for (const p of pages) {
    const mine = contextual(p.$).map((a) => ({ a, u: abs(a.attr('href') || '', baseOf(p)), t: a.text().replace(/\s+/g, ' ').trim() })).filter((x) => x.u && sameSite(x.u, home.url) && x.u.replace(/#.*$/, '') !== p.url.replace(/#.*$/, ''));
    internal.push(...mine.map((x) => ({ ...x, page: p.url })));
    if (p !== home && mine.length < 2 && !/contact|privacy|terms|thank/i.test(pathOf(p.url))) isolated.push(p);
  }
  const generic = internal.filter((x) => GENERIC.test(x.t));
  if (internal.length >= 4) out.push(generic.length >= 3 && generic.length / internal.length >= 0.25 ? f('warn', `${generic.length} of ${internal.length} links inside the page text say things like “${clip(generic[0].t, 20)}”, which tell visitors and search engines nothing about where they lead.`, 'Name the destination in the link: “see our boiler repair prices”, not “click here”.', 1, generic[0].page) : f('pass', 'Links inside the page text use descriptive wording.', undefined, 1, home.url));
  const candidates = pages.filter((p) => p !== home && !/contact|privacy|terms|thank/i.test(pathOf(p.url)));
  if (candidates.length >= 2) out.push(isolated.length ? f('warn', `${isolated.length} of ${candidates.length} inner pages link to fewer than two other pages in their own text (${isolated.slice(0, 3).map(nameOf).join(', ')}).`, 'Link each page to two or three related pages (a service to its price page, a post to the service it explains) so visitors keep going and search engines see how the site fits together.', 1, isolated[0].url) : f('pass', 'Inner pages link on to other pages in their own text.', undefined, 1, home.url));

  return result('experience', 'Navigation, trust and structure', out, { menu: menuLinks.slice(0, 12).map((m) => ({ text: clip(m.text, 40), url: m.url })), trust: trust.map((t) => ({ id: t.id, label: t.label, found: t.found, source: t.source || null })), services, serviceGaps: gaps, city: city || null, locationPage, internalLinks: internal.length, genericAnchors: generic.length, isolatedPages: isolated.slice(0, 8).map((p) => p.url), pagesRead: pages.length });
}
