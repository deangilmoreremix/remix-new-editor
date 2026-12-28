// The checks that need a real browser: speed (Lighthouse, page weight, requests), how the page looks and behaves for a visitor (desktop and phone),
// and colour contrast, which jsdom cannot measure. All of them read what the browser worker measured; none of them touches the network.
import { clip, finding as f, result, renderedTokenCount } from '../util.mjs';

const pass = (ok, warnOk) => (ok ? 'pass' : warnOk ? 'warn' : 'fail');
const sec = (ms) => `${(ms / 1000).toFixed(1)} s`;
const mb = (b) => `${(b / 1_048_576).toFixed(1)} MB`;

/** The Lighthouse run for the homepage, found by the address that was asked for (a failed homepage run must not hand its place to another page's). */
const sameAddress = (a, b) => {
  const key = (u) => { try { return new URL(u).href; } catch { return String(u); } }; // https://x.test and https://x.test/ are the same address
  return a != null && b != null && key(a) === key(b);
};
export const homeRunIndex = (runs, homeUrl) => (runs || []).findIndex((x) => x && sameAddress(x.requestedUrl, homeUrl));

export function performance(ctx) {
  const b = ctx.browser;
  if (!b) return null;
  const homeIndex = homeRunIndex(b.lighthouse, ctx.home.url);
  const lh = homeIndex >= 0 ? b.lighthouse[homeIndex] : null;
  const out = [];
  const data = { lighthouse: b.lighthouse || [], lighthouseErrors: b.lighthouseErrors || [], homeIndex };
  if (lh) {
    const p = lh.scores.performance;
    if (p !== null) out.push(f(pass(p >= 90, p >= 50), `Lighthouse gives the homepage ${p}/100 for speed on a phone.`, p < 90 ? 'Work through the biggest savings listed below, usually images, unused code and render-blocking files.' : undefined, 4));
    const m = Object.fromEntries(lh.metrics.map((x) => [x.id, x]));
    if (m['largest-contentful-paint']) { const v = m['largest-contentful-paint'].value; out.push(f(pass(v <= 2500, v <= 4000), `The main content appears after ${sec(v)} (Largest Contentful Paint; under 2.5 s is good).`, v > 2500 ? 'Make the biggest image or heading on the first screen load sooner: compress it, size it correctly and do not lazy-load it.' : undefined, 3)); }
    if (m['cumulative-layout-shift']) { const v = m['cumulative-layout-shift'].value; out.push(f(pass(v <= 0.1, v <= 0.25), `The page shifts around while loading (Cumulative Layout Shift ${v.toFixed(2)}; under 0.1 is good).`, v > 0.1 ? 'Give images, videos and ads fixed width and height so nothing jumps as they load.' : undefined, 2)); }
    if (m['total-blocking-time']) { const v = m['total-blocking-time'].value; out.push(f(pass(v <= 200, v <= 600), `The page is unresponsive for ${Math.round(v)} ms while loading (Total Blocking Time; under 200 ms is good).`, v > 200 ? 'Remove or delay heavy scripts such as chat widgets, trackers and unused libraries.' : undefined, 2)); }
    for (const o of lh.opportunities.slice(0, 3)) out.push(f('info', `Biggest saving: ${clip(o.title, 90)}${o.display ? ` (${o.display})` : ''}.`));
    const { accessibility, bestPractices, seo } = lh.scores;
    out.push(f('info', `Lighthouse also scores the homepage: accessibility ${accessibility ?? '–'}, best practices ${bestPractices ?? '–'}, SEO ${seo ?? '–'}.`));
    if (lh.failed.bestPractices.length) out.push(f('warn', `Lighthouse best-practice failures: ${lh.failed.bestPractices.slice(0, 3).map((x) => clip(x, 60)).join('; ')}.`, 'Fix these in your site template; most are one-line changes.'));
  } else {
    const why = (b.lighthouseErrors || []).find((x) => x && sameAddress(x.url, ctx.home.url));
    if (why) out.push(f('info', `Lighthouse could not score the homepage (${clip(why.message, 100)}).`));
  }

  const d = b.desktop && b.desktop.metrics;
  if (d) {
    const bytes = lh && lh.totalBytes ? lh.totalBytes : d.bytes;
    if (bytes) out.push(f(pass(bytes < 2_000_000, bytes < 5_000_000), `The homepage transfers about ${mb(bytes)} over ${d.requests} requests.`, bytes >= 2_000_000 ? 'Compress images (WebP or AVIF) and remove files the page does not need.' : undefined, 2));
    if (d.requests > 100) out.push(f(pass(false, d.requests <= 150), `The homepage makes ${d.requests} requests, which slows it down.`, 'Combine or remove third-party scripts and unused files.', 1));
    if (d.consoleErrors && d.consoleErrors.length) out.push(f('warn', `The browser logged ${d.consoleErrors.length} error${d.consoleErrors.length > 1 ? 's' : ''} while loading, such as “${clip(d.consoleErrors[0], 90)}”.`, 'Open the page with the browser developer tools and fix the errors listed in the console.', 1));
    if (d.failed > 0) out.push(f('warn', `${d.failed} file${d.failed > 1 ? 's' : ''} on the homepage failed to load.`, 'Remove or repair the broken references.', 1));
  }
  if (!out.length) return null;
  const r = result('performance', 'Speed & performance', out, data);
  return r;
}

export function visual(ctx) {
  const b = ctx.browser;
  if (!b || !(b.desktop || b.mobile)) return null;
  const out = [];
  const d = b.desktop && b.desktop.metrics;
  const m = b.mobile && b.mobile.metrics;
  // Counted the way the browser counts (whole page, same tokens), so a menu or footer is on both sides of the comparison.
  const served = renderedTokenCount(ctx.home.$);
  // A measured zero (a blank page, an app shell whose scripts failed) is a result, not a missing measurement: only skip the check when neither size reported a count.
  // Each size is judged on its own: content that shows on a desktop screen but is hidden or broken on a phone must not be covered up by the other size.
  const sizes = [['a desktop screen', d], ['a phone', m]].filter(([, x]) => x && typeof x.words === 'number').map(([label, x]) => ({ label, words: x.words }));
  const seen = sizes.length ? Math.max(...sizes.map((x) => x.words)) : null;
  const thin = sizes.filter((x) => x.words < 60);
  if (seen !== null) {
    if (thin.length === sizes.length) out.push(f('fail', seen === 0 ? 'The homepage was blank when the browser loaded it: visitors see no text at all.' : `Visitors see very little on the homepage (about ${seen} words once it has loaded).`, 'Make sure the page actually shows what the business does, and that nothing hides it behind a script that fails.', 3));
    else if (thin.length) {
      const [bad] = thin;
      const good = sizes.find((x) => x !== bad);
      out.push(f('fail', `On ${bad.label} the homepage ${bad.words === 0 ? 'was blank when the browser loaded it' : `shows very little (about ${bad.words} words once it has loaded)`}, while on ${good.label} it shows about ${good.words} words.`, 'Check the styles and scripts that run at that screen size: content hidden by responsive styles, or a script that fails there, never reaches those visitors.', 3));
    } else if (served < seen * 0.4 && seen - served > 100) out.push(f('warn', `Most of the homepage text (about ${seen - served} of ${seen} words) is added by JavaScript, so search engines and link previews may not see it.`, 'Render the main content on the server so it is in the page itself.', 2));
    else out.push(f('pass', `The homepage shows about ${seen} words to visitors, and the page itself carries the content.`, undefined, 2));
  }
  if (m) {
    out.push(f(m.overflowX ? 'fail' : 'pass', m.overflowX ? 'On a phone the page is wider than the screen, so visitors have to scroll sideways.' : 'The page fits a phone screen without sideways scrolling.', m.overflowX ? 'Find the element that is wider than the screen (often an image, table or fixed-width block) and let it shrink.' : undefined, 3));
    if (!m.hasViewportMeta) out.push(f('fail', 'The page has no viewport setting, so phones show a tiny zoomed-out desktop page.', 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> to the head.', 3));
    if (m.tapTargets) {
      const share = m.smallTapTargets / m.tapTargets;
      out.push(f(share > 0.4 ? 'fail' : share > 0.15 ? 'warn' : 'pass', share > 0.15 ? `${m.smallTapTargets} of ${m.tapTargets} buttons and links are too small to tap comfortably on a phone.` : 'Buttons and links are big enough to tap on a phone.', share > 0.15 ? 'Make tap areas at least 44 by 44 pixels, or leave space around small ones.' : undefined, 2));
    }
    if (m.tinyText > 5) out.push(f('warn', `${m.tinyText} pieces of text are smaller than 12 px on a phone.`, 'Use at least 16 px for body text.', 1));
  }
  if (d && d.ctaAboveFold !== undefined) out.push(f(d.ctaAboveFold ? 'pass' : 'warn', d.ctaAboveFold ? 'There is a call-to-action button or link on the first screen.' : 'No call-to-action is visible without scrolling on a desktop screen.', d.ctaAboveFold ? undefined : 'Put a clear button such as “Get a free quote” or “Call us” in the first screen.', 2));
  const errs = b.errors || {};
  if (errs.desktop || errs.mobile) out.push(f('info', `The page could not be opened in the browser at ${[errs.desktop && 'desktop', errs.mobile && 'phone'].filter(Boolean).join(' or ')} size (${clip(errs.desktop || errs.mobile, 90)}).`));
  const shots = [...((b.desktop && b.desktop.shots) || []), ...((b.mobile && b.mobile.shots) || [])];
  if (!out.length) return null;
  return result('visual', 'Look & mobile experience', out, { renderedWords: seen, servedWords: served, desktop: d || null, mobile: m || null, screenshots: shots.map(({ name, label, width, cut }) => ({ name, label, width, cut: Boolean(cut) })) });
}

/** Adds what a real browser can measure (colour contrast) to the accessibility result the jsdom scan produced. */
export function mergeContrast(a, axe) {
  if (!a || a.data.error || !axe) return a;
  const v = axe.violations.find((x) => x.id === 'color-contrast');
  a.findings = a.findings.filter((x) => !/^Colour contrast and keyboard/.test(x.text));
  if (v) {
    const penalty = 9 * Math.min(3, 1 + Math.log2(v.count));
    a.findings.splice(1, 0, f('fail', `Low colour contrast: ${v.count} piece${v.count > 1 ? 's' : ''} of text ${v.count > 1 ? 'are' : 'is'} hard to read against their background${v.sample && v.sample[0] && v.sample[0].ratio ? ` (for example ${Number(v.sample[0].ratio).toFixed(1)}:1 where ${String(v.sample[0].needs).replace(/:1$/, '')}:1 is needed)` : ''}.`, 'Darken the text or lighten the background until the contrast ratio is at least 4.5:1.', 2));
    a.score = a.score === null ? null : Math.max(0, Math.round(a.score - penalty));
    a.data.contrast = { failing: v.count, sample: v.sample || [] };
  } else {
    a.findings.splice(1, 0, f('pass', 'Text has enough colour contrast against its background (measured in a real browser).', undefined, 2));
    a.data.contrast = { failing: 0, sample: [] };
  }
  a.findings.push(f('info', 'Keyboard behaviour is not measured by this scan.'));
  return a;
}
