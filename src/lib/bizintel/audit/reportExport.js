/** Markdown and CSV exports of a report. Pure, no dependencies, so the browser bundle stays small. */
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const csvCell = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s; };

export function reportToCsv(report) {
  const head = ['priority', 'area', 'issue', 'detail', 'recommendation', 'page', 'evidence'];
  const rows = report.checklist.map((i) => [i.severity, i.area, i.title, i.detail, i.fix, i.url, (i.evidence || []).join(' | ')]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export function reportToMarkdown(report) {
  const L = [];
  L.push(`# Website audit: ${report.site.origin}`, '', `Generated ${report.generatedAt}. ${report.site.pagesCrawled} page(s) read${report.truncated ? ` (partial: ${report.truncatedReason})` : ''}.`, '');
  L.push(`> ${report.disclaimers[0]}`, '');
  L.push('## Summary', '', `- High priority: ${report.summary.high}`, `- Medium priority: ${report.summary.medium}`, `- Low priority: ${report.summary.low}`, '');
  for (const sev of ['high', 'medium', 'low']) {
    const items = report.checklist.filter((i) => i.severity === sev);
    if (!items.length) continue;
    L.push(`## ${sev[0].toUpperCase()}${sev.slice(1)} priority`, '');
    items.forEach((i) => { L.push(`- [ ] **${esc(i.title)}** (${i.area})`, `  - ${esc(i.detail)}`, `  - Suggested fix: ${esc(i.fix)}`); if (i.url) L.push(`  - Page: ${i.url}`); (i.evidence || []).slice(0, 3).forEach((e) => L.push(`  - Evidence: \`${String(e).replace(/`/g, "'")}\``)); });
    L.push('');
  }
  L.push('## Speed plan', '', `_${report.speedPlan.label}_`, '');
  report.speedPlan.items.length ? report.speedPlan.items.forEach((i) => L.push(`- ${esc(i.title)}: ${esc(i.fix)}`)) : L.push('- Nothing notable in the HTML signals.');
  L.push('', '## Crawlability', '', `- robots.txt: ${report.crawlability.robots.status}`, `- Sitemap: ${report.crawlability.sitemap.found ? `found (${report.crawlability.sitemap.urls} URLs)` : 'not found'}`, '');
  L.push('## Link check', '', `Checked ${report.linkReport.checked} link(s); ${report.linkReport.broken.length} broken, ${report.linkReport.skipped.length} not checked.`, '');
  report.linkReport.broken.forEach((l) => L.push(`- [${l.status || 'ERR'}] ${l.url} (from ${l.parents[0] || ''})`));
  L.push('', `## ${report.keywords.label}`, '', `_${report.keywords.limitation}_`, '');
  L.push('Top terms: ' + (report.keywords.topTerms.slice(0, 12).map((t) => `${t.term} (${t.count})`).join(', ') || 'none'), '');
  report.keywords.topicSuggestions.slice(0, 10).forEach((t) => L.push(`- ${esc(t)}`));
  if (report.internalLinking.length) { L.push('', '## Internal linking suggestions', ''); report.internalLinking.forEach((s) => L.push(`- ${esc(s.reason)} Suggested anchor: "${esc(s.anchor)}"`)); }
  L.push('', '## Accessibility plan', '');
  report.accessibility.items.length ? report.accessibility.items.forEach((i) => L.push(`- (${i.severity}) ${esc(i.title)}`)) : L.push('- No automated findings.');
  report.accessibility.notes.forEach((n) => L.push(`- Note: ${esc(n)}`));
  L.push('', '## Conversion recommendations', '', `> ${report.conversion.disclaimer}`, '');
  report.conversion.items.forEach((i) => L.push(`- (${i.severity}) ${esc(i.title)}. ${esc(i.fix)}`));
  L.push('', '---', 'Automated audit. Live-site timing, rankings and search volumes are not measured.');
  return L.join('\n');
}
