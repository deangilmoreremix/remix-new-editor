import { abs, baseOf, finding as f, hostOf, readable, result } from '../util.mjs';

const PLATFORMS = [
  ['Facebook', /(^|\.)facebook\.com$|(^|\.)fb\.com$/], ['Instagram', /(^|\.)instagram\.com$/], ['LinkedIn', /(^|\.)linkedin\.com$/],
  ['YouTube', /(^|\.)youtube\.com$|^youtu\.be$/], ['X (Twitter)', /(^|\.)(x|twitter)\.com$/], ['TikTok', /(^|\.)tiktok\.com$/],
  ['Pinterest', /(^|\.)pinterest\.[a-z.]+$/], ['Threads', /(^|\.)threads\.net$/], ['Bluesky', /(^|\.)bsky\.app$/],
];
const SHARE = /(sharer|share|intent\/tweet|dialog\/feed|\/shareArticle|\/pin\/create)/i;

/** Social sharing tags and the public social profiles the site links to. */
export function social(ctx) {
  const { home } = ctx;
  const pages = ctx.pages.filter(readable); // links on an error or refusal page are not the site's own
  const $ = home.$;
  const out = [];

  const og = ['og:title', 'og:description', 'og:image', 'og:url'];
  const have = og.filter((p) => ($(`meta[property="${p}"]`).attr('content') || '').trim());
  if (have.length === og.length) out.push(f('pass', 'Open Graph tags are complete, so links to this site share with a title, description and picture.', undefined, 2));
  else if (have.length) out.push(f('warn', `Open Graph tags are incomplete (missing ${og.filter((p) => !have.includes(p)).join(', ')}).`, 'Add the missing tags so shared links look right on Facebook, LinkedIn and chat apps.', 2));
  else out.push(f('fail', 'No Open Graph tags, so shared links show a bare address.', 'Add og:title, og:description, og:image and og:url to the page head.', 2));
  out.push($('meta[name="twitter:card"]').length ? f('pass', 'A Twitter/X card is declared.') : f('warn', 'No Twitter/X card tag.', 'Add <meta name="twitter:card" content="summary_large_image">.'));

  const profiles = new Map();
  let shareLinks = 0;
  for (const p of pages) {
    const base = baseOf(p);
    p.$('a[href]').each((_, el) => {
      const u = abs(p.$(el).attr('href'), base);
      if (!u) return;
      if (SHARE.test(u)) { shareLinks++; return; }
      const h = hostOf(u);
      const hit = PLATFORMS.find(([, re]) => re.test(h));
      if (hit && new URL(u).pathname.length > 1 && !profiles.has(hit[0])) profiles.set(hit[0], u);
    });
  }
  const list = [...profiles].map(([platform, url]) => ({ platform, url }));
  if (list.length >= 3) out.push(f('pass', `The site links to ${list.length} social profiles (${list.map((p) => p.platform).join(', ')}).`));
  else if (list.length) out.push(f('warn', `The site links to only ${list.length} social profile${list.length > 1 ? 's' : ''} (${list.map((p) => p.platform).join(', ')}).`, 'Link the profiles customers actually use from the header or footer.'));
  else out.push(f('fail', 'The site links to no social profiles, so visitors cannot find or follow the business.', 'Add links to the business’s Facebook, Instagram, LinkedIn or YouTube pages in the footer.'));
  if (!list.some((p) => p.platform === 'YouTube')) out.push(f('info', 'No YouTube channel is linked. Video is the strongest format for showing a business off.'));
  if (shareLinks) out.push(f('info', `${shareLinks} share buttons found.`));
  return result('social', 'Social presence', out, { profiles: list, og: Object.fromEntries(og.map((p) => [p, ($(`meta[property="${p}"]`).attr('content') || '').trim() || null])) });
}
