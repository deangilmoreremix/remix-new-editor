import * as cheerio from 'cheerio';
import { abs, baseOf, finding as f, flesch, pageText, readable, result, topKeywords, wordsOf } from '../util.mjs';

const VIDEO_EMBED = /(youtube(-nocookie)?\.com\/embed|player\.vimeo\.com|fast\.wistia|wistia\.(com|net)|loom\.com\/embed|vidyard|tiktok\.com\/embed)/i;

/** Content quality, readability, blog activity, and how much video the site uses. */
export async function content(ctx) {
  const { home, pages } = ctx;
  const $ = home.$;
  const out = [];
  const text = pageText($);
  const unreadable = pages.filter((p) => p.html && !readable(p)); // answered with an error (403, 429, 404, ...): their error text is not the site's content
  const counts = pages.filter(readable).map((p) => ({ url: p.url, words: wordsOf(pageText(p.$)).length }));
  const thin = counts.filter((c) => c.words < 150).length;
  out.push(thin === 0 ? f('pass', 'Every page checked has a healthy amount of text.') : f(thin > counts.length / 2 ? 'fail' : 'warn', `${thin} of ${counts.length} pages checked have fewer than 150 words.`, 'Expand thin pages with specifics: who it is for, what is included, prices, answers to common questions.', 2));

  if (unreadable.length) out.push(f('info', `${unreadable.length} page${unreadable.length > 1 ? 's' : ''} answered with an error or a refusal, so ${unreadable.length > 1 ? 'their' : 'its'} text was left out of the content measurements.`));

  const ease = flesch(text);
  if (ease !== null) out.push(ease >= 50 ? f('pass', `The homepage reads easily (reading ease ${ease}; 60 to 70 is plain English).`) : f(ease >= 30 ? 'warn' : 'fail', `The homepage is hard to read (reading ease ${ease}; 60 to 70 is plain English).`, 'Use shorter sentences and everyday words.'));
  const keywords = topKeywords(text, 10);
  const title = ($('head > title').text() || '').toLowerCase();
  if (keywords[0]) out.push(title.includes(keywords[0].word.split(' ')[0]) ? f('pass', `The page title matches its main topic (“${keywords[0].word}”).`) : f('warn', `The page talks most about “${keywords[0].word}” but the title does not mention it.`, 'Work the main topic into the title and h1.'));

  const years = [...($('footer').text() + $('body').text().slice(-600)).matchAll(/(?:©|&copy;|copyright)\s*(?:\d{4}\s*[-–]\s*)?(\d{4})/gi)].map((m) => Number(m[1]));
  const nowYear = new Date(ctx.now()).getFullYear();
  if (years.length) { const y = Math.max(...years); out.push(y >= nowYear - 1 ? f('pass', `The footer copyright year is current (${y}).`) : f('warn', `The footer copyright year is ${y}, which makes the site look abandoned.`, 'Update the footer year (or make it automatic).')); }

  // Blog and feed
  const feedHref = $('link[rel="alternate"][type*="rss"],link[rel="alternate"][type*="atom"]').attr('href');
  const blogLink = pages.filter(readable).some((p) => p.$('a[href]').toArray().some((a) => /\/(blog|news|articles|insights|resources)(\/|$)/i.test(p.$(a).attr('href') || '')));
  let latest = null;
  let posts = 0;
  if (feedHref) {
    try {
      const r = await ctx.fetch(abs(feedHref, baseOf(home)), { maxBytes: 600_000, timeoutMs: 8000 });
      if (r.status === 200) {
        const x = cheerio.load(r.text, { xmlMode: true });
        const dates = x('item > pubDate, entry > updated, entry > published').toArray().map((e) => new Date(x(e).text().trim()).getTime()).filter(Number.isFinite);
        posts = x('item, entry').length;
        latest = dates.length ? Math.max(...dates) : null;
      }
    } catch { /* feed unreachable */ }
  }
  if (latest) {
    const months = Math.floor((ctx.now() - latest) / (30 * 86_400_000));
    out.push(months <= 6 ? f('pass', `The blog is active (latest post about ${Math.max(months, 0)} month${months === 1 ? '' : 's'} ago, ${posts} posts in the feed).`, undefined, 2) : f('warn', `The blog has not been updated for about ${months} months.`, 'Publish a short post each month; fresh content keeps search rankings up.', 2));
  } else if (blogLink || feedHref) out.push(f('info', 'There is a blog or news section, but its latest post date could not be read.'));
  else out.push(f('warn', 'No blog or news section found, so there is little for search engines to rank beyond the main pages.', 'Start a blog that answers the questions customers ask before they buy.', 2));

  // Video
  let embeds = 0;
  let files = 0;
  for (const p of pages) {
    p.$('iframe[src],iframe[data-src]').each((_, el) => { if (VIDEO_EMBED.test(p.$(el).attr('src') || p.$(el).attr('data-src') || '')) embeds++; });
    files += p.$('video').length;
  }
  const hasOgVideo = Boolean($('meta[property="og:video"]').length);
  const videos = embeds + files + (hasOgVideo ? 1 : 0);
  out.push(videos ? f('pass', `The site uses video (${embeds} embedded, ${files} hosted).`, undefined, 2) : f('warn', 'No video anywhere on the pages checked. Pages with video hold visitors longer and convert better.', 'Add a 30 to 60 second intro video to the homepage and a short explainer on each service page.', 2));

  return result('content', 'Content and video', out, { pages: counts, readingEase: ease, keywords, blog: { feed: feedHref || null, posts, latest: latest ? new Date(latest).toISOString() : null }, videos: { embeds, files }, videoOpportunity: !videos });
}
