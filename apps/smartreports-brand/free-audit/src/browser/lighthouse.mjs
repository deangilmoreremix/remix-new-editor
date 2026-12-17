// Runs Google's Lighthouse (open source, no key) against a page in the worker's Chromium, over its debugging port, and boils the result down to
// what the report shows: category scores, the Core Web Vitals lab numbers, the biggest savings, and what failed in each category.
const METRICS = [
  ['first-contentful-paint', 'First Contentful Paint'], ['largest-contentful-paint', 'Largest Contentful Paint'], ['total-blocking-time', 'Total Blocking Time'],
  ['cumulative-layout-shift', 'Cumulative Layout Shift'], ['speed-index', 'Speed Index'],
];

export function summarize(lhr) {
  const cat = (id) => (lhr.categories[id] && lhr.categories[id].score !== null ? Math.round(lhr.categories[id].score * 100) : null);
  const a = lhr.audits;
  const failed = (id) => (lhr.categories[id] ? lhr.categories[id].auditRefs : [])
    .filter((r) => a[r.id] && a[r.id].score === 0 && ['binary', 'numeric'].includes(a[r.id].scoreDisplayMode)).map((r) => a[r.id].title).slice(0, 6);
  const diagnostics = (lhr.categories.performance ? lhr.categories.performance.auditRefs : [])
    .filter((r) => r.group === 'diagnostics' && a[r.id] && a[r.id].score !== null && a[r.id].score < 0.9 && !(a[r.id].details && a[r.id].details.type === 'opportunity'))
    .map((r) => ({ title: a[r.id].title, display: a[r.id].displayValue || null })).slice(0, 6);
  return {
    url: lhr.finalDisplayedUrl || lhr.finalUrl,
    scores: { performance: cat('performance'), accessibility: cat('accessibility'), bestPractices: cat('best-practices'), seo: cat('seo') },
    metrics: METRICS.filter(([id]) => a[id] && a[id].numericValue !== undefined).map(([id, label]) => ({ id, label, value: a[id].numericValue, display: a[id].displayValue || null, score: a[id].score })),
    opportunities: Object.values(a).filter((x) => x.details && x.details.type === 'opportunity' && x.details.overallSavingsMs >= 100)
      .sort((x, y) => y.details.overallSavingsMs - x.details.overallSavingsMs).slice(0, 6).map((x) => ({ title: x.title, display: x.displayValue || null, savingsMs: Math.round(x.details.overallSavingsMs) })),
    diagnostics,
    failed: { accessibility: failed('accessibility'), bestPractices: failed('best-practices'), seo: failed('seo') },
    totalBytes: a['total-byte-weight'] ? Math.round(a['total-byte-weight'].numericValue) : null,
  };
}

/** Lighthouse on one address, phone profile (the one search engines judge). Throws when Lighthouse cannot load the page. */
export async function runLighthouse(url, { port, maxWaitMs = 45_000 }) {
  const { default: lighthouse } = await import('lighthouse');
  const run = await lighthouse(url, {
    port, output: 'json', logLevel: 'error', formFactor: 'mobile', throttlingMethod: 'simulate', maxWaitForLoad: maxWaitMs,
    onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
  });
  if (!run || !run.lhr) throw new Error('Lighthouse returned nothing');
  if (run.lhr.runtimeError) throw new Error(run.lhr.runtimeError.message || run.lhr.runtimeError.code);
  return summarize(run.lhr);
}
