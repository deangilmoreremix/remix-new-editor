import { abs, baseOf, finding as f, result } from '../util.mjs';

const HEX = /#([0-9a-f]{6}|[0-9a-f]{3})\b/gi;
const RGB = /rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/gi;
const hex2 = (n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');

function normalise(m) {
  const h = m.replace('#', '').toLowerCase();
  return h.length === 3 ? `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}` : `#${h}`;
}
const isNeutral = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return Math.max(r, g, b) - Math.min(r, g, b) < 24; };

/** Brand look: logo, icons and the colours and fonts the site's own CSS uses most. */
export async function brand(ctx) {
  const { home, pages } = ctx;
  const $ = home.$;
  const out = [];

  let css = home.$('style').toArray().map((e) => home.$(e).text()).join('\n') + home.$('[style]').toArray().map((e) => home.$(e).attr('style')).join('\n');
  const sheets = $('link[rel="stylesheet"][href]').toArray().map((e) => abs($(e).attr('href'), baseOf(home))).filter(Boolean).slice(0, 3);
  for (const s of sheets) {
    try { const r = await ctx.fetch(s, { maxBytes: 400_000, timeoutMs: 8000 }); if (r.status === 200) css += `\n${r.text}`; } catch { /* skip this sheet */ }
  }
  css += `\n${$('meta[name="theme-color"]').attr('content') || ''}`;

  const counts = new Map();
  for (const m of css.matchAll(HEX)) counts.set(normalise(m[0]), (counts.get(normalise(m[0])) || 0) + 1);
  for (const m of css.matchAll(RGB)) { const k = `#${hex2(m[1])}${hex2(m[2])}${hex2(m[3])}`; counts.set(k, (counts.get(k) || 0) + 1); }
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  const palette = ranked.filter(([c]) => !isNeutral(c)).slice(0, 6).map(([hex, count]) => ({ hex, count }));
  const neutrals = ranked.filter(([c]) => isNeutral(c)).slice(0, 3).map(([hex, count]) => ({ hex, count }));
  const distinct = ranked.filter(([c]) => !isNeutral(c) && counts.get(c) >= 2).length;

  const fonts = [...css.matchAll(/font-family\s*:\s*([^;}{]+)/gi)].map((m) => m[1].split(',')[0].replace(/["']/g, '').trim()).filter((x) => x && !/^(inherit|initial|unset|-apple-system|system-ui|sans-serif|serif|monospace)$/i.test(x));
  const fontCount = {};
  fonts.forEach((x) => { fontCount[x] = (fontCount[x] || 0) + 1; });
  const fontList = Object.entries(fontCount).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name, count]) => ({ name, count }));

  const logo = $('img[src*="logo" i],img[alt*="logo" i],img[class*="logo" i],a[class*="logo" i] img,header img,.logo img').first();
  out.push(logo.length ? f('pass', 'A logo is on the page.', undefined, 2) : f('warn', 'No logo image was recognised on the homepage.', 'Show the logo in the header and give it alt text with the business name.', 2));
  const icon = $('link[rel~="icon"],link[rel="apple-touch-icon"]').length;
  out.push(icon ? f('pass', 'A favicon / app icon is set.') : f('warn', 'No favicon, so browser tabs and bookmarks show a blank icon.', 'Add a favicon and an apple-touch-icon.'));
  out.push(($('meta[property="og:image"]').attr('content') || '').trim() ? f('pass', 'A share image is set for social links.') : f('warn', 'No share image, so links shared on social media show no picture.', 'Add an og:image of 1200 × 630 pixels.'));
  if (palette.length) out.push(distinct <= 6 ? f('pass', `A focused colour palette (${palette.slice(0, 3).map((p) => p.hex).join(', ')}).`) : f('warn', `The CSS uses ${distinct} different brand-like colours, which can look inconsistent.`, 'Pick one primary colour, one accent and a neutral scale, and use only those.'));
  else out.push(f('info', 'No colours could be read from the site’s styles (they may be built in with JavaScript).'));
  if (fontList.length > 3) out.push(f('warn', `${fontList.length}+ different fonts are in use.`, 'Stick to two fonts: one for headings, one for text.'));
  else if (fontList.length) out.push(f('pass', `Fonts are consistent (${fontList.map((x) => x.name).join(', ')}).`));

  return result('brand', 'Brand consistency', out, { palette, neutrals, fonts: fontList, logo: logo.length ? abs(logo.attr('src') || '', baseOf(home)) : null, themeColor: $('meta[name="theme-color"]').attr('content') || null });
}
