// The six reports, worked out once from the finished audit and shared by every format (web page, Word, PowerPoint, Excel, print to PDF).
// There is one collection pipeline: the reports only READ report, report.profile, report.recommendations and report.comparison. Nothing here fetches anything.
//
// A report is { id, number, title, subtitle, sections: [{ id, title, blocks }], sources: [{ n, source, collectedAt, label }] }. Blocks are plain data:
//   p { text, kind }   list { items: [{ text, kind, refs }], ordered }   table { head, rows, note }   kv { rows: [{ k, v, state, refs }] }
//   chart { kind: gauge|bars|compare, data, alt }   image { name, caption }   palette { colors, fonts }   callout { text, kind }
// kind says what a statement is, and every renderer shows it: "verified" (the audit saw it, with a source and time), "recommendation" (a suggestion, not a fact)
// or "hypothetical" (an illustration from numbers a person typed). Something that could not be checked says so; it is never turned into a zero or a guess.
import { cleanLogo } from '../logo.mjs';
import { PITCH } from '../summary.mjs';
import { proposalSections } from '../proposal/blocks.mjs';
import { resolveProposal } from '../proposal/proposal.mjs';

export const REPORTS = [
  { id: 'audit', number: 1, title: 'Comprehensive Business Audit', short: 'Business audit', about: 'Who the business is, how it looks online, and where it can improve.' },
  { id: 'competitors', number: 2, title: 'Competitor Intelligence Report', short: 'Competitors', about: 'How the business compares with nearby competitors that have a website.' },
  { id: 'website', number: 3, title: 'Website and Conversion Audit', short: 'Website and conversion', about: 'What to fix on the website, in priority order.' },
  { id: 'opportunities', number: 4, title: 'Marketing Opportunity Report', short: 'Marketing opportunities', about: 'The marketing work this business could use, and the services that cover it.' },
  { id: 'plan', number: 5, title: '90-Day Marketing Action Plan', short: '90-day plan', about: 'What to do in the first 30, 60 and 90 days, and how to measure it.' },
  { id: 'proposal', number: 6, title: 'Personalized Sales Proposal', short: 'Sales proposal', about: 'A proposal for the business, built from the verified findings.' },
];
export const REPORT_IDS = REPORTS.map((r) => r.id);

export const KIND_LABEL = { verified: 'Verified', recommendation: 'Recommendation', hypothetical: 'Hypothetical', note: 'Note', model: 'Model estimate' };
export const cut = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const HEX = /^#?([0-9a-f]{6})$/i;
export const hexOf = (s) => { const m = HEX.exec(String(s || '').trim()); return m ? `#${m[1].toLowerCase()}` : null; };
const cat = (report, id) => (report.categories || []).find((c) => c.id === id) || null;
/** A published AggregateRating as plain words: { value, count, best } or a bare number. Never an object printed as text. */
const ratingText = (r) => {
  if (r && typeof r === 'object') {
    const v = Number(r.value); const best = Number(r.best) || 5; const n = Number(r.count);
    if (!Number.isFinite(v)) return 'unreadable value';
    return `${v} out of ${best}${Number.isFinite(n) && n > 0 ? `, from ${n} review${n === 1 ? '' : 's'}` : ''}`;
  }
  return String(r);
};
const dataOf = (report, id) => (cat(report, id) || {}).data || {};
const isNum = (n) => n !== null && n !== undefined && Number.isFinite(Number(n));
const when = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : ''; };
const SEV = { pass: 'Pass', warn: 'Improve', fail: 'Problem', info: 'Note' };
const IMPACT_RANK = { high: 3, medium: 2, low: 1 };

/** Source numbering for one report: the same source and label share one number, so a reader can find where each statement came from. */
function sourceList() {
  const list = []; const idx = new Map();
  return {
    list,
    add(source, collectedAt, label) {
      if (!source) return null;
      const key = String(source);
      if (!idx.has(key)) { list.push({ n: list.length + 1, source: cut(source, 300), collectedAt: collectedAt || null, label: cut(label || '', 80) }); idx.set(key, list.length); }
      else if (label) { const e = list[idx.get(key) - 1]; if (!e.label.split(', ').includes(label) && e.label.length + label.length < 78) e.label = e.label ? `${e.label}, ${label}` : label; }
      return idx.get(key);
    },
  };
}

// ---------- block makers ----------
const p = (text, kind, refs) => ({ t: 'p', text: cut(text, 1500), ...(kind ? { kind } : {}), ...(refs && refs.filter(Boolean).length ? { refs: refs.filter(Boolean) } : {}) });
const callout = (text, kind = 'note') => ({ t: 'callout', text: cut(text, 600), kind });
const list = (items, ordered = false) => ({ t: 'list', ordered, items: items.filter((i) => i && i.text).map((i) => ({ text: cut(i.text, 600), kind: i.kind || null, refs: (i.refs || []).filter(Boolean) })) });
// A row is always exactly as wide as the header, so no format can be handed a ragged table.
const table = (head, rows, note) => ({ t: 'table', head, rows: rows.map((r) => head.map((_, i) => cut(r[i] == null ? '–' : r[i], 400))), ...(note ? { note: cut(note, 300) } : {}) });
const kv = (rows) => ({ t: 'kv', rows });
const chart = (kind, data, alt) => ({ t: 'chart', kind, data, alt: cut(alt, 200) });

// ---------- turning profile fields into rows ----------
const STATE_TEXT = { not_found: 'Not found on the site', unavailable: 'Could not be checked' };
const join = (arr, n = 8) => { const a = (arr || []).filter(Boolean); return a.length ? `${a.slice(0, n).join('; ')}${a.length > n ? `; and ${a.length - n} more` : ''}` : ''; };
const nameOf = (x) => (typeof x === 'string' ? x : x && (x.name || x.text || x.title || x.url)) || '';
function row(R, label, f, fmt) {
  if (!f) return { k: label, v: 'Not collected', state: 'unavailable', refs: [] };
  if (f.availability === 'found' && f.value !== null && f.value !== undefined) {
    const v = cut(fmt ? fmt(f.value) : String(f.value), 500);
    return { k: label, v: v || 'Found', state: 'found', refs: [R.add(f.source, f.collectedAt, label)].filter(Boolean) };
  }
  const state = f.availability === 'unavailable' ? 'unavailable' : 'not_found';
  return { k: label, v: STATE_TEXT[f.availability] || STATE_TEXT.not_found, state, refs: [R.add(f.source, f.collectedAt, label)].filter(Boolean) };
}

function findingItems(R, c, { only = null, limit = 40 } = {}) {
  return (c.findings || []).filter((f) => !only || only.includes(f.severity)).slice(0, limit).map((f) => ({
    text: `${SEV[f.severity] || 'Note'}: ${f.text}${f.fix && !/^\s*(see\s+)?https?:\/\/\S+\s*$/i.test(f.fix) && f.severity !== 'pass' ? ` Suggested fix: ${f.fix}` : ''}`,
    kind: 'verified', refs: [R.add(f.source, f.collectedAt, c.title)],
  }));
}
/** The checks of one area, as a heading, its score, and its findings. An area that was not run says so. */
function checkBlocks(R, report, id, note) {
  const c = cat(report, id);
  if (!c) return [p(`${note || 'This area'} was not measured in this audit.`, 'note')];
  const head = c.score === null || c.score === undefined ? `${c.title}: not scored` : `${c.title}: ${c.score}/100 (grade ${c.grade || '–'})`;
  return [p(head), list(findingItems(R, c))];
}
/** A recommendation the person reworded or re-ranked says so, and keeps what the rules first wrote; the evidence under it is unchanged. */
const editedNote = (r) => {
  if (!r || !r.edited || !r.original) return '';
  const o = r.original; const bits = [];
  if (o.title && r.title) bits.push(`new title: “${cut(r.title, 120)}”`);
  if (o.action) bits.push(`original wording: “${cut(o.action, 160)}”`); else if (o.title) bits.push(`original title: “${cut(o.title, 120)}”`);
  if (o.priority) bits.push(`priority changed from ${o.priority}`);
  return ` [Edited by you${bits.length ? `; ${bits.join('; ')}` : ''}]`;
};
const recItems = (R, items, kind = 'recommendation') => items.map((r) => ({ text: `${r.action} (impact ${r.impact}, effort ${r.effort}, ${r.priority} priority)${editedNote(r)}`, kind, refs: r.evidence.map((e) => R.add(e.source, e.collectedAt, e.check)) }));
const priorityRank = (r) => ({ high: 3, medium: 2, low: 1 }[r.priority] * 100 + IMPACT_RANK[r.impact] * 10 - IMPACT_RANK[r.effort]);
const allRecs = (report) => Object.values((report.recommendations && report.recommendations.sections) || {}).flatMap((s) => s.items || []).sort((a, b) => priorityRank(b) - priorityRank(a));
const recsIn = (report, ...sections) => sections.flatMap((s) => (report.recommendations && report.recommendations.sections[s] ? report.recommendations.sections[s].items : []));

function areaBars(report, ids) {
  return (report.categories || []).filter((c) => !ids || ids.includes(c.id)).filter((c) => c.score !== null && c.score !== undefined).sort((a, b) => a.score - b.score).map((c) => ({ label: c.title.replace(/\s*\(.*\)$/, ''), value: c.score }));
}
const sourceSection = (R) => ({ id: 'sources', title: 'Sources', blocks: R.list.length
  ? [p('Each number in square brackets in this report points to one of these. They are the pages and records the audit read, with the day it read them.', 'note'),
    table(['#', 'Where it came from', 'What it covers', 'Collected'], R.list.map((s) => [`[${s.n}]`, s.source, s.label || '–', when(s.collectedAt) || '–'])), ]
  : [p('This report does not cite any single page or record.', 'note')] });

// ---------- the six reports ----------

// ---------- model estimates (written by a model in the person's own browser, added to this report only when they pressed "Add to reports") ----------
const AI_NOTE = 'Written by a model in the browser of the person who made this report, from the wording this audit collected. It is not verified, it can be wrong, and it does not change any score or finding above. Check it before sending it to a client.';
function browserAiSection(R, ai) {
  const B = [callout(AI_NOTE, 'note')];
  const models = (ai.models || []).map((m) => `${cut(m.label, 80)} (${cut(m.licence, 20)})`).join('; ');
  if (ai.sentiment && ai.sentiment.length) {
    B.push(p('Tone of the wording on the site'));
    B.push(table(['Kind', 'Wording', 'Tone', 'Confidence'], ai.sentiment.map((s) => [s.kind, `“${cut(s.text, 160)}”`, s.label === 'POSITIVE' ? 'Positive' : s.label === 'NEGATIVE' ? 'Negative' : 'Unclear', `${Math.round(s.score * 100)}%`]), `Model estimate. “Unclear” means the model was less than 60% sure.${ai.sentiment.some((s) => s.kind !== 'Customer quote') ? ' Headlines and descriptions are marketing copy, not opinions; the model learned from movie reviews, so its tone for them is a rough guide only.' : ''}`));
  }
  if (ai.summary) {
    B.push(p('Summary written by the model'));
    for (const para of String(ai.summary).split(/\n{2,}/).slice(0, 4)) B.push(p(para, 'model'));
    const why = Object.entries(ai.why || {});
    if (why.length) B.push(list(why.map(([id, text]) => ({ text: `${cut(ai.titles && ai.titles[id] ? ai.titles[id] : id, 90)}: ${text}`, kind: 'model' }))));
  }
  B.push(p(`Models used: ${models || 'none'}. Added on ${when(ai.at) || 'an earlier date'}.`, 'note'));
  return { id: 'browser-ai', title: 'Model estimates (not verified)', blocks: B };
}

// ---------- local market context (a market scan of the same town and industry, when the person has run one) ----------
const money = (n) => (isNum(n) ? `$${Math.round(Number(n)).toLocaleString('en-US')}` : null);
const MARKET_NONE = 'No market scan was matched to this audit. To add local market figures (nearby competitors, saturation, demographics, local economy), enter a town and an industry when you run the audit, run a Market scan for the same town and industry, then download the reports again.';
/**
 * Sourced sections from a market scan (opts.market: { id, place, industry, radiusKm, finishedAt, report }). Only what the scan measured is stated; a source the scan
 * could not reach is listed as unavailable, never as zero. `which` is 'density' (Report 2) or 'opportunity' (Report 4).
 */
function marketSection(R, m, which) {
  const title = which === 'density' ? 'Local market: competitor density and saturation' : 'Local market opportunity';
  if (!m || !m.report || typeof m.report !== 'object') return { id: `market-${which}`, title, blocks: [callout(MARKET_NONE, 'note')] };
  const r = m.report; const at = r.startedAt || m.finishedAt || null;
  const place = cut((r.place && (r.place.short || r.place.label)) || m.place, 100); const kind = cut((r.industry && r.industry.plural) || m.industry, 60);
  const rk = (src, label) => R.add(src, at, label);
  const B = [p(`From a market scan of ${kind} within ${r.radiusKm} km of ${place}, run on ${when(at) || 'an earlier date'}. It was matched to this audit by town and industry. Everything below was read from public sources on that date; the scan is not re-run when you download.`, 'note')];
  const d = r.density; const bs = Array.isArray(r.businesses) ? r.businesses : [];
  if (which === 'density') {
    if (d && isNum(d.count)) {
      B.push(p(`${d.truncated ? 'At least ' : ''}${d.count} ${kind} are listed on OpenStreetMap within ${r.radiusKm} km (${d.perKm2} per square km).${d.truncated ? ' The list was cut at its limit, so this is a sample of the area.' : ''} OpenStreetMap is volunteer-edited, so coverage varies by area.`, 'verified', [rk('OpenStreetMap (Overpass API)', 'Market scan')]));
      if (bs.length >= 5) { const noSite = bs.filter((x) => !x.website).length; B.push(p(`${noSite} of the ${bs.length} listed ${kind} show no website on OpenStreetMap, which makes them prospects for web and video services. A business may have a site that OpenStreetMap does not list.`, 'verified', [rk('OpenStreetMap (Overpass API)', 'Market scan')])); }
      if (d.gaps && d.gaps.length >= 3) B.push(p(`${d.gaps.length} squares of the scan's map grid inside the circle list no competitor.`, 'verified', [rk('OpenStreetMap (Overpass API)', 'Market scan')]));
    } else B.push(p('Nearby businesses were not available from the map, so competitor density is unavailable.', 'note'));
    const s = r.saturation;
    if (s && s.county && isNum(s.county.establishments)) {
      const src = `US Census Bureau, County Business Patterns ${s.county.year || ''}`.trim();
      B.push(p(`${s.county.establishments} establishments in this industry in the county${isNum(s.perTenK) ? `, ${s.perTenK} per 10,000 residents` : ''}${isNum(s.statePerTenK) ? ` against ${s.statePerTenK} for the state${isNum(s.ratio) ? ` (${s.ratio.toFixed(2)} times the state rate)` : ''}` : ''}.`, 'verified', [rk(src, 'Market scan')]));
    } else B.push(p('Industry saturation (Census County Business Patterns) was not available for this scan.', 'note'));
  } else {
    const dm = r.demographics; const a = dm && dm.area;
    if (a) {
      const n = dm.nation || {};
      const rows = [['Residents', isNum(a.population) ? Number(a.population).toLocaleString('en-US') : null, null], ['Households', isNum(a.households) ? Number(a.households).toLocaleString('en-US') : null, null], ['Median age', isNum(a.medianAge) ? String(a.medianAge) : null, null],
        ['Median household income', money(a.medianIncome), money(n.medianIncome)], ['Income per person', money(a.perCapitaIncome), money(n.perCapitaIncome)], ['Median home value', money(a.medianHomeValue), money(n.medianHomeValue)]].filter((x) => x[1]);
      if (rows.length) {
        const acs = `US Census Bureau, American Community Survey ${a.year || ''} 5-year estimates`.replace(/\s+/g, ' ').trim();
        B.push(table(['Measure', `${cut(a.name || place, 60)}`, 'US figure'], rows.map((x) => [x[0], x[1], x[2] || '–']), `${acs}. Area: ${cut(a.name || '', 80)}.`));
        B.push(p('These are published estimates for the area, not figures for this business.', 'verified', [rk(acs, 'Market scan')]));
      }
    } else B.push(p('Census demographics were not available for this scan, so local purchasing power is unavailable.', 'note'));
    const g = r.growth;
    if (g && (isNum(g.establishmentsChangePct) || isNum(g.wageChangePct))) B.push(p(`Industry change in ${g.year || 'the latest year'} (BLS): ${isNum(g.establishmentsChangePct) ? `private firms ${g.establishmentsChangePct >= 0 ? 'up' : 'down'} ${Math.abs(g.establishmentsChangePct)}%` : 'firm count unavailable'}${isNum(g.wageChangePct) ? `; average weekly wage ${g.wageChangePct >= 0 ? 'up' : 'down'} ${Math.abs(g.wageChangePct)}%` : ''}.`, 'verified', [rk('US Bureau of Labor Statistics, Quarterly Census of Employment and Wages', 'Market scan')]));
    const u = r.economy && r.economy.unemployment;
    if (u && u.county && isNum(u.county.rate)) B.push(p(`Local unemployment ${u.county.rate}%${u.county.month ? ` (${u.county.month})` : ''}${u.nation && isNum(u.nation.rate) ? `; national ${u.nation.rate}%${u.nation.month ? ` (${u.nation.month})` : ''}` : ''}.`, 'verified', [rk('US Bureau of Labor Statistics, Local Area Unemployment Statistics', 'Market scan')]));
    const o = r.opportunity;
    if (o && isNum(o.score)) B.push(p(`The scan's own rule-based reading of this market is “${cut(o.label, 40)}” (${o.score} out of 100). It is a recommendation drawn from the figures above and the factors below, not a measurement.`, 'recommendation'), list((o.factors || []).slice(0, 8).map((f) => ({ text: `${f.label}: ${f.note}`, kind: 'recommendation', refs: [] }))));
  }
  const missed = (r.skipped || []).filter(Boolean).slice(0, 6);
  if (missed.length) B.push(p(`Not available in this scan: ${missed.map((x) => cut(String(x).replace(/:.*$/, ''), 60)).join('; ')}. These are shown as unavailable, not as zero.`, 'note'));
  return { id: `market-${which}`, title, blocks: B };
}

function businessAudit(report, ctx, opts = {}) {
  const R = sourceList();
  const pr = report.profile || {};
  const rec = report.recommendations || { strengths: [], weaknesses: [], services: [], sections: {} };
  const S = [];

  S.push({ id: 'summary', title: 'Executive summary', blocks: [
    chart('gauge', { value: isNum(report.overall) ? report.overall : null, grade: report.grade || '' }, `Overall score ${isNum(report.overall) ? Math.round(report.overall) : 'not scored'} out of 100`),
    p(report.summary && report.summary.headline ? report.summary.headline : `${ctx.business} was audited on ${ctx.date}.`, 'verified'),
    p(`${(report.counts && report.counts.fail) || 0} problems and ${(report.counts && report.counts.warn) || 0} improvements were found across ${(report.categories || []).filter((c) => c.score !== null && c.score !== undefined).length} scored areas.`, 'verified'),
    ...(ctx.provisionalNote ? [callout(ctx.provisionalNote, 'note')] : []),
    ...(report.summary && report.summary.narrative && report.summary.narrative.text ? [p(report.summary.narrative.text, 'recommendation'), callout(`${report.summary.narrative.source || 'Written by a model'}, from the findings in this audit. Check it before you send it on.`, 'note')] : []),
  ] });

  const ident = pr.identity || {};
  S.push({ id: 'profile', title: 'Business profile', blocks: [kv([
    row(R, 'Name', ident.name), row(R, 'Description', ident.description), row(R, 'Industry', ident.industry, (v) => `${v}${ident.industry.basis ? ` (from ${ident.industry.basis})` : ''}`),
    row(R, 'Registered entity', ident.registered, (v) => (typeof v === 'object' ? join([v.gleif ? `GLEIF: ${v.gleif}` : null, v.wikidata ? `Wikidata: ${v.wikidata}` : null, v.legalName || v.name, v.jurisdiction, v.id].filter(Boolean)) : v)),
    row(R, 'Locations', pr.locations, (v) => join(v.map((l) => l.address))), row(R, 'Phone', (pr.contact || {}).phones, (v) => join(v)), row(R, 'Email', (pr.contact || {}).emails, (v) => join(v)), row(R, 'Opening hours', (pr.contact || {}).hours),
  ])] });

  const off = pr.offerings || {};
  S.push({ id: 'offerings', title: 'Products, services, published prices and offers', blocks: [kv([
    row(R, 'Services', off.services, (v) => join(v.map(nameOf))), row(R, 'Products', off.products, (v) => join(v.map(nameOf))),
    row(R, 'Published prices', off.prices, (v) => join(v.map((x) => (typeof x === 'string' ? x : `${nameOf(x)}${x.price ? ` ${x.price}` : ''}`)))), row(R, 'Special offers', off.offers, (v) => join(v.map(nameOf))),
  ]), p('Prices are shown only when the site publishes them. Nothing is estimated.', 'note')] });

  const media = pr.media || {};
  const colors = [...new Set([...(((media.brandColors || {}).value) || []), ...((report.palette || []).map((x) => x.hex))].map(hexOf).filter(Boolean))].slice(0, 8);
  S.push({ id: 'branding', title: 'Business branding', blocks: [
    ...(colors.length ? [{ t: 'palette', colors, fonts: ((media.fonts || {}).value || []).slice(0, 4).map((f) => cut(nameOf(f), 40)) }] : [p('No brand colours were found in the site’s own styles.', 'note')]),
    kv([row(R, 'Logo', media.logo, () => 'Found on the site'), row(R, 'Share image', media.shareImage, () => 'Set'), row(R, 'Photos on the site', media.photos, (v) => `${v.length} found`)]),
  ] });

  const mk = pr.marketing || {}; const dg = pr.digital || {};
  S.push({ id: 'digital', title: 'Digital presence', blocks: [kv([
    row(R, 'Main headlines', mk.headlines, (v) => join(v.map((h) => `“${cut(h.text, 70)}”`), 4)), row(R, 'Calls to action', mk.callsToAction, (v) => join(v.map(nameOf))),
    row(R, 'Booking links', mk.bookingLinks, (v) => join(v.map((b) => b.text || b.url))), row(R, 'Purchase links', mk.purchaseLinks, (v) => join(v.map((b) => b.text || b.url))),
    row(R, 'Videos', mk.videos, (v) => `${v.embeds || 0} embedded, ${v.files || 0} file${(v.kinds || []).length ? `; kinds: ${v.kinds.join(', ')}` : ''}`),
    row(R, 'Social profiles', dg.socialProfiles, (v) => join(v.map((s) => s.platform))),
    row(R, 'Blog', dg.blog, (v) => `${v.posts || 0} posts${v.latest ? `, latest ${when(v.latest)}` : ''}${v.cadence ? `; ${v.cadence.last90 || 0} in the last 90 days` : ''}`),
    row(R, 'Questions answered (FAQ)', mk.faqs, (v) => `${Array.isArray(v) ? v.length : v} found`),
  ])] });

  S.push({ id: 'website', title: 'Website overview', blocks: [
    p(`${(report.pages || []).length || 'Several'} page${(report.pages || []).length === 1 ? '' : 's'} of ${ctx.host} ${(report.pages || []).length === 1 ? 'was' : 'were'} read.`, 'verified'),
    chart('bars', { items: areaBars(report) }, 'Score by area'),
  ] });

  const rep = cat(report, 'reputation'); const rd = (rep && rep.data) || {};
  S.push({ id: 'reputation', title: 'Customer reputation information available', blocks: [
    kv([row(R, 'Customer quotes on the site', mk.testimonials, (v) => `${v.length} found: ${join(v.map((t) => `“${cut(t, 70)}”`), 2)}`)]),
    ...(rep ? [p(rd.rating ? `A rating of ${ratingText(rd.rating)} is published on the site.` : 'No published star rating was found.', 'verified')] : []),
    p('Reviews on Google, Facebook and other sites are not read here, so this is only what the business publishes on its own site.', 'note'),
  ] });

  if (opts.browserAi) S.push(browserAiSection(R, opts.browserAi));

  S.push({ id: 'technology', title: 'Technology stack', blocks: [kv([row(R, 'Detected on the site', dg.technology, (v) => (Array.isArray(v) ? join(v.map(nameOf)) : typeof v === 'object' ? join(Object.entries(v).map(([k, x]) => `${k}: ${Array.isArray(x) ? x.join(', ') : x}`)) : String(v)))]),
    ...checkBlocks(R, report, 'technology', 'Technology and hosting').slice(1, 2)] });

  S.push({ id: 'swot', title: 'Strengths and weaknesses', blocks: [
    p('Strengths'), list(rec.strengths.map((x) => ({ text: `${x.area} scores ${x.score}/100.${x.evidence[0] ? ` ${x.evidence[0].text}` : ''}`, kind: 'verified', refs: x.evidence.map((e) => R.add(e.source, e.collectedAt, e.check)) }))),
    p('Weaknesses'), list(rec.weaknesses.map((x) => ({ text: `${x.area} scores ${x.score}/100.${x.evidence[0] ? ` ${x.evidence[0].text}` : ''}`, kind: 'verified', refs: x.evidence.map((e) => R.add(e.source, e.collectedAt, e.check)) }))),
  ] });

  const readiness = ['conversion', 'social', 'content', 'brand', 'reputation', 'domain'].map((id) => cat(report, id)).filter(Boolean).map((c) => [c.title.replace(/\s*\(.*\)$/, ''), c.score === null || c.score === undefined ? 'not scored' : `${c.score}/100`, c.grade || '–']);
  const od = dataOf(report, 'opportunities');
  const missing = (od.videoTypes || []).filter((v) => v.status === 'opportunity').length;
  const oppCat = cat(report, 'opportunities');
  const oppRan = Boolean(oppCat && !(oppCat.data || {}).error);
  S.push({ id: 'readiness', title: 'Digital marketing readiness', blocks: [
    table(['Area', 'Score', 'Grade'], readiness),
    ...(oppRan ? [p(`${missing} kind${missing === 1 ? '' : 's'} of marketing video ${missing === 1 ? 'is' : 'are'} missing that the site has material for.`, 'verified'),
      p(od.newsletter ? 'The site has a newsletter or email signup.' : 'No newsletter or email signup was found on the pages read.', 'verified')]
      : [p('The marketing-opportunities check could not run for this audit, so video gaps and newsletter signup were not assessed.', 'note')]),
  ] });

  const top = allRecs(report).filter((r) => r.priority !== 'low').slice(0, 6);
  S.push({ id: 'improvements', title: 'Key improvement opportunities', blocks: [list(recItems(R, top)), p('Impact, effort and priority are estimates for planning, not measured results.', 'note')] });

  const ev = (report.priorityFixes || []).slice(0, 10);
  S.push({ id: 'evidence', title: 'Supporting evidence', blocks: [ev.length ? table(['Area', 'What was found', 'Impact', 'Source', 'Seen'], ev.map((f) => [f.categoryTitle, f.text, f.impact, `[${R.add(f.source || report.finalUrl || report.url, f.collectedAt || report.startedAt, f.categoryTitle)}]`, when(f.collectedAt) || '–'])) : p('No problems were found that need listing.', 'verified')] });
  return { S, R };
}

function competitorReport(report, ctx, opts = {}) {
  const R = sourceList();
  const cmp = report.comparison;
  const fp = (cat(report, 'footprint') || {}).data || {};
  const nearby = (fp.competitors || (report.profile && report.profile.competitors && report.profile.competitors.value) || []);
  const S = [];
  const compared = cmp && cmp.status === 'compared';
  const fpCat = cat(report, 'footprint');
  // Only a failed MAP lookup (address or nearby businesses) means the nearby-business search did not complete; a failed news or records lookup is unrelated.
  const mapSkipped = ((fpCat && (fpCat.data || {}).skipped) || []).some((x) => /^OpenStreetMap/.test(String(x)));
  const lookupRan = Boolean(fpCat && Array.isArray((fpCat.data || {}).competitors) && !(mapSkipped && !fpCat.data.competitors.length));

  const rows = [];
  if (cmp && cmp.competitors && cmp.competitors.length) {
    for (const c of cmp.competitors) rows.push([c.name, c.distanceM == null ? '–' : c.distanceM < 1000 ? `${c.distanceM} m` : `${(c.distanceM / 1000).toFixed(1)} km`, c.url, c.status === 'audited' ? `Audited${isNum(c.overall) ? `, ${c.overall}/100 on the light checks` : ''}` : `Not compared${c.error ? `: ${cut(c.error, 90)}` : ''}`, `[${R.add(c.url, c.collectedAt || cmp.collectedAt, `Competitor: ${c.name}`)}]`]);
  } else for (const c of nearby.slice(0, 8)) rows.push([c.name, c.distanceM == null ? '–' : c.distanceM < 1000 ? `${c.distanceM} m` : `${(c.distanceM / 1000).toFixed(1)} km`, c.website || '–', 'Listed on OpenStreetMap, not audited', `[${R.add('OpenStreetMap (Overpass)', (report.profile || {}).collectedAt || report.startedAt, 'Nearby businesses')}]`]);

  S.push({ id: 'summary', title: 'Summary', blocks: [
    compared ? p(`${cmp.competitors.filter((c) => c.status === 'audited').length} nearby competitor${cmp.competitors.filter((c) => c.status === 'audited').length === 1 ? '' : 's'} with a website ${cmp.competitors.filter((c) => c.status === 'audited').length === 1 ? 'was' : 'were'} audited with the same light checks (three pages each${cmp.probe && (cmp.probe.status === 'measured' || cmp.probe.status === 'partial') ? ', plus one browser pass each for speed and phone layout' : ', no browser'}) and compared on ${cmp.indicators.filter((i) => i.position).length} measures.`, 'verified')
      : callout(`No competitor comparison is available for this audit. ${cmp && cmp.reason ? cmp.reason : 'No nearby businesses with a website were found in the public map data, or the business location was not known.'} Nothing in this report is estimated to fill the gap.`, 'note'),
    p('Only what both sides could measure is compared. A measure that could not be read is shown as “not measured” and left out, never counted as zero.', 'note'),
  ] });
  S.push({ id: 'profiles', title: 'Competitor profiles', blocks: [rows.length ? table(['Business', 'Distance', 'Website', 'What was done', 'Source'], rows, 'Business names and websites come from OpenStreetMap contributors (ODbL). Coverage varies, so this is a sample, not every competitor.') : p(lookupRan ? 'No nearby competitors were found.' : 'The nearby-business lookup did not run or could not be completed, so competitors could not be listed.', 'note')] });

  const PROBE_IDS = ['loadTime', 'weight', 'requests', 'phone'];
  const group = (ids, title, note) => {
    const inds = compared ? cmp.indicators.filter((i) => ids.includes(i.id)) : [];
    return { id: `cmp-${ids[0]}`, title, blocks: inds.length ? [table(['Measure', 'This business', ...inds[0].competitors.map((c) => c.name), 'Position'], inds.map((i) => [i.label, i.you.display, ...i.competitors.map((c) => c.display), i.position || 'not compared'])), ...(note ? [p(note, 'note')] : [])] : [p(compared ? 'This measure was not available.' : 'No competitor data was collected.', 'note')] };
  };
  if (compared) {
    const probed = cmp.indicators.some((i) => PROBE_IDS.includes(i.id));
    S.push(group(['seo', 'accessibility'], 'Website quality and search (SEO) comparison', probed ? null : 'Speed and phone layout were not compared: ' + (cmp.probe && cmp.probe.reason ? cmp.probe.reason : 'no browser measurement was available.')));
    const unprobed = cmp.competitors.filter((c) => c.status === 'audited' && c.probe && c.probe.status === 'not_measured').map((c) => `${cut(c.name, 60)} (${cut(c.probe.error || 'the page could not be measured', 80)})`);
    if (probed) S.push(group(PROBE_IDS, 'Website speed and phone layout comparison', `One load per site at desktop size and one at phone size, measured the same way for every site from this server. A single load is a sample, so figures close together are called level; this is not a Lighthouse score. Lower is better for load time, data and requests.${unprobed.length ? ` Not measured in the browser: ${unprobed.join('; ')}. They are left out of these rows, not counted as zero.` : ''}`));
    S.push(group(['video'], 'Video marketing comparison', 'Counts videos embedded on the three pages read.'));
    S.push(group(['posts', 'content', 'brand', 'feedback'], 'Social, content and brand comparison', 'Posts are counted from a public feed. Social follower numbers are not read.'));
    S.push(group(['conversion', 'forms'], 'Lead generation comparison'));
    S.push(group(['offerings'], 'Products and services presentation', 'Published prices are not collected for competitors, so no price comparison is made.'));
  } else S.push({ id: 'comparisons', title: 'Website, SEO, video, social and lead generation comparisons', blocks: [p('These comparisons need at least one nearby competitor with a website of its own. None was audited, so there is nothing to compare and no figures are estimated.', 'note')] });

  const numeric = compared ? cmp.indicators.filter((i) => i.unit === 'score' && isNum(i.you.value)).map((i) => ({ label: i.label, you: i.you.value, others: i.competitors.map((c) => ({ name: c.name, host: c.host || '', value: c.value === null || c.value === undefined ? null : c.value })) })).filter((r) => r.others.some((o) => o.value !== null)) : [];
  if (numeric.length) S.splice(2, 0, { id: 'chart', title: 'You against nearby competitors', blocks: [chart('compare', { rows: numeric }, 'Scores of this business and nearby competitors on each measure')] });

  const rec = report.recommendations || { advantages: [], disadvantages: [] };
  S.push({ id: 'strengths', title: 'Competitive strengths and weaknesses', blocks: [
    p('Where this business is ahead'), list(rec.advantages.map((x) => ({ text: x.text, kind: 'verified', refs: x.evidence.map((e) => R.add(e.source, e.collectedAt, e.check)) }))), ...(rec.advantages.length ? [] : [p('None found against the competitors that were read.', 'note')]),
    p('Where it is behind'), list(rec.disadvantages.map((x) => ({ text: x.text, kind: 'verified', refs: x.evidence.map((e) => R.add(e.source, e.collectedAt, e.check)) }))), ...(rec.disadvantages.length ? [] : [p('None found against the competitors that were read.', 'note')]),
  ] });
  const diff = [
    ...rec.disadvantages.map((x) => ({ text: `Close the gap on ${x.measure.toLowerCase()}: the competitors that were read do better, so improving it removes a reason to choose them.`, kind: 'recommendation' })),
    ...rec.advantages.map((x) => ({ text: `Lead with ${x.measure.toLowerCase()} in marketing: this business is ahead of the competitors that were read.`, kind: 'recommendation' })),
  ];
  S.push({ id: 'differentiate', title: 'Opportunities to differentiate', blocks: [diff.length ? list(diff) : p(rec.competitorNote || 'With no comparison, there is nothing to differentiate against yet. Re-run the audit with the business’s town and category so nearby competitors can be found.', 'note')] });
  S.push(marketSection(R, opts.market, 'density'));
  return { S, R };
}

function websiteReport(report, ctx) {
  const R = sourceList();
  const S = [];
  S.push({ id: 'summary', title: 'Summary', blocks: [
    chart('gauge', { value: isNum(report.overall) ? report.overall : null, grade: report.grade || '' }, 'Overall score'),
    p(`${(report.counts && report.counts.fail) || 0} problems and ${(report.counts && report.counts.warn) || 0} improvements were found on ${ctx.host}.`, 'verified'),
    ...(ctx.provisionalNote ? [callout(ctx.provisionalNote)] : []),
    chart('bars', { items: areaBars(report, ['performance', 'visual', 'seo', 'accessibility', 'links', 'structured', 'experience', 'conversion', 'images', 'security']) }, 'Website scores by area'),
  ] });
  const parts = [
    ['performance', 'Website performance', 'Performance (needs a browser run)'], ['visual', 'Mobile experience and layout', 'Mobile and layout checks (need a browser run)'],
    ['seo', 'Search (SEO): technical and on-page', 'Search checks'], ['accessibility', 'Accessibility', 'Accessibility checks'], ['links', 'Broken links', 'Link checks'],
    ['structured', 'Structured data', 'Structured data checks'], ['experience', 'Navigation, trust and structure', 'Navigation checks'], ['conversion', 'Calls to action, contact forms, booking and lead capture', 'Conversion checks'],
    ['images', 'Images and logo', 'Image checks'], ['security', 'Security and trust', 'Security checks'],
  ];
  for (const [id, title, note] of parts) S.push({ id, title, blocks: checkBlocks(R, report, id, note) });
  const shots = ['annotated-desktop-fold.jpg', 'desktop-fold.jpg', 'annotated-mobile-fold.jpg', 'mobile-fold.jpg'].filter((n) => (ctx.images || {})[n]);
  const imgs = [];
  for (const [a, b, label] of [['annotated-desktop-fold.jpg', 'desktop-fold.jpg', 'Desktop, first screen'], ['annotated-mobile-fold.jpg', 'mobile-fold.jpg', 'Phone, first screen']]) {
    const n = shots.includes(a) ? a : shots.includes(b) ? b : null;
    if (n) imgs.push({ t: 'image', name: n, caption: `${label}${n === a ? ' (problems numbered)' : ''}. Taken ${when(report.startedAt)} from ${ctx.url}.` });
  }
  S.push({ id: 'screens', title: 'Desktop and mobile screenshots', blocks: imgs.length ? imgs : [p('No screenshots were taken in this audit (they need a browser run).', 'note')] });
  const recs = [...recsIn(report, 'website', 'seo')].sort((a, b) => priorityRank(b) - priorityRank(a));
  S.push({ id: 'conversion-recs', title: 'Conversion improvement recommendations', blocks: [list(recItems(R, recs.filter((r) => /conversion|lead|call to action|form|booking|contact|trust|navigation/i.test(`${r.area} ${r.title} ${r.action}`)).slice(0, 8))), p('These are suggestions. Whether they lift enquiries depends on the business and cannot be promised.', 'note')] });
  S.push({ id: 'priorities', title: 'Prioritised website improvements', blocks: [recs.length ? table(['#', 'What to do', 'Area', 'Impact', 'Effort', 'Priority', 'Source'], recs.slice(0, 20).map((r, i) => [String(i + 1), `${r.action}${editedNote(r)}`, r.area, r.impact, r.effort, r.priority, `[${R.add(r.evidence[0].source, r.evidence[0].collectedAt, r.evidence[0].check)}]`]), 'Impact, effort and priority are estimates from fixed rules.') : p('Nothing needs fixing.', 'verified')] });
  return { S, R };
}

function opportunityReport(report, ctx, opts = {}) {
  const R = sourceList();
  const od = dataOf(report, 'opportunities');
  const unch = (names) => ((od.email && od.email.unchecked) || []).some((x) => names.includes(String(x).toLowerCase()));
  const rec = report.recommendations || { services: [], sections: {} };
  const area = (id, title, ids, note, extra = []) => ({ id, title, blocks: [...extra, ...ids.flatMap((i) => (cat(report, i) ? [list(findingItems(R, cat(report, i), { only: ['fail', 'warn', 'info'], limit: 8 }))] : [])), recsIn(report, id).length ? list(recItems(R, recsIn(report, id).slice(0, 5))) : p(note, 'note')] });
  const S = [];
  S.push({ id: 'summary', title: 'Summary', blocks: [p(report.summary && report.summary.headline ? report.summary.headline : 'Opportunities from the audit.', 'verified'), p(`${allRecs(report).length} recommendations in ${Object.values(rec.sections).filter((s) => s.items.length).length} areas, ranked by estimated impact against effort.`, 'recommendation')] });
  S.push(area('brand', 'Brand improvement opportunities', ['brand', 'images'], 'No brand problems were found.'));
  S.push({ id: 'video', title: 'Video marketing opportunities', blocks: [
    (od.videoTypes || []).length ? table(['Kind of video', 'Status', 'What the audit saw', 'Suggestion'], od.videoTypes.map((v) => [v.label, { on_site: 'On the site', opportunity: 'Opportunity', not_applicable: 'Not applicable' }[v.status] || v.status, v.evidence || '–', v.recommendation || '–']), 'The status and evidence are verified; the suggestion is a recommendation.') : p('Video types could not be assessed.', 'note'),
    ...(recsIn(report, 'video').length ? [list(recItems(R, recsIn(report, 'video').slice(0, 5)))] : []),
  ] });
  S.push(area('social', 'Social media opportunities', ['social'], 'No social problems were found.'));
  S.push(area('content', 'Content marketing opportunities', ['content'], 'No content problems were found.'));
  S.push({ id: 'email', title: 'Email marketing opportunities', blocks: [
    p(od.newsletter ? 'A newsletter or email signup exists on the site.' : 'No newsletter or email signup was found on the pages read.', 'verified'),
    ...(od.email ? [kv([{ k: 'Mail servers (MX)', v: od.email.mailServers ? 'Found' : unch(['mx', 'mail servers']) ? 'Could not be checked' : 'Not found', state: 'found', refs: [] }, { k: 'SPF', v: od.email.spf ? 'Found' : unch(['spf']) ? 'Could not be checked' : 'Not found', state: 'found', refs: [] }, { k: 'DMARC', v: od.email.dmarc ? 'Found' : unch(['dmarc']) ? 'Could not be checked' : 'Not found', state: 'found', refs: [] }]), callout('These records show how the domain is set up. They say nothing about whether mail reaches an inbox.', 'note')] : []),
    ...(recsIn(report, 'email').length ? [list(recItems(R, recsIn(report, 'email').slice(0, 5)))] : []),
  ] });
  S.push(area('reputation', 'Reputation management opportunities', ['reputation'], 'No reputation problems were found.'));
  const offer = cat(report, 'offerings');
  S.push({ id: 'promotion', title: 'Product and service promotion opportunities', blocks: [offer ? list(findingItems(R, offer, { only: ['fail', 'warn', 'info'], limit: 8 })) : p('Services and offers were not assessed.', 'note'), ...(recsIn(report, 'seo').filter((r) => r.area === (offer || {}).title).length ? [list(recItems(R, recsIn(report, 'seo').filter((r) => r.area === offer.title).slice(0, 4)))] : [])] });
  S.push({ id: 'leads', title: 'Lead generation opportunities', blocks: [(cat(report, 'conversion')) ? list(findingItems(R, cat(report, 'conversion'), { only: ['fail', 'warn', 'info'], limit: 8 })) : p('Lead capture was not assessed.', 'note'), ...(od.leadCapture ? [p(`${od.leadCapture.forms || 0} form${od.leadCapture.forms === 1 ? '' : 's'} and ${od.leadCapture.ctaCount || 0} call${od.leadCapture.ctaCount === 1 ? '' : 's'} to action were found.`, 'verified')] : [])] });
  const services = rec.services.slice(0, 8);
  S.push({ id: 'campaigns', title: 'Recommended marketing campaigns', blocks: [services.length ? list(services.slice(0, 5).map((s) => ({ text: `${s.service}${s.pitch ? `: ${s.pitch}` : ''}`, kind: 'recommendation', refs: [] }))) : p('No campaigns are suggested because no problems were found.', 'note')] });
  S.push({ id: 'services', title: 'Marketing services an agency could offer', blocks: [services.length ? table(['Service', 'Priority', 'What it would cover', 'Findings it rests on'], services.map((s) => [s.service, s.priority, s.pitch || '–', String(s.recommendationIds.length)]), 'Service names are suggestions. Prices are set by you in the sales proposal.') : p('No services are recommended.', 'note')] });
  S.push(marketSection(R, opts.market, 'opportunity'));
  return { S, R };
}

const EFFORT_NOTE = 'Effort is an estimate for planning.';
function planReport(report) {
  const R = sourceList();
  const rec = report.recommendations || { plan90: { days1to30: [], days31to60: [], days61to90: [] }, services: [], sections: {} };
  const byId = new Map(allRecs(report).map((r) => [r.id, r]));
  const planTable = (tasks) => (tasks.length ? table(['Task', 'Area', 'Priority', 'Effort', 'How to measure it'], tasks.map((t) => {
    const r = t.recommendationId ? byId.get(t.recommendationId) : null;
    return [`${t.task}${r ? ` [${R.add(r.evidence[0].source, r.evidence[0].collectedAt, r.evidence[0].check)}]` : ''}`, r ? (rec.sections[r.section] || {}).label || r.section : 'Routine step (not a finding)', t.priority, t.effort, t.indicator || '–'];
  }), EFFORT_NOTE) : p('Nothing is scheduled for this period.', 'note'));
  const split = (tasks, test) => [tasks.filter(test), tasks.filter((t) => !test(t))];
  const isFix = (t) => ['website', 'seo'].includes(t.section);
  const [fix30, camp30] = split(rec.plan90.days1to30, isFix);
  const S = [];
  S.push({ id: 'summary', title: 'How to use this plan', blocks: [p('Most tasks come from a finding in the audit; a few are standing process steps (re-running the audit, reviewing progress, agreeing the next services) and are marked as routine, not as findings. The plan puts the quickest high-impact work first. Priority and effort are estimates. The plan names what to measure but sets no targets, because a target would have to be invented.', 'recommendation'), p(`${rec.plan90.days1to30.length + rec.plan90.days31to60.length + rec.plan90.days61to90.length} tasks over 90 days.`, 'note')] });
  S.push({ id: 'd30', title: 'Days 1 to 30', blocks: [p('Immediate improvements and the highest-priority website fixes'), planTable(fix30), ...(camp30.length ? [p('Initial campaigns and quick wins'), planTable(camp30)] : [])] });
  S.push({ id: 'd60', title: 'Days 31 to 60', blocks: [p('Video, social, lead generation and content work'), planTable(rec.plan90.days31to60)] });
  S.push({ id: 'd90', title: 'Days 61 to 90', blocks: [p('Optimisation, customer acquisition and measuring progress'), planTable(rec.plan90.days61to90)] });
  S.push({ id: 'measure', title: 'Progress measurement', blocks: [list([{ text: 'Re-run the audit at day 30, 60 and 90 and compare the overall score and the count of problems with the first run.', kind: 'recommendation' }, { text: `Starting point: ${isNum(report.overall) ? `${Math.round(report.overall)}/100` : 'not scored'}, ${(report.counts && report.counts.fail) || 0} problems, measured ${when(report.startedAt)}.`, kind: 'verified' }, { text: 'Track the measure named beside each task (for example enquiries from the website form) in the business’s own analytics. This audit cannot read private analytics.', kind: 'recommendation' }])] });
  S.push({ id: 'ongoing', title: 'Recommended ongoing services', blocks: [rec.services.length ? table(['Service', 'Priority', 'What it would cover'], rec.services.slice(0, 6).map((s) => [s.service, s.priority, s.pitch || '–'])) : p('No ongoing services are recommended.', 'note')] });
  return { S, R };
}

function proposalReport(report, ctx, opts) {
  const R = sourceList();
  const rec = report.recommendations || { services: [], sections: {}, plan90: { days1to30: [], days31to60: [], days61to90: [] } };
  // The editor shows the audit's own default proposal until one is saved; the downloads use the same one, so what is on screen is what is downloaded.
  const prop = resolveProposal(report, opts.proposal || null);
  const S = [];
  const top = (report.priorityFixes || []).slice(0, 6);
  S.push({ id: 'summary', title: 'Executive summary', blocks: [
    p(`${ctx.business} asked, or could ask, a simple question: is the website helping the business win customers? We checked ${ctx.url} on ${ctx.date} and scored it ${isNum(report.overall) ? `${Math.round(report.overall)} out of 100` : 'without an overall score'}.`, 'verified'),
    p(report.summary && report.summary.headline ? report.summary.headline : '', 'verified'),
    ...(prop && prop.clientName ? [p(`Prepared for ${prop.clientName}.`, 'note')] : []),
    p('This proposal turns what we found into a plan, a choice of packages and a timeline. Everything listed under “What we found” was measured; everything else is our recommendation.', 'recommendation'),
  ].filter((b) => b.text !== '') });
  S.push({ id: 'problems', title: 'What we found', blocks: [top.length ? table(['Area', 'Problem', 'Impact', 'Source'], top.map((f) => [f.categoryTitle, f.text, f.impact, `[${R.add(f.source || report.finalUrl || report.url, f.collectedAt || report.startedAt, f.categoryTitle)}]`])) : p('No problems needing attention were found.', 'verified')] });
  const chosen = prop ? prop.services.filter((x) => x.included) : [];
  S.push({ id: 'solutions', title: 'Recommended solutions', blocks: [prop && !chosen.length ? p('No services are selected in this proposal yet. Add or include a service in the proposal to list it here.', 'note') : prop && chosen.length ? table(['Service', 'Why', 'Priority'], chosen.slice(0, 12).map((x) => [x.name, x.description || '–', x.custom ? 'Added by you' : (x.priority || '–')]))
    : rec.services.length ? table(['Service', 'Why', 'Priority'], rec.services.slice(0, 8).map((x) => [x.service, x.pitch || '–', x.priority])) : p('No services are recommended.', 'note'), p('Each service is a suggestion based on the findings above.', 'note')] });
  const deliverables = allRecs(report).filter((r) => r.priority !== 'low').slice(0, 8);
  const propDeliverables = chosen.flatMap((x) => x.deliverables.map((d) => ({ text: d, kind: 'recommendation', refs: [] })));
  S.push({ id: 'deliverables', title: 'Proposed deliverables', blocks: [prop && propDeliverables.length ? list(propDeliverables.slice(0, 16)) : deliverables.length ? list(deliverables.map((r) => ({ text: r.action, kind: 'recommendation', refs: [R.add(r.evidence[0].source, r.evidence[0].collectedAt, r.evidence[0].check)] }))) : p('No deliverables are needed.', 'note')] });
  if (prop) S.push(...proposalSections(prop, { p, list, table, callout }));
  else {
    S.push({ id: 'packages', title: 'Service package options', blocks: [table(['Package', 'What is included', 'Price'], [
      ['Starter fix (one-off)', (rec.services.slice(0, 2).map((s) => s.service).join('; ')) || 'The first fixes from the report', '[set by you]'],
      ['Growth (monthly)', [...rec.services.slice(0, 4).map((s) => s.service), 'Monthly re-audit and report'].join('; '), '[set by you]'],
      ['Full service (monthly)', [...rec.services.map((s) => s.service), 'Short video for the home page', 'Monthly call'].join('; '), '[set by you]'],
    ], 'Prices are left blank on purpose. Add yours in the Sales Proposal tab, then download again.')] });
    S.push({ id: 'roi', title: 'Illustrative return on investment', blocks: [callout('No scenario has been entered. Add your client’s visitors, conversion rate, closing rate and sale value in the Sales Proposal tab to see an illustration. Anything shown there is hypothetical, from numbers you type, and is not a promise.', 'note')] });
  }
  S.push({ id: 'timeline', title: 'Implementation timeline', blocks: [prop && prop.timeline.length ? table(['When', 'What happens'], prop.timeline.map((r) => [r.when || '–', r.what || '–'])) : table(['When', 'What happens'], [['Days 1 to 30', rec.plan90.days1to30.slice(0, 4).map((t) => t.task).join(' · ') || 'Re-audit.'], ['Days 31 to 60', rec.plan90.days31to60.slice(0, 4).map((t) => t.task).join(' · ') || '–'], ['Days 61 to 90', rec.plan90.days61to90.slice(0, 4).map((t) => t.task).join(' · ') || '–']]), p('The full task list is in the 90-Day Marketing Action Plan.', 'note')] });
  const ag = ctx.agency || {};
  S.push({ id: 'next', title: 'Next steps', blocks: [list([{ text: 'Review the findings and the plan together.', kind: 'recommendation' }, { text: 'Choose a package and agree the start date.', kind: 'recommendation' }, { text: 'Agree who in the business approves changes.', kind: 'recommendation' }], true), callout(ag.contact ? `Ready to start? ${ag.contact}` : 'Ready to start? Reply to this proposal to book a walkthrough.', 'note'), ...(prop && prop.notes ? [p(prop.notes, 'note')] : [])] });
  return { S, R };
}

const BUILDERS = { audit: businessAudit, competitors: competitorReport, website: websiteReport, opportunities: opportunityReport, plan: planReport, proposal: proposalReport };

/** Branding the person typed: a name, a line of contact, a tagline and an accent colour. Cut to length and checked, never trusted as markup. */
export function cleanAgency(a) {
  const x = a && typeof a === 'object' ? a : {};
  const t = (v, n) => cut(String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' '), n);
  return { name: t(x.name, 80), contact: t(x.contact, 160), tagline: t(x.tagline, 100), accent: hexOf(x.accent) };
}

/**
 * Everything the six reports say. opts: { agency, logo ({ buf, width, height } from the agency-logo store), images ({ 'desktop-fold.jpg': Buffer, ... }), proposal ({ blocks(R) }) }. Returns null for something that is not a finished audit.
 * Reports that cannot be built from this audit are still returned, with a plain note in each section where data is missing.
 */
export function buildReports(report, opts = {}) {
  if (!report || typeof report !== 'object' || !Array.isArray(report.categories)) return null;
  const pr = report.profile || {};
  const nameField = pr.identity && pr.identity.name && pr.identity.name.availability === 'found' ? pr.identity.name.value : null;
  const business = cut(nameField || (report.business && report.business.name) || report.host, 100);
  const brand = ((pr.media || {}).brandColors || {}).value || (report.palette || []).map((x) => x.hex) || [];
  const accent = brand.map(hexOf).filter(Boolean)[0] || null;
  const agency = cleanAgency(opts.agency);
  const missing = Array.isArray(report.missing) ? report.missing : [];
  const ctx = {
    business, host: cut(report.host, 120), url: cut(report.finalUrl || report.url, 300), date: when(report.startedAt) || when(new Date().toISOString()), agency, images: opts.images || {},
    provisionalNote: report.partial ? `${missing.map((x) => cut(x && x.title, 60)).filter(Boolean).join(' and ') || 'Some checks'} could not be measured, so this score covers the other checks only.` : '',
  };
  const reports = REPORTS.map((meta) => {
    const { S, R } = BUILDERS[meta.id](report, ctx, opts);
    // Every verified statement carries at least one source. One that no specific page was named for rests on this audit itself: the audited website, on the day it was read.
    const auditSource = () => R.add(ctx.url, report.startedAt, 'This audit of the website');
    for (const sec of S) for (const b of sec.blocks) {
      if (b.t === 'p' && b.kind === 'verified' && !(b.refs && b.refs.length)) b.refs = [auditSource()];
      if (b.t === 'list') for (const i of b.items) if (i.kind === 'verified' && !i.refs.filter(Boolean).length) i.refs = [auditSource()];
      if (b.t === 'kv') for (const r of b.rows) if (r.state === 'found' && !r.refs.length) r.refs = [auditSource()];
    }
    S.push(sourceSection(R));
    // An empty list or table says nothing; drop it, and drop a section that is left with nothing.
    const keep = (b) => !((b.t === 'list' && !b.items.length) || (b.t === 'table' && !b.rows.length) || (b.t === 'kv' && !b.rows.length));
    return { ...meta, subtitle: meta.about, sections: S.map((x) => ({ ...x, blocks: x.blocks.filter(keep) })).filter((x) => x.blocks.length), sources: R.list };
  });
  return {
    meta: { business, host: ctx.host, url: ctx.url, date: ctx.date, score: isNum(report.overall) ? Math.round(report.overall) : null, grade: report.grade || '', partial: Boolean(report.partial), provisionalNote: ctx.provisionalNote, accent, agency, logo: cleanLogo(opts.logo), brandColors: brand.map(hexOf).filter(Boolean).slice(0, 6) },
    reports,
  };
}

export const PITCH_FOR = (id) => (PITCH[id] || [])[0] || null;
