/**
 * Audit report assembly and export (Markdown, CSV). Pure and client-safe: no cheerio, jsdom or Node APIs.
 */
import { auditPageSeo, auditSiteSeo, SEVERITY_ORDER } from './seoRules.js';
import { buildSpeedPlan } from './speedPlan.js';
import { buildConversionRecommendations, CONVERSION_DISCLAIMER } from './conversion.js';
import { analyzeKeywords, suggestInternalLinks } from './keywords.js';
import { buildA11yPlan } from './a11yPlan.js';

export const REPORT_VERSION = 1;
export const AUDIT_DISCLAIMER = 'This audit reads the public HTML of up to a handful of pages. It does not measure real page speed, search rankings, search volumes or visitor behaviour, and it cannot see anything behind a login. Treat every item as a suggestion to check, not a verdict.';

const byPriority = (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.area.localeCompare(b.area);

/**
 * @param {object} crawl result of crawlSite (ok:true)
 * @param {{a11y?:object, shots?:object, now?:()=>Date}} [extra]
 */
export function buildAuditReport(crawl, extra = {}) {
  const pages = crawl.pages;
  const seo = [];
  pages.forEach((p, i) => seo.push(...auditPageSeo(p, { isHome: i === 0 })));
  seo.push(...auditSiteSeo(pages, { robots: crawl.robots, sitemap: crawl.sitemap, startUrl: crawl.startUrl }));
  const broken = crawl.linkCheck.broken.map((l) => ({ id: 'broken-link', area: 'seo', severity: l.status >= 500 || !l.status ? 'medium' : 'high', title: `Broken link (${l.status || l.reason || 'no response'})`, detail: `${l.url} did not load.`, fix: 'Fix the address, or remove the link.', url: l.parents[0] || crawl.startUrl, evidence: [l.url, ...l.parents.map((p) => `linked from ${p}`)].slice(0, 3) }));
  const speed = buildSpeedPlan(pages);
  const a11y = buildA11yPlan({ ...(extra.a11y || {}), url: pages[0]?.url });
  const tiny = extra.shots?.mobile?.tapTargets?.length || 0;
  const conversion = buildConversionRecommendations(pages, { tinyTapTargets: tiny });
  const keywords = analyzeKeywords(pages);
  const internalLinking = suggestInternalLinks(pages);

  const checklist = [...seo, ...broken, ...speed.items, ...a11y.items, ...conversion.items].sort(byPriority);
  const count = (sev) => checklist.filter((i) => i.severity === sev).length;
  return {
    version: REPORT_VERSION, generatedAt: (extra.now?.() || new Date()).toISOString(),
    site: { startUrl: crawl.startUrl, origin: crawl.origin, pagesCrawled: pages.length, pages: pages.map((p) => ({ url: p.url, title: p.title, status: p.status, words: p.wordCount, h1: p.h1[0] || '' })) },
    truncated: Boolean(crawl.truncated), truncatedReason: crawl.truncatedReason || '', elapsedMs: crawl.elapsedMs,
    crawlability: { robots: crawl.robots, sitemap: crawl.sitemap, skippedByRobots: crawl.skippedByRobots, failedPages: crawl.failed },
    summary: { high: count('high'), medium: count('medium'), low: count('low'), total: checklist.length },
    checklist,
    linkReport: crawl.linkCheck,
    speedPlan: { label: speed.label, measured: false, items: speed.items },
    accessibility: a11y,
    keywords, internalLinking,
    conversion: { disclaimer: CONVERSION_DISCLAIMER, items: conversion.items },
    screenshots: extra.shots ? { available: true, note: extra.shots.note || '' } : { available: false },
    disclaimers: [AUDIT_DISCLAIMER, CONVERSION_DISCLAIMER, keywords.limitation, speed.label],
  };
}

export { reportToCsv, reportToMarkdown } from './reportExport.js';
