// Images and logo, read with sharp (open source, no key): is the share picture the right size and shape for social previews, is the logo sharp
// enough, how heavy are the pictures on the homepage, and which brand colours does the logo actually use. Pictures come from the audited site, so
// they are fetched only through ctx.fetch, size-capped, and decoded with a pixel limit (a "decompression bomb" is refused, not decoded).
import sharp from 'sharp';
import { abs, baseOf, clip, finding as f, result } from '../util.mjs';

const LIMIT = { limitInputPixels: 40_000_000, failOn: 'none' };
const KB = (n) => `${Math.round(n / 1024)} KB`;
const hex = (r, g, b) => `#${[r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`;

async function load(ctx, url, maxBytes = 4_000_000) {
  try {
    const r = await ctx.fetch(url, { maxBytes, timeoutMs: 9000 });
    if (r.status !== 200) return { url, error: `answers ${r.status}` };
    if (r.truncated) return { url, error: 'is very large', bytes: r.body.length, huge: true };
    const type = String(r.headers['content-type'] || '').toLowerCase();
    if (/svg/.test(type) || /^\s*<svg/i.test(r.body.subarray(0, 200).toString('utf8'))) return { url, bytes: r.body.length, format: 'svg' };
    if (!/^image\//.test(type) && !/^(\x89PNG|\xff\xd8|GIF8|RIFF)/.test(r.body.subarray(0, 4).toString('latin1'))) return { url, error: 'is not a picture' };
    const meta = await sharp(r.body, LIMIT).metadata();
    return { url, bytes: r.body.length, buf: r.body, format: meta.format, width: meta.width, height: meta.height };
  } catch (e) { return { url, error: /pixel|exceeds/i.test(String(e.message)) ? 'is too large to decode' : 'could not be read as a picture' }; }
}

/** The main non-grey colours of a picture, by share of the visible pixels. */
export async function dominantColours(buf, n = 4) {
  const { data, info } = await sharp(buf, LIMIT).resize(48, 48, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const buckets = new Map();
  let visible = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    if (a < 128) continue;
    visible++;
    if ((r > 235 && g > 235 && b > 235) || (r < 25 && g < 25 && b < 25) || Math.max(r, g, b) - Math.min(r, g, b) < 24) continue;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const e = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
    e.n++; e.r += r; e.g += g; e.b += b;
    buckets.set(key, e);
  }
  if (!visible || info.width < 1) return [];
  return [...buckets.values()].sort((a, b) => b.n - a.n).slice(0, n).map((e) => ({ hex: hex(e.r / e.n, e.g / e.n, e.b / e.n), share: Math.round((100 * e.n) / visible) })).filter((c) => c.share >= 3);
}

export async function images(ctx) {
  const { home } = ctx;
  const $ = home.$;
  const out = [];
  const data = { share: null, logo: null, sampled: 0, heavy: 0, modern: 0, colours: [] };

  // An empty or missing og:image means "no share picture": resolving '' would point at the homepage itself and score the page as a broken picture.
  const ogRaw = ($('meta[property="og:image"]').attr('content') || '').trim();
  const base = baseOf(home);
  const ogUrl = ogRaw ? abs(ogRaw, base) : null;
  const logoEl = $('img[src*="logo" i],img[alt*="logo" i],img[class*="logo" i],a[class*="logo" i] img,header img,.logo img').first();
  const logoUrl = logoEl.length ? abs(logoEl.attr('src') || '', base) : null;
  const seen = new Set([ogUrl, logoUrl]);
  const sample = [];
  $('main img[src], body img[src]').each((_, el) => { const u = abs($(el).attr('src') || '', base); if (u && !seen.has(u) && sample.length < 6 && !/^data:/.test($(el).attr('src'))) { seen.add(u); sample.push(u); } });

  const [og, logo, ...pics] = await Promise.all([ogUrl ? load(ctx, ogUrl) : null, logoUrl ? load(ctx, logoUrl) : null, ...sample.map((u) => load(ctx, u))]);

  if (og) {
    if (og.error) out.push(f('fail', `The social share picture ${og.error}, so shared links show no preview.`, 'Make sure the og:image address works and points at a JPEG or PNG at least 1200 × 630 pixels.', 2));
    else if (og.format === 'svg') out.push(f('warn', 'The share picture is an SVG, which Facebook, LinkedIn and most chat apps do not show.', 'Use a JPEG or PNG at least 1200 × 630 pixels.', 2));
    else {
      data.share = { width: og.width, height: og.height, bytes: og.bytes, format: og.format };
      const ratio = og.width / og.height;
      if (og.width >= 1200 && og.height >= 600) out.push(f('pass', `The share picture is ${og.width} × ${og.height}, big enough for sharp social previews.`, undefined, 2));
      else if (og.width >= 600) out.push(f('warn', `The share picture is only ${og.width} × ${og.height}, so it looks small or blurry in social previews.`, 'Use at least 1200 × 630 pixels.', 2));
      else out.push(f('fail', `The share picture is tiny (${og.width} × ${og.height}) and will be ignored or shown as a small thumbnail.`, 'Use at least 1200 × 630 pixels.', 2));
      if (ratio < 1.5 || ratio > 2.3) out.push(f('warn', `The share picture's shape (${ratio.toFixed(2)}:1) will be cropped by social platforms, which prefer about 1.91:1.`, 'Crop it to 1200 × 630.', 1));
      if (og.bytes > 1_000_000) out.push(f('warn', `The share picture is heavy (${KB(og.bytes)}); some platforms drop pictures over 1 MB.`, 'Compress it below 600 KB.', 1));
    }
  } else out.push(f('info', 'No share picture is set, so the image check for social previews was skipped.'));

  if (logo) {
    if (logo.error) out.push(f('warn', `The logo picture ${logo.error}.`, 'Check the logo file is published and loads.', 1));
    else if (logo.format === 'svg') { data.logo = { format: 'svg', bytes: logo.bytes }; out.push(f('pass', 'The logo is a vector (SVG), so it stays sharp at every size.', undefined, 1)); }
    else {
      data.logo = { width: logo.width, height: logo.height, bytes: logo.bytes, format: logo.format };
      out.push(logo.width >= 160 ? f('pass', `The logo is ${logo.width} × ${logo.height}, sharp enough for high-density screens.`, undefined, 1) : f('warn', `The logo is only ${logo.width} × ${logo.height} pixels, so it can look blurry on high-resolution screens.`, 'Use an SVG, or a PNG at least twice the size it is shown.', 1));
    }
  }

  const real = pics.filter((p) => !p.error && p.format !== 'svg' && p.buf);
  data.sampled = pics.filter((p) => !p.error).length;
  if (data.sampled || pics.some((p) => p.huge)) {
    const heavy = pics.filter((p) => (!p.error && p.bytes > 300_000) || p.huge);
    data.heavy = heavy.length;
    data.modern = real.filter((p) => /webp|avif|heif/.test(p.format)).length;
    out.push(heavy.length ? f(heavy.length > 1 ? 'fail' : 'warn', `${heavy.length} of ${pics.length} sampled homepage pictures are over 300 KB (largest ${KB(Math.max(...heavy.map((p) => p.bytes || 0)))}).`, 'Compress them and serve WebP or AVIF; keep each under about 200 KB.', 2)
      : f('pass', `The ${data.sampled} sampled homepage pictures are a sensible size.`, undefined, 2));
    if (real.length >= 3 && !data.modern) out.push(f('info', 'None of the sampled pictures use a modern format (WebP or AVIF), which are usually 25–50% smaller.'));
    const unsized = $('main img[src], body img[src]').toArray().filter((el) => !$(el).attr('width') && !$(el).attr('height')).length;
    if (unsized > 3) out.push(f('warn', `${unsized} images have no width and height set, which makes the page jump while it loads.`, 'Add width and height attributes to every image.', 1));
  }
  const failed = pics.filter((p) => p.error && /answers 4|answers 5/.test(p.error));
  if (failed.length) out.push(f('fail', `${failed.length} picture${failed.length > 1 ? 's' : ''} on the homepage ${failed.length > 1 ? 'fail' : 'fails'} to load (${clip(failed[0].url, 60)} ${failed[0].error}).`, 'Fix or remove the broken image references.', 2));

  for (const [label, p] of [['logo', logo], ['share picture', og]]) {
    if (p && p.buf && !data.colours.length) { try { data.colours = await dominantColours(p.buf); data.colourSource = label; } catch { /* leave empty */ } }
  }
  if (data.colours.length) out.push(f('info', `The ${data.colourSource} uses ${data.colours.map((c) => c.hex).join(', ')}. These are the colours to carry through the site and any marketing.`));

  if (!out.some((x) => x.severity !== 'info')) return out.length ? result('images', 'Images & logo', out, data) : null;
  return result('images', 'Images & logo', out, data);
}
