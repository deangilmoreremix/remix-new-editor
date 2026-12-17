import { clip, finding as f, pageText, result, wordsOf } from '../util.mjs';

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
  out.push($('meta[name="viewport"]').length ? f('pass', 'The page declares a mobile viewport.', undefined, 2) : f('fail', 'The page has no mobile viewport tag, so phones show a shrunken desktop page.', 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.', 2));
  if (/noindex/i.test($('meta[name="robots"]').attr('content') || '') || /noindex/i.test(String(home.headers['x-robots-tag'] || ''))) out.push(f('fail', 'The homepage tells search engines not to index it (noindex).', 'Remove noindex from the robots meta tag or X-Robots-Tag header.', 3));

  let imgs = 0;
  let withAlt = 0;
  for (const p of pages) p.$('img').each((_, el) => { imgs++; if (p.$(el).attr('alt') !== undefined || p.$(el).attr('role') === 'presentation') withAlt++; });
  if (imgs) {
    const ratio = withAlt / imgs;
    out.push(ratio >= 0.9 ? f('pass', `Nearly every image has alt text (${withAlt} of ${imgs}).`) : f(ratio >= 0.6 ? 'warn' : 'fail', `${imgs - withAlt} of ${imgs} images have no alt text.`, 'Describe each meaningful image in its alt attribute; use alt="" for decoration.'));
  }

  const ld = [];
  for (const p of pages) p.$('script[type="application/ld+json"]').each((_, el) => { try { const j = JSON.parse(p.$(el).text()); (Array.isArray(j) ? j : j['@graph'] || [j]).forEach((n) => n && n['@type'] && ld.push([].concat(n['@type']).join('/'))); } catch { /* invalid JSON-LD */ } });
  out.push(ld.length ? f('pass', `Structured data found (${[...new Set(ld)].slice(0, 5).join(', ')}).`) : f('warn', 'No structured data (JSON-LD) found, so search engines get no machine-readable facts about the business.', 'Add Organization or LocalBusiness JSON-LD with the name, address, phone and hours.'));

  const words = wordsOf(pageText($)).length;
  out.push(words >= 300 ? f('pass', `The homepage has ${words} words of text.`) : f(words >= 150 ? 'warn' : 'fail', `The homepage has only ${words} words of text, which is thin for search engines.`, 'Say more about what you do, who it is for and why to choose you (300+ words).'));
  if (words < 40 && $('script').length > 3) out.push(f('info', 'This page seems to draw its content with JavaScript, so this audit sees less than a visitor does. Results for it are limited.'));

  out.push(robots.status === 200 ? f('pass', 'robots.txt is present.') : f('warn', 'No robots.txt was found.', 'Add a robots.txt that points to your sitemap.'));
  out.push(sitemap.status === 200 ? f('pass', `A sitemap is present (${sitemap.urls.length} addresses listed).`) : f('warn', 'No XML sitemap was found.', 'Publish /sitemap.xml and list it in robots.txt.'));
  const icon = $('link[rel~="icon"],link[rel="shortcut icon"],link[rel="apple-touch-icon"]').length;
  out.push(icon ? f('pass', 'A favicon is declared.') : f('info', 'No favicon link found in the page head.'));

  return result('seo', 'Search visibility (SEO)', out, { title, description: desc, h1: h1s.first().text().trim(), words, structuredData: [...new Set(ld)] });
}
