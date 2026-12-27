// The proposal a person edits for one audit: which services to sell, what each costs, three packages, a timeline and the numbers for the return illustration.
// What is stored is only what the person typed, cleaned; what the audit recommended is worked out again from the audit each time, so it can never go stale or be spoofed.
import { suggestedPackages, suggestedServices, suggestedTimeline } from './catalog.mjs';
import { cleanRoi } from './roi.mjs';

const MAX_SERVICES = 20; const MAX_DELIVERABLES = 8; const MAX_TIMELINE = 12;
const text = (v, n) => { const s = String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s; };
const oneLine = (v, n) => text(String(v == null ? '' : v).replace(/\s+/g, ' '), n);
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
export const PACKAGE_IDS = ['good', 'better', 'best'];

/** A price: a finite number from zero to ten million, kept to cents, or null when empty or not a number. */
export function cleanPrice(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v !== 'number' && typeof v !== 'string') return null;
  const c = typeof v === 'number' ? v : String(v).replace(/[, $€£]/g, '');
  if (c === '') return null;
  const n = Number(c);
  return Number.isFinite(n) && n >= 0 && n <= 1e7 ? Math.round(n * 100) / 100 : null;
}
const lines = (v, max, n) => {
  const arr = Array.isArray(v) ? v : String(v == null ? '' : v).split(/\r?\n/);
  return arr.map((x) => oneLine(x, n)).filter(Boolean).slice(0, max);
};

/** The proposal as it will be stored, from whatever the browser sent. Unknown fields are dropped; nothing is trusted as markup. */
export function cleanProposal(input) {
  const x = input && typeof input === 'object' ? input : {};
  const seen = new Set();
  const services = (Array.isArray(x.services) ? x.services : []).slice(0, MAX_SERVICES).map((s) => {
    const name = oneLine(s && s.name, 80); if (!name) return null;
    let id = /^[a-z0-9-]{1,40}$/.test(String(s.id || '')) ? s.id : slug(name) || 'service';
    const base = id; let n = 2; while (seen.has(id)) id = `${base.slice(0, 36)}-${n++}`; seen.add(id);
    return { id, name, description: oneLine(s.description, 400), deliverables: lines(s.deliverables, MAX_DELIVERABLES, 160), billing: s.billing === 'monthly' ? 'monthly' : 'one-time', price: cleanPrice(s.price), included: s.included !== false, custom: s.custom === true };
  }).filter(Boolean);
  const byId = new Map((Array.isArray(x.packages) ? x.packages : []).map((p) => [p && p.id, p]));
  const packages = PACKAGE_IDS.map((id) => {
    const p = byId.get(id) || {};
    return { id, name: oneLine(p.name, 40) || id[0].toUpperCase() + id.slice(1), summary: oneLine(p.summary, 200), serviceIds: [...new Set((Array.isArray(p.serviceIds) ? p.serviceIds : []).filter((i) => seen.has(i)))], extras: lines(p.extras, MAX_DELIVERABLES, 160) };
  });
  const timeline = (Array.isArray(x.timeline) ? x.timeline : []).slice(0, MAX_TIMELINE).map((r) => ({ when: oneLine(r && r.when, 40), what: oneLine(r && r.what, 300) })).filter((r) => r.when || r.what);
  return { version: 1, clientName: oneLine(x.clientName, 100), services, packages, timeline, roi: cleanRoi(x.roi), notes: text(x.notes, 1000) };
}

/** What to show when nothing has been saved yet: the audit's own recommendations as services and packages, with every price empty. */
export function defaultProposal(report) {
  const services = suggestedServices(report);
  return { version: 1, clientName: '', services, packages: suggestedPackages(services), timeline: suggestedTimeline(report), roi: cleanRoi({}), notes: '' };
}

/** The saved proposal if there is one, otherwise the defaults. Always returns a complete, clean proposal. */
export function resolveProposal(report, saved) {
  if (!saved || typeof saved !== 'object') return defaultProposal(report);
  const p = cleanProposal(saved);
  if (!p.timeline.length) p.timeline = suggestedTimeline(report);
  return p;
}

/** What each package costs: the one-off and monthly parts, and how many included services have no price yet (a missing price is never counted as zero). */
export function packageTotals(proposal) {
  const svc = new Map(proposal.services.map((s) => [s.id, s]));
  return proposal.packages.map((pk) => {
    const list = pk.serviceIds.map((i) => svc.get(i)).filter((s) => s && s.included);
    const sum = (billing) => Math.round(list.filter((s) => s.billing === billing && s.price !== null).reduce((a, s) => a + s.price, 0) * 100) / 100;
    return { id: pk.id, name: pk.name, services: list, oneTime: sum('one-time'), monthly: sum('monthly'), unpriced: list.filter((s) => s.price === null).length, unpricedOneTime: list.filter((s) => s.billing === 'one-time' && s.price === null).length, unpricedMonthly: list.filter((s) => s.billing === 'monthly' && s.price === null).length, oneTimeCount: list.filter((s) => s.billing === 'one-time').length, monthlyCount: list.filter((s) => s.billing === 'monthly').length, count: list.length, extras: pk.extras };
  });
}
