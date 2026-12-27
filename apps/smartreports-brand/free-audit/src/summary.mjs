// The report's plain-English summary, built from the audit's own findings with rules (no model, no key): what is strong, what is weak, what to fix
// first, the quick wins, the services each weak area suggests for an agency selling to this business, and a short outline to send as a proposal.
// A written narrative from a language model (the person's own OpenAI key, or a local model the operator runs) can be added on top (narrate.mjs).

// Weak area -> what an agency would offer to fix it.
export const PITCH = {
  seo: ['Local SEO tune-up', 'Fix titles, descriptions, headings and structured data so the business shows up for searches in its area.'],
  security: ['Security and trust clean-up', 'Serve every page over https and add the standard security headers so browsers stop warning visitors.'],
  accessibility: ['Accessibility fixes', 'Fix the issues that stop some visitors using the site and reduce legal risk.'],
  conversion: ['Lead-capture upgrade', 'Add clear calls to action, a quote form, tap-to-call and booking so visitors turn into enquiries.'],
  content: ['Content refresh', 'Rewrite thin pages and start a short monthly post so the site earns more search traffic.'],
  links: ['Broken-link repair', 'Fix or redirect broken links so visitors and search engines stop hitting dead ends.'],
  domain: ['Email deliverability setup', 'Set up SPF, DKIM and DMARC so the business’s emails reach inboxes, not spam folders.'],
  social: ['Social profile setup', 'Complete the share tags and link the business’s active profiles so shared links look professional.'],
  brand: ['Brand kit', 'Tidy the logo, icons, colours and fonts so the business looks consistent everywhere.'],
  images: ['Image optimisation', 'Resize and compress pictures and fix the social share image.'],
  local: ['Local listing and schema setup', 'Publish the name, address, phone and hours in structured data and keep them identical everywhere.'],
  performance: ['Speed optimisation', 'Cut page weight and blocking scripts so the site loads fast on phones.'],
  visual: ['Mobile-first redesign', 'Fix layout, tap targets and the first screen so the site works well on a phone.'],
  reputation: ['Review generation', 'Collect and showcase genuine customer reviews and respond to critical ones.'],
  structured: ['Structured data (schema) setup', 'Add valid business, service, product and FAQ markup so search engines can show rich results for the business.'],
  offerings: ['Service and pricing pages', 'Give each service its own page with a clear description, price guide and call to action so the site sells what the business sells.'],
  technology: ['Website platform upgrade', 'Replace outdated libraries and platform versions and switch on compression and caching so the site is faster and safer.'],
  experience: ['Navigation and trust upgrade', 'Simplify the menu, add the About, team and policy pages visitors look for, give every service and town its own page, and link the pages to each other.'],
  footprint: ['Local citation clean-up', 'Make the address and details match the business’s map and directory listings.'],
};
const WEEK = (n) => `Week${n > 1 ? 's' : ''} ${n === 1 ? '1' : n === 2 ? '2–3' : '4–6'}`;

const pick = (arr, n) => arr.slice(0, n);
const name = (c) => c.title.replace(/\s*\(.*\)$/, '');

/** The built-in summary of an audit report (everything it needs is already in the report). */
export function buildSummary(report) {
  const scored = report.categories.filter((c) => c.score !== null).sort((a, b) => b.score - a.score);
  const strengths = pick(scored.filter((c) => c.score >= 80), 3).map((c) => ({ title: name(c), score: c.score }));
  const weakest = [...scored].reverse().filter((c) => c.score < 70);
  const weaknesses = pick(weakest, 4).map((c) => ({ title: name(c), score: c.score }));
  const top = (report.priorityFixes || []).slice(0, 3);

  let headline = `${report.host} scores ${report.overall === null ? 'no score' : `${report.overall} out of 100 (grade ${report.grade})`}.`;
  if (strengths.length) headline += ` It is strongest on ${strengths.map((s) => s.title.toLowerCase()).join(', ')}.`;
  if (weaknesses.length) headline += ` The biggest gaps are ${weaknesses.slice(0, 3).map((w) => w.title.toLowerCase()).join(', ')}.`;
  else if (report.overall !== null) headline += ' No area scores below 70, so this is a site to maintain rather than rebuild.';

  const quickWins = (report.priorityFixes || []).filter((f) => f.fix && f.fix.length <= 110 && f.impact !== 'low').slice(0, 3).map((f) => ({ category: f.categoryTitle, text: f.text, fix: f.fix }));

  const opportunities = weakest.filter((c) => PITCH[c.id]).slice(0, 5).map((c, i) => {
    const bad = c.findings.find((x) => x.severity === 'fail') || c.findings.find((x) => x.severity === 'warn');
    return { area: name(c), score: c.score, service: PITCH[c.id][0], pitch: PITCH[c.id][1], evidence: bad ? bad.text : null, priority: i < 2 ? 'high' : 'medium' };
  });

  const proposal = [];
  if (opportunities.length) {
    opportunities.forEach((o, i) => proposal.push(`${WEEK(i < 2 ? 1 : i < 4 ? 2 : 3)}: ${o.service}. ${o.pitch}`));
    proposal.push('Month 2 onwards: monthly report, one new page or post, and a re-audit to show the score moving.');
  }

  return { source: 'built-in', headline, strengths, weaknesses, topFixes: top.map((f) => ({ category: f.categoryTitle, text: f.text, fix: f.fix })), quickWins, opportunities, proposal, narrative: null };
}

/** The top recommendations, as facts for a model: what to do, how much it matters, how hard it is, and the one finding it rests on. */
function recommendationFacts(report) {
  const r = report.recommendations;
  if (!r) return [];
  const items = Object.values(r.sections).flatMap((s) => s.items).sort((a, b) => ({ high: 3, medium: 2, low: 1 }[b.priority] - { high: 3, medium: 2, low: 1 }[a.priority])).slice(0, 8);
  return items.map((x) => ({ id: x.id, area: x.area, action: x.action, impact: x.impact, effort: x.effort, priority: x.priority, service: x.service, evidence: x.evidence[0] ? x.evidence[0].text : null }));
}

/** The facts a language model is allowed to see: the summary and scores, nothing else from the site. */
export function factsFor(report) {
  const s = report.summary || buildSummary(report);
  return {
    site: report.host, score: report.overall, grade: report.grade,
    areas: report.categories.filter((c) => c.score !== null).map((c) => ({ area: name(c), score: c.score })),
    biggestProblems: s.topFixes, quickWins: s.quickWins, serviceOpportunities: s.opportunities.map(({ service, evidence }) => ({ service, evidence })),
    recommendations: recommendationFacts(report),
    nearbyCompetitorsFound: ((report.categories.find((c) => c.id === 'footprint') || {}).data || {}).competitors ? report.categories.find((c) => c.id === 'footprint').data.competitors.length : null,
  };
}
