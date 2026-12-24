// What the SmartReports service (a separate program on its own origin, framed in the SmartReports tab) may hand to the studios in this app.
//
// The boundary is a window message and nothing else: the framed page posts a small text-only record, this file decides whether to believe it, and every field is
// validated, capped and cleaned HERE (the sender is not trusted: it is a different origin and renders text from websites strangers wrote). Nothing in this file makes a
// request, creates anything, publishes or sends: the studios open with the business filled in and the person decides what happens next. Pictures and files never
// travel (they stay behind the service's sign-in); only https addresses are kept.
import { BRIEFING_SOURCES, type BriefingFact, type PracticeBriefing } from '../smartsales/briefing';

export const HELLO_TYPE = 'smartreports:hello';
export const HOST_TYPE = 'smartreports:host';
export const HANDOFF_TYPE = 'smartreports:handoff';
export const HANDOFF_VERSION = 1;
export const HANDOFF_ACTIONS = ['practice', 'thumbnail', 'video-page'] as const;
export type HandoffAction = (typeof HANDOFF_ACTIONS)[number];
/** Largest message accepted, in characters of JSON. The service's record is well under half of this. */
export const MAX_MESSAGE_CHARS = 24_000;
export const HANDOFF_SLOT = 'smartreports.handoff.v1';

export interface HandoffFact { text: string; provenance: 'discovered'; from: 'website'; source: string; collectedAt: string }
export interface HandoffFinding { id: string; title: string; action: string; impact: string; effort: string; priority: string; service: string; evidence: Array<{ text: string; source: string; collectedAt: string }> }
export interface HandoffPackage { name: string; items: string[]; unpriced: number; oneTime: number | null; monthly: number | null }
export interface HandoffPayload {
  business: { name: string; website: string; industry: string; place: string; category: string };
  facts: HandoffFact[];
  brand: { colors: string[]; logoUrl: string };
  services: string[]; offers: string[];
  ctas: Array<{ text: string; url: string; intent: string }>;
  findings: HandoffFinding[];
  proposal: { saved: boolean; packages: HandoffPackage[] };
  reportId: string; createdAt: string;
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/g;
const text = (v: unknown, n: number): string => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');
const https = (v: unknown): string => {
  try { const u = new URL(String(v)); return u.protocol === 'https:' && !u.username && !u.password ? u.href.slice(0, 300) : ''; } catch { return ''; }
};
const hex = (v: unknown): string => (typeof v === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) ? v.toLowerCase() : '');
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const level = (v: unknown): string => (v === 'high' || v === 'medium' || v === 'low' ? v : 'medium');
const money = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e7 ? Math.round(v * 100) / 100 : null);

/** The payload with only known keys, capped lengths, https-only addresses and no control characters. Returns null when there is no business name to hand over. */
export function sanitizePayload(raw: unknown): HandoffPayload | null {
  const r = rec(raw);
  const b = rec(r.business);
  const name = text(b.name, 160);
  if (!name) return null;
  const evidence = (v: unknown) => arr(v).slice(0, 1).map((e) => ({ text: text(rec(e).text, 160), source: https(rec(e).source), collectedAt: text(rec(e).collectedAt, 40) }));
  const proposal = rec(r.proposal);
  return {
    business: { name, website: https(b.website), industry: text(b.industry, 80), place: text(b.place, 160), category: text(b.category, 80) },
    facts: arr(r.facts).slice(0, 12).map(rec).map((f) => ({ text: text(f.text, 200), provenance: 'discovered' as const, from: 'website' as const, source: https(f.source), collectedAt: text(f.collectedAt, 40) })).filter((f) => f.text),
    brand: { colors: arr(rec(r.brand).colors).slice(0, 4).map(hex).filter(Boolean), logoUrl: https(rec(r.brand).logoUrl) },
    services: arr(r.services).slice(0, 8).map((x) => text(x, 80)).filter(Boolean),
    offers: arr(r.offers).slice(0, 4).map((x) => text(x, 120)).filter(Boolean),
    ctas: arr(r.ctas).slice(0, 4).map(rec).map((c) => ({ text: text(c.text, 80), url: https(c.url), intent: text(c.intent, 20) })).filter((c) => c.text),
    findings: arr(r.findings).slice(0, 5).map(rec).map((f) => ({
      id: text(f.id, 40), title: text(f.title, 120), action: text(f.action, 200), impact: level(f.impact), effort: level(f.effort), priority: level(f.priority), service: text(f.service, 80), evidence: evidence(f.evidence),
    })).filter((f) => f.title),
    proposal: {
      saved: proposal.saved === true,
      packages: arr(proposal.packages).slice(0, 3).map(rec).map((p) => ({
        name: text(p.name, 40), items: arr(p.items).slice(0, 8).map((x) => text(x, 80)).filter(Boolean),
        unpriced: typeof p.unpriced === 'number' && p.unpriced >= 0 && p.unpriced <= 50 ? Math.floor(p.unpriced) : 0, oneTime: money(p.oneTime), monthly: money(p.monthly),
      })).filter((p) => p.name),
    },
    reportId: text(r.reportId, 40), createdAt: text(r.createdAt, 40),
  };
}

/** A window message → `{ action, payload }`, or null for anything that is not a well-formed version 1 handoff for an action this app offers. Origin and source are checked by the caller. */
export function parseHandoff(data: unknown, offered: readonly HandoffAction[] = HANDOFF_ACTIONS): { action: HandoffAction; payload: HandoffPayload } | null {
  const d = rec(data);
  if (d.type !== HANDOFF_TYPE || d.v !== HANDOFF_VERSION) return null;
  if (typeof d.action !== 'string' || !(HANDOFF_ACTIONS as readonly string[]).includes(d.action) || !offered.includes(d.action as HandoffAction)) return null;
  let size = 0;
  try { size = JSON.stringify(d).length; } catch { return null; }
  if (size > MAX_MESSAGE_CHARS) return null;
  const payload = sanitizePayload(d.payload);
  return payload ? { action: d.action as HandoffAction, payload } : null;
}

/** True for the "hello" a framed SmartReports page sends to learn which actions this app offers. Carries no data. */
export const isHello = (data: unknown): boolean => rec(data).type === HELLO_TYPE && rec(data).v === HANDOFF_VERSION;
/** The answer to a hello. */
export const hostMessage = (actions: readonly HandoffAction[]) => ({ type: HOST_TYPE, v: HANDOFF_VERSION, actions: [...actions] });

const fact = (t: string, provenance: BriefingFact['provenance'], from?: BriefingFact['from']): BriefingFact => ({ text: t, provenance, ...(from ? { from } : {}) });

/** The SmartSales practice briefing: what the audit read on the website is `discovered`; what it only recommends is `assumed`, so the practice call can test it. */
export function briefingFromHandoff(p: HandoffPayload, now: () => string = () => new Date().toISOString()): PracticeBriefing | null {
  if (!p.business.name || !BRIEFING_SOURCES.includes('smartreports')) return null;
  const facts: BriefingFact[] = [
    ...p.facts.map((f) => fact(f.text, 'discovered', 'website')),
    ...p.findings.slice(0, 3).map((f) => fact(`Audit recommendation to test: ${f.action || f.title}`, 'assumed')),
  ].slice(0, 12);
  return {
    v: 1, source: 'smartreports', businessName: p.business.name,
    ...(p.business.category ? { category: p.business.category } : {}), ...(p.business.website ? { website: p.business.website } : {}),
    facts, at: now(),
  };
}

/** The values the thumbnail designer's personalize tab starts from (its own ThumbData names). Only what the audit read; nothing is invented. */
export function thumbDataFromHandoff(p: HandoffPayload): Record<string, string> {
  const out: Record<string, string> = { businessName: p.business.name };
  if (p.business.website) { out.website = p.business.website; try { out.domain = new URL(p.business.website).hostname.replace(/^www\./, ''); } catch { /* keep website only */ } }
  if (p.business.industry) out.industry = p.business.industry;
  if (p.business.place) out.location = p.business.place;
  if (p.brand.colors[0]) out.brandColor = p.brand.colors[0];
  if (p.brand.colors[1]) out.accentColor = p.brand.colors[1];
  if (p.brand.logoUrl) out.logoUrl = p.brand.logoUrl;
  if (p.offers[0]) out.offer = p.offers[0];
  return out;
}

const storage = (): Storage | null => { try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; } };
/** One slot, for the studio that opens next (it reads and clears it once). Session storage, so it never outlives the tab. */
export function saveHandoffSlot(p: HandoffPayload, action: HandoffAction): boolean {
  const s = storage(); if (!s) return false;
  try { s.setItem(HANDOFF_SLOT, JSON.stringify({ action, payload: p })); return true; } catch { return false; }
}
/** Reads the slot without clearing it (safe inside a state initialiser that React may call twice). */
export function peekHandoffSlot(action: HandoffAction): HandoffPayload | null {
  const s = storage(); if (!s) return null;
  try { const j = rec(JSON.parse(s.getItem(HANDOFF_SLOT) || 'null')); return j.action === action ? sanitizePayload(j.payload) : null; } catch { return null; }
}
export function clearHandoffSlot(action: HandoffAction): void {
  const s = storage(); if (!s) return;
  try { const j = rec(JSON.parse(s.getItem(HANDOFF_SLOT) || 'null')); if (j.action === action) s.removeItem(HANDOFF_SLOT); } catch { /* ignore */ }
}
export function takeHandoffSlot(action: HandoffAction): HandoffPayload | null {
  const s = storage(); if (!s) return null;
  try {
    const raw = s.getItem(HANDOFF_SLOT); if (!raw) return null;
    const j = rec(JSON.parse(raw));
    if (j.action !== action) return null;           // a slot for another studio stays where it is
    s.removeItem(HANDOFF_SLOT);
    return sanitizePayload(j.payload);              // read back through the same cleaning
  } catch { return null; }
}

// ---- The other direction: a studio (Lead Finder) sends a person to the SmartReports audit with a business filled in -----------------------------------------------
export const SMARTREPORTS_ROUTE = '/studio/smartreports';
/** `/studio/smartreports?website=…&name=…&place=…` for a business a studio already holds. Only the website is needed; nothing here starts an audit. */
export function smartreportsAuditHref(b: { website?: unknown; name?: unknown; place?: unknown }): string | null {
  const website = /^https?:\/\/\S+$/i.test(String(b.website || '').trim()) ? String(b.website).trim().slice(0, 2000) : '';
  if (!website) return null;
  const q = new URLSearchParams({ website });
  const name = text(b.name, 80); if (name) q.set('name', name);
  const place = text(b.place, 100); if (place) q.set('place', place);
  return `${SMARTREPORTS_ROUTE}?${q}`;
}
/** The sign-in address with the business appended (`audit`, `name`, `place`), so the service lands on the free audit with the form filled in. Unchanged when the link carries no usable website. */
export function withAuditParams(frameUrl: string, search: string): string {
  const p = new URLSearchParams(search);
  const website = String(p.get('website') || '').trim();
  if (!/^https?:\/\/\S{1,2040}$/i.test(website)) return frameUrl;
  try {
    const u = new URL(frameUrl);
    u.searchParams.set('audit', website);
    const name = text(p.get('name'), 80); if (name) u.searchParams.set('name', name);
    const place = text(p.get('place'), 100); if (place) u.searchParams.set('place', place);
    return u.href;
  } catch { return frameUrl; }
}
