import * as cheerio from 'cheerio';
import { abs, baseOf, clip, finding as f, flesch, pageText, readable, result, topKeywords, wordsOf } from '../util.mjs';

const VIDEO_EMBED = /(youtube(-nocookie)?\.com\/embed|player\.vimeo\.com|fast\.wistia|wistia\.(com|net)|loom\.com\/embed|vidyard|tiktok\.com\/embed)/i;

const VIDEO_KINDS = [[/testimonial|review|customer stor|client stor|what (our )?(customers|clients)/i, 'testimonial'], [/demo|how (it|to)|tutorial|walk-?through|tour|in action/i, 'demo'], [/explain|about us|who we are|what we do|introduc|meet |welcome|overview/i, 'explainer']];

/** Posts per period from the dates in a feed: how many in the last 90 days and the typical gap between posts. */
/** One publication time per feed item: an RSS item's pubDate, or an Atom entry's published date, falling back to its updated date. Entries with neither are left out. */
export function feedDates(x) {
  return x('item, entry').toArray().map((e) => {
    const el = x(e);
    const text = el.children('pubDate').first().text().trim() || el.children('published').first().text().trim() || el.children('updated').first().text().trim();
    return text ? new Date(text).getTime() : NaN;
  }).filter(Number.isFinite);
}

export function publishing(dates, now) {
  const d = dates.filter((t) => Number.isFinite(t) && t <= now + 86_400_000).sort((a, b) => b - a);
  if (d.length < 2) return d.length ? { total: d.length, last90: d.filter((t) => now - t <= 90 * 86_400_000).length, medianGapDays: null } : null;
  const gaps = d.slice(0, -1).map((t, i) => (t - d[i + 1]) / 86_400_000).sort((a, b) => a - b);
  return { total: d.length, last90: d.filter((t) => now - t <= 90 * 86_400_000).length, medianGapDays: Math.max(1, Math.round(gaps[Math.floor(gaps.length / 2)])) };
}

const shingles = (text) => { const w = text.toLowerCase().match(/[a-z0-9']+/g) || []; const out = new Set(); for (let i = 0; i + 5 <= w.length && out.size < 800; i++) out.add(w.slice(i, i + 5).join(' ')); return out; };

/** Pages that share a title or description, and pairs of pages whose text overlaps by 80% or more (Jaccard similarity of five-word runs). */
export function duplicates(pages) {
  const group = (get) => { const m = new Map(); for (const p of pages) { const t = String(get(p) || '').replace(/\s+/g, ' ').trim(); if (t.length > 3) { const e = m.get(t) || { count: 0, url: p.url }; e.count++; m.set(t, e); } } return [...m].filter(([, e]) => e.count > 1).map(([text, e]) => ({ text, count: e.count, url: e.url })); };
  const sets = pages.map((p) => ({ url: p.url, sh: shingles(pageText(p.$)) })).filter((x) => x.sh.size >= 40);
  const near = [];
  for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length && near.length < 10; j++) {
    let inter = 0; for (const x of sets[i].sh) if (sets[j].sh.has(x)) inter++;
    const sim = inter / (sets[i].sh.size + sets[j].sh.size - inter);
    if (sim >= 0.8) near.push({ a: sets[i].url, b: sets[j].url, similarity: Math.round(sim * 100) / 100 });
  }
  return { titles: group((p) => p.$('head > title').first().text()), descriptions: group((p) => p.$('meta[name="description"]').attr('content')), near };
}

/** Content quality, readability, blog activity, and how much video the site uses. */
export async function content(ctx) {
  const { home, pages } = ctx;
  const $ = home.$;
  const out = [];
  const text = pageText($);
  const unreadable = pages.filter((p) => p.html && !readable(p)); // answered with an error (403, 429, 404, ...): their error text is not the site's content
  const counts = pages.filter(readable).map((p) => ({ url: p.url, words: wordsOf(pageText(p.$)).length }));
  const thinPages = counts.filter((c) => c.words < 150);
  const thin = thinPages.length;
  out.push(thin === 0 ? f('pass', 'Every page checked has a healthy amount of text.') : f(thin > counts.length / 2 ? 'fail' : 'warn', `${thin} of ${counts.length} pages checked have fewer than 150 words (for example ${new URL(thinPages[0].url).pathname}, ${thinPages[0].words} words).`, 'Expand thin pages with specifics: who it is for, what is included, prices, answers to common questions.', 2, thinPages[0].url));

  if (unreadable.length) out.push(f('info', `${unreadable.length} page${unreadable.length > 1 ? 's' : ''} answered with an error or a refusal, so ${unreadable.length > 1 ? 'their' : 'its'} text was left out of the content measurements.`));

  // Duplicate content: pages that share a title or description, or whose text is almost the same, compete with each other in search.
  const readablePages = pages.filter(readable);
  const dupes = duplicates(readablePages);
  if (readablePages.length >= 2) {
    if (dupes.titles.length) out.push(f('warn', `${dupes.titles.length} page title${dupes.titles.length > 1 ? 's are' : ' is'} used on more than one page (“${clip(dupes.titles[0].text, 50)}” on ${dupes.titles[0].count} pages).`, 'Give every page its own title that says what is on that page.', 1, dupes.titles[0].url));
    if (dupes.descriptions.length) out.push(f('warn', `${dupes.descriptions.length} meta description${dupes.descriptions.length > 1 ? 's are' : ' is'} repeated across pages.`, 'Write a short unique description for each page.', 0.5, dupes.descriptions[0].url));
    if (dupes.near.length) out.push(f('warn', `${dupes.near.length} pair${dupes.near.length > 1 ? 's' : ''} of pages have almost identical text (for example ${new URL(dupes.near[0].a).pathname} and ${new URL(dupes.near[0].b).pathname}, ${Math.round(dupes.near[0].similarity * 100)}% the same).`, 'Rewrite or merge near-duplicate pages. Search engines show only one of them, and it may not be the one you want.', 1.5, dupes.near[0].a));
    if (!dupes.titles.length && !dupes.descriptions.length && !dupes.near.length) out.push(f('pass', 'Every page checked has its own title, description and text.'));
  }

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
  let cadence = null;
  let feedRead = false;
  if (feedHref) {
    try {
      const r = await ctx.fetch(abs(feedHref, baseOf(home)), { maxBytes: 600_000, timeoutMs: 8000 });
      if (r.status === 200) {
        feedRead = true;
        const x = cheerio.load(r.text, { xmlMode: true });
        const dates = feedDates(x);
        posts = x('item, entry').length;
        latest = dates.length ? Math.max(...dates) : null;
        cadence = publishing(dates, ctx.now());
      }
    } catch { /* feed unreachable */ }
  }
  if (latest) {
    const months = Math.floor((ctx.now() - latest) / (30 * 86_400_000));
    out.push(months <= 6 ? f('pass', `The blog is active (latest post about ${Math.max(months, 0)} month${months === 1 ? '' : 's'} ago, ${posts} posts in the feed).`, undefined, 2) : f('warn', `The blog has not been updated for about ${months} months.`, 'Publish a short post each month; fresh content keeps search rankings up.', 2));
    if (cadence && cadence.total >= 3) out.push(cadence.last90 === 0 ? f('warn', `Nothing was published in the last three months (${cadence.total} posts in the feed, typically one every ${cadence.medianGapDays} days when active).`, 'Set a realistic rhythm, such as one useful post a month, and stick to it.') : f('info', `${cadence.last90} post${cadence.last90 > 1 ? 's' : ''} in the last three months; the feed shows one about every ${cadence.medianGapDays} days.`));
  } else if (blogLink || feedHref) out.push(f('info', 'There is a blog or news section, but its latest post date could not be read.'));
  else out.push(f('warn', 'No blog or news section found, so there is little for search engines to rank beyond the main pages.', 'Start a blog that answers the questions customers ask before they buy.', 2));

  // Video: how much there is, whether the homepage has one, and which kinds are missing.
  let embeds = 0;
  let files = 0;
  const kinds = new Set();
  let homeVideos = 0;
  let videoPage = null; // the first page that has a video
  for (const p of readablePages) {
    p.$('iframe[src],iframe[data-src]').each((_, el) => {
      const src = p.$(el).attr('src') || p.$(el).attr('data-src') || '';
      if (!VIDEO_EMBED.test(src)) return;
      embeds++;
      if (!videoPage) videoPage = p.url;
      if (p === home) homeVideos++;
      const hint = `${p.$(el).attr('title') || ''} ${src} ${p.$(el).parent().text().slice(0, 160)}`;
      for (const [re, kind] of VIDEO_KINDS) if (re.test(hint)) kinds.add(kind);
    });
    const here = p.$('video').length; files += here; if (here && !videoPage) videoPage = p.url; if (p === home) homeVideos += here;
  }
  const hasOgVideo = Boolean($('meta[property="og:video"]').length);
  const videos = embeds + files + (hasOgVideo ? 1 : 0);
  const videoCta = readablePages.some((p) => p.$('a[href],button').toArray().some((e) => /\b(watch|see (it|how)|video|demo|tour|play)\b/i.test(p.$(e).text().trim()) && p.$(e).text().trim().length < 40));
  const missingKinds = ['explainer', 'demo', 'testimonial'].filter((k) => !kinds.has(k));
  out.push(videos ? f('pass', `The site uses video (${embeds} embedded, ${files} hosted).`, undefined, 2, videoPage) : f('warn', 'No video anywhere on the pages checked. Pages with video hold visitors longer and convert better.', 'Add a 30 to 60 second intro video to the homepage: who you are, what you do and how to get in touch.', 2));
  if (videos && !homeVideos) out.push(f('warn', 'Video exists on other pages but the homepage, where most visitors start, has none.', 'Put the best video near the top of the homepage.', 1, videoPage));
  if (videos && missingKinds.length) out.push(f('info', `Video opportunities: no ${missingKinds.map((k) => ({ explainer: 'explainer (what the business does)', demo: 'product or service demonstration', testimonial: 'customer testimonial' })[k]).join(', no ')} was recognised.`));
  if (!videos) out.push(f('info', 'Video opportunities: an explainer, a demonstration of the main service and short customer testimonials are the three that convert best for local businesses.'));
  if (videos && !videoCta) out.push(f('info', 'No button or link invites visitors to watch a video (for example “Watch how it works”).'));

  return result('content', 'Content and video', out, { pages: counts, readingEase: ease, keywords, blog: { feed: feedHref || null, feedRead, posts, latest: latest ? new Date(latest).toISOString() : null, cadence }, videos: { embeds, files, home: homeVideos, kinds: [...kinds], cta: videoCta }, videoOpportunity: !videos, duplicates: { titles: dupes.titles.length, descriptions: dupes.descriptions.length, near: dupes.near.slice(0, 5) } });
}
