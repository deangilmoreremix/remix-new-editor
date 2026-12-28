/**
 * Server-side audit run: crawl (bounded), then the no-browser accessibility checks on the home page, then the report.
 * Never throws for a site problem; returns { ok:false, code } for a refused or restricted site and a (possibly
 * partial, `truncated`) report otherwise. The network is reached only through the injected `fetcher`.
 */
import { crawlSite } from './crawler.js';
import { buildAuditReport } from './report.js';
import { runAxeInJsdom, runHtmlValidate } from './a11yRun.js';

export const AUDIT_DEFAULTS = Object.freeze({ maxPages: 8, budgetMs: 20_000 });

/**
 * @param {{url:string, fetcher:Function, maxPages?:number, budgetMs?:number, a11y?:boolean, shots?:object, now?:()=>number}} o
 */
export async function runSiteAudit(o) {
  const now = o.now || Date.now; const t0 = now();
  const budgetMs = Math.max(4000, Math.min(o.budgetMs ?? AUDIT_DEFAULTS.budgetMs, 60_000));
  const maxPages = Math.max(1, Math.min(o.maxPages ?? AUDIT_DEFAULTS.maxPages, 12));
  // Keep ~25% of the budget for the accessibility step and report assembly.
  const crawl = await crawlSite({ startUrl: o.url, fetcher: o.fetcher, maxPages, budgetMs: Math.round(budgetMs * 0.75), now });
  if (!crawl.ok) return { ok: false, code: crawl.error === 'CONTENT_RESTRICTED' ? 'CONTENT_RESTRICTED' : crawl.error === 'blocked' ? 'ADDRESS_NOT_ALLOWED' : crawl.error === 'invalid_url' ? 'INVALID_URL' : 'UNREACHABLE', error: messageFor(crawl.error) };

  let a11y = null;
  if (o.a11y !== false && now() - t0 < budgetMs - 1500) {
    const [axe, htmlValidate] = await Promise.all([runAxeInJsdom(crawl.homeHtml, crawl.startUrl), runHtmlValidate(crawl.homeHtml)]);
    const d = o.shots?.desktop; const m = o.shots?.mobile;
    const useBrowserAxe = Boolean(d?.axeViolations);
    a11y = { axe: useBrowserAxe ? { ok: true, mode: 'browser', violations: d.axeViolations, passes: 0, incomplete: 0, note: 'Run in a real browser (desktop width), including colour contrast.' } : axe, htmlValidate, browser: d ? { contrast: d.contrast || [], tapTargets: m?.tapTargets || [] } : null };
  } else if (o.a11y !== false) {
    a11y = { axe: { ok: false, error: 'skipped: time budget reached', violations: [], note: '' }, htmlValidate: null };
  }
  const report = buildAuditReport(crawl, { a11y, shots: o.shots });
  report.elapsedMs = now() - t0;
  return { ok: true, report };
}

export function messageFor(code) {
  switch (code) {
    case 'CONTENT_RESTRICTED': return 'This site asks visitors to sign in (or blocks automated access), so it cannot be audited. Audit a public page instead.';
    case 'blocked': return 'That address is not allowed (private, local or internal addresses are never fetched).';
    case 'invalid_url': return 'Enter a website address such as https://example.com.';
    default: return 'The site could not be reached.';
  }
}
