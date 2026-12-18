/**
 * Heuristic speed plan from HTML signals. HEURISTIC, NOT MEASURED: nothing here loads the page in a browser or runs a
 * performance tool, so it cannot say how fast the page is. It lists things in the HTML that commonly slow a page down.
 */
import { issue } from './seoRules.js';

export const SPEED_LABEL = 'Heuristic, not measured. Based on the page HTML only; no timing or Lighthouse-style scoring was run.';

export function buildSpeedPlan(pages) {
  const items = [];
  const home = pages[0];
  for (const p of pages.slice(0, 5)) {
    const add = (id, severity, title, detail, fix, evidence) => items.push(issue(id, 'speed', severity, title, detail, fix, p.url, evidence));
    const blocking = p.scripts.filter((s) => s.blocking);
    if (blocking.length) add('render-blocking-scripts', blocking.length > 2 ? 'medium' : 'low', `${blocking.length} script${blocking.length === 1 ? '' : 's'} in <head> without async or defer`, 'Scripts loaded this way pause page rendering until they download and run.', 'Add defer (or async) to scripts that do not need to run first, or move them to the end of <body>.', blocking.slice(0, 3).map((s) => s.src));
    if (p.scripts.length > 15) add('many-scripts', 'medium', `${p.scripts.length} external scripts`, 'Many script files mean many requests and more work for the phone before the page responds.', 'Remove scripts you do not use and combine or defer the rest.', [`${p.scripts.length} <script src> tags`]);
    const cssBlock = p.stylesheets.filter((s) => s.blocking);
    if (cssBlock.length > 4) add('many-stylesheets', 'low', `${cssBlock.length} render-blocking stylesheets`, 'Each stylesheet must download before the page can paint.', 'Combine stylesheets and inline the small critical part.', cssBlock.slice(0, 3).map((s) => s.href));
    if (p.thirdPartyHosts.length > 5) add('third-party', 'low', `Scripts or styles from ${p.thirdPartyHosts.length} other domains`, 'Each extra domain needs its own connection and is outside your control.', 'Keep only the third-party tools you rely on.', p.thirdPartyHosts.slice(0, 5));
    const noDims = p.images.filter((i) => i.src && (!i.width || !i.height));
    if (noDims.length >= 3) add('image-dimensions', 'medium', `${noDims.length} images without width and height`, 'Without dimensions the layout jumps as pictures load, which feels slow and can annoy visitors.', 'Add width and height attributes (or CSS aspect-ratio) to images.', noDims.slice(0, 2).map((i) => i.html));
    const eager = p.images.filter((i) => i.src && !i.lazy);
    if (p.images.length > 6 && eager.length > 4) add('lazy-loading', 'medium', `${eager.length} of ${p.images.length} images are not lazy-loaded`, 'Loading every picture up front delays the part of the page visitors see first.', 'Add loading="lazy" to images below the first screen.', eager.slice(3, 5).map((i) => i.html));
    if (p.images.length > 20) add('many-images', 'low', `${p.images.length} images on one page`, 'Many images add up, particularly on mobile data.', 'Reduce the number, or use modern formats (WebP/AVIF) and srcset.', []);
    const legacy = p.images.filter((i) => /\.(png|bmp|tiff?)(\?|$)/i.test(i.src));
    if (legacy.length >= 3) add('image-format', 'low', `${legacy.length} images use PNG or BMP`, 'Photographs in PNG are often several times larger than WebP or AVIF.', 'Convert photographs to WebP or AVIF.', legacy.slice(0, 2).map((i) => i.src));
    if (p.bytes > 400_000) add('large-html', 'medium', `HTML alone is ${Math.round(p.bytes / 1024)} KB`, 'A very large HTML document slows the first paint.', 'Move inline data and styles into cacheable files.', []);
    if (p.inlineStyleBytes > 100_000) add('inline-style', 'low', 'Very large inline <style> blocks', 'Large inline styles are re-downloaded with every page view.', 'Move shared CSS to a cacheable file.', []);
    if (!p.hasViewport) add('speed-no-viewport', 'medium', 'No viewport tag, so phones render a desktop-width page', 'Phones scale the whole desktop page down, loading desktop-sized layout and images.', 'Add the viewport meta tag and a responsive layout.', []);
  }
  return { label: SPEED_LABEL, measured: false, items, pagesLooked: Math.min(5, pages.length), homeBytes: home?.bytes ?? 0 };
}
