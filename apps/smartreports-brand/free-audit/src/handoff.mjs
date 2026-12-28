// What a finished audit hands to the SmartVideo studios around it (thumbnail designer, Video Pages, SmartSales practice), as one small, text-only record.
// Nothing here sends anything: the page posts it to the window that framed it, and only to an origin the operator listed in frameAncestors. The record is
// built on the pod from the saved audit (never from what the browser claims), capped, and carries where and when each fact was read, so the studio on the
// other side can tell what was discovered from what is only a recommendation. No keys, no files and no pictures travel: pictures stay behind the pod's sign-in.
import { packageTotals, resolveProposal } from './proposal/proposal.mjs';

export const HANDOFF_VERSION = 1;
export const ACTIONS = ['practice', 'thumbnail', 'video-page', 'personalize', 'outreach'];
const FACT_MAX = 200; const MAX_FACTS = 12;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/g;
const txt = (v, n) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');
const https = (v) => { try { const u = new URL(String(v)); return u.protocol === 'https:' && !u.username && !u.password ? u.href.slice(0, 300) : ''; } catch { return ''; } };
const hex = (v) => (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(v)) ? String(v).toLowerCase() : '');
const val = (field) => (field && field.availability === 'found' ? field.value : null);

/** The https origins in a CSP frame-ancestors value ("'self' https://a.test https://b.test" -> ["https://a.test","https://b.test"]). Wildcards and other schemes are dropped. */
export function hostOriginsFrom(frameAncestors) {
  const out = [];
  for (const tok of String(frameAncestors || '').split(/\s+/)) {
    const t = tok.replace(/\/$/, '');
    if (!/^https:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(t)) continue;
    try { const o = new URL(t).origin; if (!out.includes(o)) out.push(o); } catch { /* skip */ }
  }
  return out.slice(0, 8);
}

/** The record for one finished audit. `proposal` is whatever the person saved (prices are theirs; an empty price stays empty). */
export function buildHandoff(report, savedProposal = null, { now = () => new Date().toISOString(), reportId = '' } = {}) {
  const p = report && report.profile ? report.profile : {};
  const id = p.identity || {};
  const name = txt(val(id.name) || (report && report.business && report.business.name) || (report && report.host) || '', 160);
  const website = https(report && (report.finalUrl || report.url)) || '';
  const locations = val(p.locations) || [];
  const emails = val((p.contact || {}).emails) || [];
  const email = emails.map((x) => txt(x, 100)).find((x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)) || '';
  const place = txt((locations[0] && locations[0].address) || (p.input && p.input.place) || '', 160);
  const industry = txt(val(id.industry) || (p.input && p.input.industry) || '', 80);
  const media = p.media || {};
  const marketing = p.marketing || {};
  const offers = (val((p.offerings || {}).offers) || []).map((x) => txt(typeof x === 'string' ? x : x && x.text, 120)).filter(Boolean).slice(0, 4);
  const services = (val((p.offerings || {}).services) || []).map((x) => txt(typeof x === 'string' ? x : x && x.name, 80)).filter(Boolean).slice(0, 8);
  const at = (f) => txt(f && f.collectedAt, 40);
  const src = (f) => https(f && f.source) || '';
  const facts = [];
  const add = (text, f) => { if (text && !(f && f.source === 'entered by you') && facts.length < MAX_FACTS) facts.push({ text: txt(text, FACT_MAX), provenance: 'discovered', from: 'website', source: src(f), collectedAt: at(f) }); };
  add(id.industry && val(id.industry) && `Describes itself as: ${txt(val(id.industry), 80)}`, id.industry);
  add(services.length && `Services on its website: ${services.slice(0, 4).join(', ')}`, (p.offerings || {}).services);
  add(offers.length && `Current offers published: ${offers.slice(0, 2).join('; ')}`, (p.offerings || {}).offers);
  add(val(id.description) && `About text: ${txt(val(id.description), 160)}`, id.description);
  add(Array.isArray(val(marketing.testimonials)) && val(marketing.testimonials).length && `Shows ${val(marketing.testimonials).length} customer testimonial(s)`, marketing.testimonials);
  add(Array.isArray(val(marketing.bookingLinks)) && val(marketing.bookingLinks).length && 'Offers online booking', marketing.bookingLinks);
  // The profile stores found videos as { embeds, files, kinds }, not a list.
  const vids = val(marketing.videos);
  const vidCount = vids && typeof vids === 'object' ? (Number(vids.embeds) || 0) + (Number(vids.files) || 0) : Array.isArray(vids) ? vids.length : 0;
  add(vidCount ? `${vidCount} video(s) found on its website` : (marketing.videos && marketing.videos.availability === 'not_found' ? 'No video was found on the pages read' : ''), marketing.videos);
  const colors = (val(media.brandColors) || []).map(hex).filter(Boolean).slice(0, 4);
  const rec = report && report.recommendations;
  const findings = rec ? Object.values(rec.sections || {}).flatMap((s) => s.items).sort((a, b) => ({ high: 3, medium: 2, low: 1 }[b.priority] - { high: 3, medium: 2, low: 1 }[a.priority])).slice(0, 5)
    .map((x) => ({ id: txt(x.id, 40), title: txt(x.title, 120), action: txt(x.action, 200), impact: x.impact, effort: x.effort, priority: x.priority, service: txt(x.service, 80),
      evidence: (x.evidence || []).slice(0, 1).map((e) => ({ text: txt(e.text, 160), source: https(e.source), collectedAt: txt(e.collectedAt, 40) })) })) : [];
  const prop = resolveProposal(report || {}, savedProposal);
  // Only a proposal the person saved is handed over, and only prices they typed: a package with an unpriced service says so (unpriced > 0) and its price stays null.
  const packages = savedProposal ? packageTotals(prop).slice(0, 3).map((pk) => ({
    name: txt(pk.name, 40), items: pk.services.slice(0, 8).map((x) => txt(x.name, 80)), unpriced: pk.unpriced,
    oneTime: pk.unpricedOneTime === 0 ? pk.oneTime : null, monthly: pk.unpricedMonthly === 0 ? pk.monthly : null, // a subtotal of the priced services is not the package price
  })) : [];
  const out = {
    business: { name, website, industry, place, category: industry, email },
    facts, brand: { colors, logoUrl: https(val(media.logo)), tagline: '' }, services, offers,
    ctas: (val(marketing.callsToAction) || []).slice(0, 4).map((c) => ({ text: txt(c && (c.text || c), 80), url: https(c && c.url), intent: txt(c && c.intent, 20) })).filter((c) => c.text),
    findings, proposal: { saved: Boolean(savedProposal), packages },
    reportId: txt(reportId, 40), createdAt: now(),
  };
  return out;
}
