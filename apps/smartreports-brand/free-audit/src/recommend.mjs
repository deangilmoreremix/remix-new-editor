// The recommendation layer: turns the audit's verified findings into prioritised, evidence-backed recommendations. Rules only: no model, no key, the same
// answer every time for the same audit. Each recommendation says what to do, which findings it rests on (with where and when they were seen), how much it
// matters, how hard it is, and which marketing service would carry it out. Evidence is what was observed; everything else here is a recommendation, and impact,
// effort and priority are labelled estimates. A model, when one is available, may only reword these; it never adds facts (see narrate.mjs).
import { createHash } from 'node:crypto';
import { PITCH } from './summary.mjs';
import { clip, impactOf, impactWord } from './util.mjs';

export const SECTIONS = [
  ['website', 'Website improvements'], ['seo', 'Search (SEO)'], ['video', 'Video marketing'], ['social', 'Social media'], ['content', 'Content marketing'],
  ['reputation', 'Reputation'], ['email', 'Email marketing'], ['brand', 'Brand'],
];
const SECTION_OF = {
  accessibility: 'website', visual: 'website', performance: 'website', links: 'website', images: 'website', technology: 'website', security: 'website', experience: 'website', conversion: 'website',
  seo: 'seo', structured: 'seo', local: 'seo', offerings: 'seo', footprint: 'seo', content: 'content', social: 'social', reputation: 'reputation', domain: 'email', brand: 'brand',
};
// How much work a fix usually is. An estimate for planning, not a quote.
const EFFORT = { seo: 'low', structured: 'low', local: 'low', security: 'low', links: 'low', images: 'low', domain: 'low', social: 'low', accessibility: 'medium', brand: 'medium', content: 'medium', conversion: 'medium', experience: 'medium', offerings: 'medium', reputation: 'medium', footprint: 'low', performance: 'high', visual: 'high', technology: 'high' };
const KPI = {
  website: 'Re-run the audit: fewer failed checks and a higher website score', seo: 'Pages with their own title and description; the SEO score when the audit is re-run', video: 'Videos published, and views on the page each one sits on',
  social: 'Posts published each month on the linked profiles', content: 'Pages or posts published each month', reputation: 'Genuine customer reviews shown on the site', email: 'Newsletter signups each month; SPF and DMARC passing in the audit', brand: 'The same logo, colours and fonts on the site and the profiles',
};
const VIDEO = {
  intro: ['Business introduction video', 'medium', 'medium'], product: ['Product demonstration video package', 'medium', 'medium'], service: ['Service explainer video package', 'medium', 'medium'],
  offer: ['Promotional offer video', 'low', 'low'], testimonial: ['Testimonial marketing package', 'high', 'medium'], faq: ['FAQ video series', 'medium', 'medium'], educational: ['Educational video series', 'medium', 'high'],
  short: ['Short-form social video package', 'medium', 'medium'], ad: ['Video advertising setup', 'medium', 'medium'], landing: ['Personalised video landing page', 'high', 'high'],
};
const SERVICE_PITCH = {
  'Email marketing setup': 'Add a newsletter signup and a welcome email so visitors who are not ready to buy can be reached later.',
  'Business introduction video': 'A short video of the owner or team at the top of the homepage.',
  'Product demonstration video package': 'A short demonstration video for each best-selling product.',
  'Service explainer video package': 'A short “how it works” video for each main service.',
  'Promotional offer video': 'A short video announcing the current offer.',
  'Testimonial marketing package': 'Short video and graphic testimonials from real customers.',
  'FAQ video series': 'Short videos that answer the questions customers ask most.',
  'Educational video series': 'A short series that teaches one useful thing per video.',
  'Short-form social video package': 'Regular 15 to 30 second clips for the social channels.',
  'Video advertising setup': 'A short retargeting video ad for visitors who did not enquire.',
  'Personalised video landing page': 'A page for one offer with a short video and one booking or quote button.',
};
const IMPACT_RANK = { high: 3, medium: 2, low: 1 };
const MATRIX = { high: { low: 'high', medium: 'high', high: 'medium' }, medium: { low: 'high', medium: 'medium', high: 'low' }, low: { low: 'medium', medium: 'low', high: 'low' } };
/** Priority from impact and effort: do high-impact, low-effort work first; leave low-impact, high-effort work last. */
export const priorityOf = (impact, effort) => (MATRIX[impact] || MATRIX.low)[effort] || 'medium';
const PRIORITY_RANK = { high: 3, medium: 2, low: 1 };
const isLink = (t) => /^\s*(see\s+)?https?:\/\/\S+\s*$/i.test(String(t || ''));
const idOf = (...parts) => createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 8);
const ev = (c, fd) => ({ text: clip(fd.text, 220), source: fd.source || null, collectedAt: fd.collectedAt || null, check: c.title });

function fromFinding(c, fd) {
  let section = SECTION_OF[c.id] || 'website';
  if (/\b(reviews?|testimonials?|social proof)\b/i.test(fd.text)) section = 'reputation';
  else if (c.id === 'content' && /\bvideo\b/i.test(fd.text)) section = 'video';
  let effort = EFFORT[c.id] || 'medium';
  if (/redesign|rebuild|new website|replace the (theme|platform|site)/i.test(`${fd.fix || ''} ${fd.text}`)) effort = 'high';
  const impact = impactWord(impactOf(fd.severity, fd.weight, c.weight || 5));
  const action = fd.fix && !isLink(fd.fix) ? clip(fd.fix, 220) : `Sort out: ${clip(fd.text, 180)}`;
  const service = section === 'video' ? 'Service explainer video package' : section === 'reputation' ? 'Review generation' : (PITCH[c.id] || [])[0] || 'Website improvement';
  return { id: `${section}-${idOf(c.id, fd.text)}`, section, area: c.title, title: clip(fd.text, 120), action, evidence: [ev(c, fd)], impact, effort, priority: priorityOf(impact, effort), service, severity: fd.severity };
}

/** Up to three recommendations that say the same thing (same fix) become one with the evidence of each. */
function merge(recs) {
  const by = new Map();
  for (const r of recs) {
    const k = `${r.section}|${r.action.toLowerCase()}`;
    const have = by.get(k);
    if (!have) by.set(k, r); else if (have.evidence.length < 3) have.evidence.push(...r.evidence);
  }
  return [...by.values()];
}

const rankOf = (r) => PRIORITY_RANK[r.priority] * 100 + IMPACT_RANK[r.impact] * 10 - IMPACT_RANK[r.effort];

/**
 * Builds report.recommendations. Pure and deterministic: the same report gives the same output.
 * Needs report.categories (findings carry source and collectedAt), and uses report.comparison and report.summary when present.
 */
/**
 * The person's own changes laid over the rule-built list: a hidden recommendation drops out; a reworded or re-ranked one keeps what it was (`original`) and says
 * it was edited; a renamed service keeps its first name (`serviceOriginal`). Evidence is never touched. With no prefs the list is returned as it is.
 */
function applyPrefs(recs, prefs) {
  if (!prefs) return recs;
  const edits = prefs.edits || {}; const sv = prefs.services || {};
  const out = [];
  for (const r of recs) {
    const e = edits[r.id];
    if (e && e.hidden) continue;
    let x = r;
    if (e || (sv[r.service] && sv[r.service].name)) {
      x = { ...r };
      if (e) {
        const original = {};
        if (e.title && e.title !== r.title) { original.title = r.title; x.title = e.title; }
        if (e.action && e.action !== r.action) { original.action = r.action; x.action = e.action; }
        if (e.priority && e.priority !== r.priority) { original.priority = r.priority; x.priority = e.priority; }
        if (Object.keys(original).length) { x.edited = true; x.original = original; }
      }
      if (sv[r.service] && sv[r.service].name) { x.serviceOriginal = r.service; x.service = sv[r.service].name; }
    }
    out.push(x);
  }
  return out;
}

export function buildRecommendations(report, prefs = null) {
  const cats = report.categories || [];
  const cat = (id) => cats.find((c) => c.id === id);
  const home = report.finalUrl || report.url || null;
  const at = report.startedAt || null;
  const all = [];

  for (const c of cats) {
    if (c.id === 'opportunities') continue;
    for (const fd of c.findings || []) if (fd.severity === 'fail' || fd.severity === 'warn') all.push(fromFinding(c, fd));
  }

  // Video: each kind the site has the material for but no video of.
  const opp = cat('opportunities');
  const oppData = (opp && opp.data) || {};
  for (const t of oppData.videoTypes || []) {
    if (t.status !== 'opportunity' || !VIDEO[t.id]) continue;
    const [service, impact, effort] = VIDEO[t.id];
    all.push({ id: `video-${t.id}`, section: 'video', area: 'Marketing opportunities', title: t.label, action: t.recommendation, evidence: [{ text: clip(t.evidence, 220), source: home, collectedAt: at, check: 'Marketing opportunities' }], impact, effort, priority: priorityOf(impact, effort), service, severity: 'opportunity' });
  }
  // Email: no way to sign up for updates.
  if (opp && oppData.newsletter === null && (opp.findings || []).some((x) => /No newsletter or email signup/.test(x.text))) {
    const fd = opp.findings.find((x) => /No newsletter or email signup/.test(x.text));
    all.push({ id: 'email-newsletter', section: 'email', area: 'Marketing opportunities', title: 'No newsletter or email signup', action: 'Offer a useful guide or a monthly tip in return for an email address, and send a short welcome email.', evidence: [ev(opp, fd)], impact: 'medium', effort: 'low', priority: priorityOf('medium', 'low'), service: 'Email marketing setup', severity: 'opportunity' });
  }

  const merged = merge(all);
  // Keep the strongest few per section so the report stays readable.
  const base = [];
  for (const [section] of SECTIONS) base.push(...merged.filter((r) => r.section === section).sort((a, b) => rankOf(b) - rankOf(a)).slice(0, 6));
  const recs = applyPrefs(base, prefs);
  recs.sort((a, b) => rankOf(b) - rankOf(a));
  const byId = new Map(recs.map((r) => [r.id, r]));

  const sections = {};
  for (const [key, label] of SECTIONS) sections[key] = { label, items: recs.filter((r) => r.section === key) };

  // Strengths and weaknesses, each with the finding that shows it.
  const scored = cats.filter((c) => c.score !== null && c.score !== undefined && c.weight !== 0).sort((a, b) => b.score - a.score);
  const first = (c, sevs) => (c.findings || []).find((f) => sevs.includes(f.severity));
  const strengths = scored.filter((c) => c.score >= 80).slice(0, 4).map((c) => ({ area: c.title, score: c.score, evidence: first(c, ['pass']) ? [ev(c, first(c, ['pass']))] : [] }));
  const weaknesses = [...scored].reverse().filter((c) => c.score < 70).slice(0, 4).map((c) => ({ area: c.title, score: c.score, evidence: first(c, ['fail', 'warn']) ? [ev(c, first(c, ['fail', 'warn']))] : [] }));

  // Against the competitors that were read (only measures both sides had).
  const cmp = report.comparison;
  const advantages = [];
  const disadvantages = [];
  let competitorNote = null;
  if (cmp && cmp.status === 'compared') {
    for (const i of cmp.indicators || []) {
      if (i.position !== 'ahead' && i.position !== 'behind') continue;
      const others = i.competitors.filter((x) => x.value !== null).map((x) => `${x.name} ${x.display}`).join(', ');
      const measured = i.competitors.filter((x) => x.value !== null);
      const higherIsBetter = !i.lower;
      // How many competitors this business is really ahead of (or behind), using the comparison's own near-equality rule (level figures count as neither); older saved audits fall back to a plain comparison.
      const k = measured.filter((x) => (x.theyAre ? (i.position === 'ahead' ? x.theyAre === 'worse' : x.theyAre === 'better') : ((i.position === 'ahead') === higherIsBetter ? x.value < i.you.value : x.value > i.you.value))).length;
      const lead = `${i.position === 'ahead' ? 'Ahead of' : 'Behind'} ${k === measured.length ? `all ${k}` : `${k} of the ${measured.length}`} competitor${measured.length > 1 ? 's' : ''} read on ${i.label.toLowerCase()}${k === measured.length ? '' : ' and level with the rest'}`;
      const item = { measure: i.label, text: `${lead}: ${i.you.display} against ${others}.`, evidence: [{ text: `Compared on ${cmp.collectedAt}`, source: (cmp.competitors.find((c) => c.status === 'audited') || {}).url || home, collectedAt: cmp.collectedAt, check: 'Competitor comparison' }] };
      (i.position === 'ahead' ? advantages : disadvantages).push(item);
    }
  } else competitorNote = cmp && cmp.reason ? cmp.reason : 'No competitor comparison was available, so there are no competitive advantages or disadvantages to report.';

  // Services, strongest first: what each would fix and why.
  const svc = new Map();
  for (const r of recs) {
    const first = r.serviceOriginal || r.service; // the service as the audit named it: its pitch is looked up under that name, then the person's own pitch wins
    const own = prefs && prefs.services && prefs.services[first] && prefs.services[first].pitch;
    const e = svc.get(r.service) || { service: r.service, pitch: own || SERVICE_PITCH[first] || (Object.values(PITCH).find((p) => p[0] === first) || [])[1] || null, priority: 'low', recommendationIds: [] };
    e.recommendationIds.push(r.id);
    if (PRIORITY_RANK[r.priority] > PRIORITY_RANK[e.priority]) e.priority = r.priority;
    svc.set(r.service, e);
  }
  const services = [...svc.values()].sort((a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || b.recommendationIds.length - a.recommendationIds.length).slice(0, 8);

  // 90 days: quick, high-priority fixes first; then the larger campaigns; then optimise and keep going.
  const task = (r) => ({ task: r.action, recommendationId: r.id, section: r.section, effort: r.effort, priority: r.priority, indicator: KPI[r.section] });
  const used = new Set();
  const take = (filter, n) => { const out = []; for (const r of recs) { if (out.length >= n) break; if (!used.has(r.id) && filter(r)) { used.add(r.id); out.push(task(r)); } } return out; };
  const d30 = take((r) => r.priority === 'high' && r.effort !== 'high' && !['video', 'social', 'content'].includes(r.section), 6);
  const d60 = take((r) => ['video', 'social', 'content', 'email'].includes(r.section) || r.priority === 'high', 6);
  const d90 = take((r) => r.priority !== 'low' || r.effort === 'low', 5);
  const process = (txt, indicator) => ({ task: txt, recommendationId: null, section: null, routine: true, effort: 'low', priority: 'medium', indicator });
  d30.push(process('Re-run the audit and save the score as the starting point.', 'The overall score and the count of failed checks'));
  d90.push(process('Re-run the audit and compare it with the first one; adjust the plan around what moved.', 'The change in the overall score since day 1'), process(`Agree which of the services above to continue monthly: ${services.slice(0, 3).map((s) => s.service).join(', ') || 'none recommended yet'}.`, 'Services agreed with the owner'));
  const plan90 = { days1to30: d30, days31to60: d60, days61to90: d90 };

  const counts = { recommendations: recs.length, high: recs.filter((r) => r.priority === 'high').length };
  const summary = report.summary || {};
  return {
    version: 1, method: 'rules', generatedAt: at, basis: 'Each recommendation rests on the findings listed as its evidence. Impact, effort and priority are estimates.',
    executiveSummary: { headline: summary.headline || null, counts, topPriorities: recs.filter((r) => r.priority === 'high').slice(0, 5).map((r) => r.id) },
    strengths, weaknesses, advantages, disadvantages, competitorNote, sections, services, plan90, ai: null,
    ids: [...byId.keys()],
  };
}
