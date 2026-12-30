import { clip, finding as f, pageText, readable, result, wordsOf } from '../util.mjs';

/** On-page search basics, read from the pages as the site serves them. */
export function seo(ctx) {
  const { home, pages, robots, sitemap } = ctx;
  const $ = home.$;
  const out = [];

  const title = $('head > title').first().text().replace(/\s+/g, ' ').trim();
  if (!title) out.push(f('fail', 'The homepage has no title tag.', 'Add a title of about 30 to 60 characters that names the business and what it does.', 2));
  else if (title.length < 25 || title.length > 65) out.push(f('warn', `The homepage title is ${title.length} characters ("${clip(title, 70)}"). Search results show about 30 to 60.`, 'Rewrite it to 30 to 60 characters with the business name and its main service.', 2));
  else out.push(f('pass', `The homepage title is a good length (${title.length} characters).`, undefined, 2));

  const desc = ($('meta[name="description"]').attr('content') || '').trim();
  if (!desc) out.push(f('fail', 'The homepage has no meta description.', 'Add a description of about 70 to 160 characters that makes someone want to click.', 2));
  else if (desc.length < 70 || desc.length > 170) out.push(f('warn', `The meta description is ${desc.length} characters. About 70 to 160 fits in search results.`, 'Edit it to fit 70 to 160 characters.'));
  else out.push(f('pass', `The meta description is a good length (${desc.length} characters).`));

  const h1s = $('h1');
  if (!h1s.length) out.push(f('fail', 'The homepage has no main heading (h1).', 'Add one h1 that says what the business does and where.', 2));
  else if (h1s.length > 1) out.push(f('warn', `The homepage has ${h1s.length} h1 headings.`, 'Keep one h1 and use h2 for the sections under it.'));
  else out.push(f('pass', `The homepage has one clear h1 ("${clip(h1s.first().text().replace(/\s+/g, ' ').trim(), 70)}").`, undefined, 2));
  if (!$('h2').length) out.push(f('warn', 'The homepage has no sub-headings (h2), so search engines and readers get no outline.', 'Break the page into sections with h2 headings.'));

  out.push($('link[rel="canonical"]').attr('href') ? f('pass', 'A canonical address is declared.') : f('warn', 'No canonical address is declared, so duplicate versions of the page can compete with each other.', 'Add <link rel="canonical"> pointing at the preferred address.'));
  out.push($('html').attr('lang') ? f('pass', `The page language is declared (${$('html').attr('lang')}).`) : f('warn', 'The page does not declare its language.', 'Add lang="en" (or the right code) to the <html> tag.'));
  // Alternate-language versions (hreflang): only checked when the site declares any. Codes must be valid, and the set should name the page itself and an x-default.
  const alts = $('link[rel="alternate"][hreflang]').toArray().map((e) => ({ lang: ($(e).attr('hreflang') || '').trim(), href: ($(e).attr('href') || '').trim() }));
  if (alts.length) {
    const badCodes = alts.filter((x) => !/^(x-default|[a-z]{2,3}(-[A-Za-z]{4})?(-([A-Za-z]{2}|\d{3}))?)$/.test(x.lang)).map((x) => clip(x.lang, 16));
    const own = new URL(home.url);
    const selfRef = alts.some((x) => { try { const u = new URL(x.href, home.url); return u.host === own.host && u.pathname.replace(/\/$/, '') === own.pathname.replace(/\/$/, ''); } catch { return false; } });
    if (badCodes.length) out.push(f('warn', `${badCodes.length} hreflang code${badCodes.length > 1 ? 's are' : ' is'} not valid (${badCodes.slice(0, 3).join(', ')}), so search engines ignore ${badCodes.length > 1 ? 'them' : 'it'}.`, 'Use language codes such as en, en-GB or fr-CA, or x-default.'));
    else if (!selfRef) out.push(f('warn', 'The hreflang set does not include the page itself. Each language version must list every version, itself included.', 'Add a hreflang link for this page’s own address as well.'));
    else if (!alts.some((x) => x.lang === 'x-default')) out.push(f('info', `The page declares ${alts.length} language versions but no x-default, the fallback for visitors whose language is not listed.`, 'Add <link rel="alternate" hreflang="x-default" href="…"> pointing at the version to show everyone else.'));
    else out.push(f('pass', `Language versions are declared correctly (${alts.length} hreflang entries including x-default).`));
  }
  out.push($('meta[name="viewport"]').length ? f('pass', 'The page declares a mobile viewport.', undefined, 2) : f('fail', 'The page has no mobile viewport tag, so phones show a shrunken desktop page.', 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.', 2));
  if (/noindex/i.test($('meta[name="robots"]').attr('content') || '') || /noindex/i.test(String(home.headers['x-robots-tag'] || ''))) out.push(f('fail', 'The homepage tells search engines not to index it (noindex).', 'Remove noindex from the robots meta tag or X-Robots-Tag header.', 3));

  // A page that answered with an error or a refusal (403, 429, 503) is not the site's content, so its images and markup are not measured.
  const readablePages = pages.filter(readable);
  let imgs = 0;
  let withAlt = 0;
  let noAltPage = null; // the first page with an image that has no alt text: where the owner should start
  for (const p of readablePages) p.$('img').each((_, el) => { imgs++; if (p.$(el).attr('alt') !== undefined || p.$(el).attr('role') === 'presentation') withAlt++; else if (!noAltPage) noAltPage = p.url; });
  if (imgs) {
    const ratio = withAlt / imgs;
    out.push(ratio >= 0.9 ? f('pass', `Nearly every image has alt text (${withAlt} of ${imgs}).`) : f(ratio >= 0.6 ? 'warn' : 'fail', `${imgs - withAlt} of ${imgs} images have no alt text.`, 'Describe each meaningful image in its alt attribute; use alt="" for decoration.', 1, noAltPage));
  }

  const ld = [];
  for (const p of readablePages) p.$('script[type="application/ld+json"]').each((_, el) => { try { const j = JSON.parse(p.$(el).text()); (Array.isArray(j) ? j : j['@graph'] || [j]).forEach((n) => n && n['@type'] && ld.push([].concat(n['@type']).join('/'))); } catch { /* invalid JSON-LD */ } });
  const ldPage = (readablePages.find((p) => p.$('script[type="application/ld+json"]').length) || {}).url; // the first page that carries markup
  out.push(ld.length ? f('pass', `Structured data found (${[...new Set(ld)].slice(0, 5).join(', ')}).`, undefined, 1, ldPage) : f('warn', 'No structured data (JSON-LD) found, so search engines get no machine-readable facts about the business.', 'Add Organization or LocalBusiness JSON-LD with the name, address, phone and hours.'));

  const words = wordsOf(pageText($)).length;
  out.push(words >= 300 ? f('pass', `The homepage has ${words} words of text.`) : f(words >= 150 ? 'warn' : 'fail', `The homepage has only ${words} words of text, which is thin for search engines.`, 'Say more about what you do, who it is for and why to choose you (300+ words).'));
  if (words < 40 && $('script').length > 3) out.push(f('info', 'This page seems to draw its content with JavaScript, so this audit sees less than a visitor does. Results for it are limited.'));

  out.push(robots.status === 200 ? f('pass', 'robots.txt is present.', undefined, 1, robots.url) : f('warn', 'No robots.txt was found.', 'Add a robots.txt that points to your sitemap.', 1, robots.url));
  out.push(sitemap.status === 200 ? f('pass', `A sitemap is present (${sitemap.urls.length} addresses listed).`, undefined, 1, sitemap.url) : f('warn', 'No XML sitemap was found.', 'Publish /sitemap.xml and list it in robots.txt.', 1, `${ctx.origin}/sitemap.xml`));
  const icon = $('link[rel~="icon"],link[rel="shortcut icon"],link[rel="apple-touch-icon"]').length;
  out.push(icon ? f('pass', 'A favicon is declared.') : f('info', 'No favicon link found in the page head.'));

  return result('seo', 'Search visibility (SEO)', out, { title, description: desc, h1: h1s.first().text().trim(), words, structuredData: [...new Set(ld)] });
}
