/**
 * SEO rules over extracted page signals (see pageExtract.js). Pure: data in, issues out.
 * An issue is { id, area, severity: 'high'|'medium'|'low', title, detail, fix, url, evidence: string[] }.
 */
import { bareHost, sameSite } from './pageExtract.js';

export const SEVERITY_ORDER = { high: 0, medium: 1, low: 2 };
export const issue = (id, area, severity, title, detail, fix, url = '', evidence = []) => ({ id, area, severity, title, detail, fix, url, evidence: evidence.filter(Boolean).map((e) => String(e).slice(0, 220)) });

export const TITLE_RANGE = { min: 30, max: 60 };
export const DESCRIPTION_RANGE = { min: 70, max: 160 };

/** Checks for one page. `ctx.isHome` makes a few rules (schema, social tags) stricter. */
export function auditPageSeo(p, ctx = {}) {
  const out = [];
  const at = p.url;
  const push = (id, sev, title, detail, fix, evidence) => out.push(issue(id, 'seo', sev, title, detail, fix, at, evidence));

  if (!p.title) push('title-missing', 'high', 'Page has no title', 'The <title> is what search results and browser tabs show.', 'Add a unique title of about 30 to 60 characters that names the service and the place.', []);
  else if (p.titleLength > TITLE_RANGE.max) push('title-long', 'medium', `Title is ${p.titleLength} characters (long)`, 'Search results usually cut titles around 60 characters, so the end may not be shown.', 'Shorten it to about 60 characters, with the main words first.', [p.title]);
  else if (p.titleLength < TITLE_RANGE.min) push('title-short', 'low', `Title is only ${p.titleLength} characters`, 'A very short title leaves room unused to say what the page offers.', 'Expand it to about 30 to 60 characters with the service and the location.', [p.title]);

  if (!p.description) push('description-missing', 'medium', 'Page has no meta description', 'Without one, search engines pick their own snippet from the page text.', 'Write a description of about 70 to 160 characters that says what the visitor gets and invites a click.', []);
  else if (p.descriptionLength > DESCRIPTION_RANGE.max) push('description-long', 'low', `Meta description is ${p.descriptionLength} characters (long)`, 'Descriptions longer than about 160 characters are usually cut in results.', 'Trim it to about 160 characters.', [p.description]);
  else if (p.descriptionLength < DESCRIPTION_RANGE.min) push('description-short', 'low', `Meta description is only ${p.descriptionLength} characters`, 'A short description wastes the space search results offer.', 'Expand it to about 70 to 160 characters.', [p.description]);

  if (!p.h1.length) push('h1-missing', 'high', 'Page has no H1 heading', 'The H1 tells visitors and search engines what the page is about.', 'Add one H1 that states the main service or topic of the page.', p.headings.slice(0, 3).map((h) => `h${h.level}: ${h.text}`));
  else if (p.h1.length > 1) push('h1-multiple', 'medium', `Page has ${p.h1.length} H1 headings`, 'Several H1s blur which topic the page is about.', 'Keep one H1 and turn the others into H2 or H3.', p.h1);
  // heading levels that skip (h1 -> h3)
  let prev = 0; const skips = [];
  for (const h of p.headings) { if (prev && h.level > prev + 1) skips.push(`h${prev} then h${h.level}: ${h.text}`); prev = h.level; }
  if (skips.length) push('heading-skip', 'low', 'Heading levels skip', 'Jumping from one level to a deeper one makes the outline harder for screen readers and search engines to follow.', 'Use H2 under H1, H3 under H2, without gaps.', skips.slice(0, 3));

  if (p.noindex) push('noindex', 'high', 'Page is set to noindex', 'A noindex robots tag asks search engines to leave the page out of results.', 'Remove noindex if the page should be found in search.', [`robots meta: ${p.robotsMeta}`]);
  if (!p.canonical) push('canonical-missing', 'low', 'No canonical link', 'A canonical link tells search engines which address is the main one when a page is reachable at several.', 'Add <link rel="canonical"> with the page\u2019s preferred address.', []);
  else if (!sameSite(p.canonical, p.url)) push('canonical-offsite', 'medium', 'Canonical points to another site', 'The canonical link names a different domain, which asks search engines to prefer that site\u2019s page.', 'Point the canonical at this page\u2019s own address unless that is intended.', [p.canonical]);

  if (!p.hasViewport) push('viewport-missing', 'high', 'No mobile viewport meta tag', 'Without width=device-width phones show a shrunken desktop layout.', 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.', []);
  else if (p.viewportBlocksZoom) push('viewport-zoom', 'medium', 'Viewport blocks pinch zoom', 'Disabling zoom makes the page hard to read for low-vision visitors.', 'Remove user-scalable=no and maximum-scale=1.', [p.viewport]);
  if (!p.lang) push('lang-missing', 'low', 'No lang attribute on <html>', 'The language helps screen readers pronounce text and search engines choose the right audience.', 'Add lang="en" (or the page\u2019s language) to the <html> tag.', []);

  const missingOg = ['title', 'description', 'image'].filter((k) => !p.og[k]);
  if (missingOg.length) push('og-missing', ctx.isHome ? 'medium' : 'low', `Open Graph tags missing: ${missingOg.join(', ')}`, 'These tags control the preview shown when the page is shared in chat or social posts.', 'Add og:title, og:description and og:image meta tags.', Object.keys(p.og).length ? [`found: ${Object.keys(p.og).join(', ')}`] : []);
  if (!p.twitter.card) push('twitter-missing', 'low', 'No Twitter/X card tag', 'Without twitter:card, shared links may show a plain preview on that network.', 'Add <meta name="twitter:card" content="summary_large_image">.', []);

  const noAlt = p.images.filter((i) => !i.hasAlt);
  const emptyAlt = p.images.filter((i) => i.hasAlt && !String(i.alt).trim());
  if (noAlt.length) push('img-alt-missing', noAlt.length >= 3 ? 'high' : 'medium', `${noAlt.length} of ${p.images.length} images have no alt attribute`, 'Alt text is read aloud by screen readers and helps image search understand the picture.', 'Add short descriptive alt text to each meaningful image; use alt="" only for decoration.', noAlt.slice(0, 3).map((i) => i.html));
  if (emptyAlt.length >= 4 && emptyAlt.length === p.images.length) push('img-alt-empty', 'low', 'All images have empty alt text', 'Empty alt is right for decoration but means no picture is described.', 'Describe the images that carry meaning.', emptyAlt.slice(0, 2).map((i) => i.html));

  if (ctx.isHome && !p.schemaTypes.length) push('schema-missing', 'low', 'No schema.org structured data', 'Structured data helps search engines understand a business (name, address, hours, services).', 'Add JSON-LD such as LocalBusiness with name, address, phone, opening hours and the services offered.', []);
  if (p.wordCount < 150 && !p.noindex) push('thin-content', 'medium', `Only about ${p.wordCount} words of text`, 'Pages with very little text give search engines and visitors little to go on.', 'Add useful detail: what is offered, who it is for, prices or ranges, the area served and common questions.', []);
  if (p.hasMetaRefresh) push('meta-refresh', 'low', 'Page uses a meta refresh redirect', 'Meta refresh redirects are slower and less reliable than a server redirect.', 'Use a 301 redirect on the server instead.', []);
  if (p.links.some((l) => l.internal && !l.hasText)) {
    const n = p.links.filter((l) => l.internal && !l.hasText).length;
    push('link-text-missing', 'low', `${n} internal link${n === 1 ? '' : 's'} with no readable text`, 'Links with no text give neither visitors nor search engines a hint of the destination.', 'Give each link descriptive text or an aria-label.', p.links.filter((l) => l.internal && !l.hasText).slice(0, 3).map((l) => l.href));
  }
  return out;
}

/**
 * Checks that need several pages: duplicate titles and descriptions, the internal link graph, robots and sitemap.
 * @param {object[]} pages extracted pages (each with .url)
 * @param {{robots?:object, sitemap?:object, startUrl:string}} site
 */
export function auditSiteSeo(pages, site = {}) {
  const out = [];
  const dupes = (key, id, label) => {
    const groups = new Map();
    pages.forEach((p) => { const v = String(p[key] || '').trim().toLowerCase(); if (v) groups.set(v, [...(groups.get(v) || []), p.url]); });
    for (const [value, urls] of groups) if (urls.length > 1) out.push(issue(id, 'seo', 'medium', `${urls.length} pages share the same ${label}`, `Identical ${label}s make pages compete with each other and hide which one is relevant.`, `Write a unique ${label} for each page.`, urls[0], [`"${value.slice(0, 100)}"`, ...urls.slice(0, 4)]));
  };
  dupes('title', 'duplicate-title', 'title');
  dupes('description', 'duplicate-description', 'meta description');

  // Internal link graph over the crawled pages.
  const inbound = new Map(pages.map((p) => [p.url, new Set()]));
  const norm = (u) => u.replace(/\/$/, '');
  const byNorm = new Map(pages.map((p) => [norm(p.url), p.url]));
  pages.forEach((p) => p.internalLinks.forEach((l) => { const t = byNorm.get(norm(l)); if (t && t !== p.url) inbound.get(t).add(p.url); }));
  const home = pages[0];
  if (pages.length > 2) pages.slice(1).forEach((p) => { if (inbound.get(p.url).size === 0) out.push(issue('orphan-page', 'seo', 'medium', 'Page is not linked from any other crawled page', 'Pages with no internal links pointing to them are hard for visitors and search engines to reach.', 'Link to it from the home page, the menu, or a related page.', p.url, [p.url])); });
  if (home && home.internalLinks.length < 3 && pages.length > 0) out.push(issue('few-internal-links', 'medium', 'Home page links to very few pages', 'A home page that links to few other pages gives visitors and search engines little to follow.', 'Link to each main service, the contact page and the about page from the home page.', home.url, [`${home.internalLinks.length} internal link(s)`]));

  const robots = site.robots || {};
  if (robots.status === 'disallow-all') out.push(issue('robots-disallow-all', 'seo', 'high', 'robots.txt blocks all crawling', 'A "Disallow: /" rule asks every crawler, including search engines, to stay away.', 'Remove the blanket disallow if the site should appear in search.', site.startUrl, ['Disallow: /']));
  else if (robots.status === 'not-found') out.push(issue('robots-missing', 'seo', 'low', 'No robots.txt found', 'robots.txt is optional, but it is the usual place to point crawlers at the sitemap.', 'Add a robots.txt that lists the sitemap address.', site.startUrl, []));
  if (site.sitemap && !site.sitemap.found) out.push(issue('sitemap-missing', 'seo', 'medium', 'No XML sitemap found', 'A sitemap lists the pages you want search engines to find.', 'Publish /sitemap.xml and reference it in robots.txt.', site.startUrl, [`looked at: ${(site.sitemap.tried || []).join(', ')}`]));
  else if (site.sitemap?.found && robots.status !== 'not-found' && !(robots.sitemaps || []).length) out.push(issue('sitemap-not-in-robots', 'seo', 'low', 'Sitemap is not listed in robots.txt', 'Listing the sitemap makes it easy for crawlers to find.', 'Add a "Sitemap: https://\u2026/sitemap.xml" line to robots.txt.', site.startUrl, []));
  if (site.startUrl && /^http:/i.test(site.startUrl)) out.push(issue('not-https', 'seo', 'high', 'Site is served over http, not https', 'Browsers warn visitors about insecure pages, and search engines prefer https.', 'Install a certificate and redirect http to https.', site.startUrl, [site.startUrl]));
  return out;
}

export const hostOf = (u) => { try { return bareHost(new URL(u).hostname); } catch { return ''; } };
