/** Printable HTML for the audit report (used for "Print / Save as PDF"). Pure; every value is escaped. */
const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const COLORS = { high: '#b91c1c', medium: '#b45309', low: '#475569' };

/**
 * @param {any} r a report from buildAuditReport
 * @param {{images?: {label:string, src:string}[]}} [options] annotated screenshots to append
 */
export function reportToPrintHtml(r, { images = [] } = {}) {
  const items = (list) => list.map((i) => `<li class="it"><span class="tag" style="background:${COLORS[i.severity] || '#475569'}">${e(i.severity)}</span> <b>${e(i.title)}</b> <small>(${e(i.area)})</small><div>${e(i.detail)}</div><div><i>Suggested fix:</i> ${e(i.fix)}</div>${i.url ? `<div class="u">${e(i.url)}</div>` : ''}${(i.evidence || []).slice(0, 3).map((x) => `<code>${e(x)}</code>`).join('')}</li>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Website audit: ${e(r.site.origin)}</title><style>
body{font:14px/1.5 system-ui,sans-serif;color:#111;margin:24px auto;max-width:900px;padding:0 16px}h1{font-size:22px}h2{font-size:17px;margin-top:26px;border-bottom:1px solid #ccc;padding-bottom:4px}
.tag{color:#fff;border-radius:4px;padding:1px 6px;font-size:11px;text-transform:uppercase}ul{padding-left:0;list-style:none}.it{margin:10px 0;padding:8px 10px;border:1px solid #ddd;border-radius:6px;break-inside:avoid}
code{display:block;background:#f1f5f9;padding:2px 6px;margin-top:4px;font-size:12px;overflow-wrap:anywhere}.u{color:#555;font-size:12px}.note{background:#f8fafc;border-left:3px solid #94a3b8;padding:8px 12px;margin:10px 0}img{max-width:100%;border:1px solid #ccc;margin:8px 0}
@media print{body{margin:0}}</style></head><body>
<h1>Website audit: ${e(r.site.origin)}</h1><p>Generated ${e(r.generatedAt)}. ${r.site.pagesCrawled} page(s) read${r.truncated ? ` (partial: ${e(r.truncatedReason)})` : ''}.</p>
<div class="note">${e(r.disclaimers[0])}</div>
<p><b>${r.summary.high}</b> high, <b>${r.summary.medium}</b> medium, <b>${r.summary.low}</b> low priority items.</p>
${['high', 'medium', 'low'].map((s) => { const l = r.checklist.filter((i) => i.severity === s); return l.length ? `<h2>${e(s[0].toUpperCase() + s.slice(1))} priority</h2><ul>${items(l)}</ul>` : ''; }).join('')}
<h2>Speed plan</h2><div class="note">${e(r.speedPlan.label)}</div><ul>${r.speedPlan.items.map((i) => `<li>${e(i.title)}: ${e(i.fix)}</li>`).join('') || '<li>Nothing notable in the HTML signals.</li>'}</ul>
<h2>${e(r.keywords.label)}</h2><div class="note">${e(r.keywords.limitation)}</div><p>${e(r.keywords.topTerms.slice(0, 15).map((t) => `${t.term} (${t.count})`).join(', '))}</p><ul>${r.keywords.topicSuggestions.slice(0, 10).map((t) => `<li>${e(t)}</li>`).join('')}</ul>
<h2>Link check</h2><p>${r.linkReport.checked} link(s) checked, ${r.linkReport.broken.length} broken.</p><ul>${r.linkReport.broken.map((l) => `<li>[${e(l.status || 'ERR')}] ${e(l.url)}</li>`).join('')}</ul>
<h2>Conversion recommendations</h2><div class="note">${e(r.conversion.disclaimer)}</div><ul>${r.conversion.items.map((i) => `<li>(${e(i.severity)}) ${e(i.title)}. ${e(i.fix)}</li>`).join('')}</ul>
${images.length ? `<h2>Annotated screenshots</h2>${images.map((im) => `<div><b>${e(im.label)}</b><br><img src="${e(im.src)}" alt="${e(im.label)} annotated screenshot"></div>`).join('')}` : ''}
</body></html>`;
}
