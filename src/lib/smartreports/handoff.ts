// What the SmartReports service (a separate program on its own origin, framed in the SmartReports tab) may hand to the studios in this app.
//
// The boundary is a window message and nothing else: the framed page posts a small text-only record, this file decides whether to believe it, and every field is
// validated, capped and cleaned HERE (the sender is not trusted: it is a different origin and renders text from websites strangers wrote). Nothing in this file makes a
// request, creates anything, publishes or sends: the studios open with the business filled in and the person decides what happens next. Pictures and files never
// travel (they stay behind the service's sign-in); only https addresses are kept.
import { BRIEFING_SOURCES, industryIdFor, type BriefingFact, type PracticeBriefing } from '../smartsales/briefing';

export const HELLO_TYPE = 'smartreports:hello';
export const HOST_TYPE = 'smartreports:host';
export const HANDOFF_TYPE = 'smartreports:handoff';
export const HANDOFF_VERSION = 1;
export const HANDOFF_ACTIONS = ['practice', 'thumbnail', 'video-page', 'personalize', 'outreach'] as const;
export type HandoffAction = (typeof HANDOFF_ACTIONS)[number];
/** Largest message accepted, in characters of JSON. The service's record is well under half of this. */
export const MAX_MESSAGE_CHARS = 24_000;
export const HANDOFF_SLOT = 'smartreports.handoff.v1';

export interface HandoffFact { text: string; provenance: 'discovered'; from: 'website'; source: string; collectedAt: string }
export interface HandoffFinding { id: string; title: string; action: string; impact: string; effort: string; priority: string; service: string; evidence: Array<{ text: string; source: string; collectedAt: string }> }
export interface HandoffPackage { name: string; items: string[]; unpriced: number; oneTime: number | null; monthly: number | null }
export interface HandoffPayload {
  business: { name: string; website: string; industry: string; place: string; category: string; email: string };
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
// An apostrophe is legal in the local part (o'brien@…) and the producer keeps it; the domain still refuses it. Addresses are only ever shown as text, never as markup.
const email = (v: unknown): string => { const t = text(v, 100); return /^[^\s@<>"()]+@[^\s@<>"'()]+\.[^\s@<>"'()]{2,}$/.test(t) ? t.toLowerCase() : ''; };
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
    business: { name, website: https(b.website), industry: text(b.industry, 80), place: text(b.place, 160), category: text(b.category, 80), email: email(b.email) },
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
  // SmartSales practice reads industryId (not category) to pick the industry; without it every audit would start on the first industry. Same mapping the other briefing adapters use,
  // and no industryId when the category matches nothing (the practice page then keeps its own default).
  const industryId = industryIdFor(p.business.category);
  return {
    v: 1, source: 'smartreports', businessName: p.business.name,
    ...(p.business.category ? { category: p.business.category } : {}), ...(industryId ? { industryId } : {}), ...(p.business.website ? { website: p.business.website } : {}),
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

/** The client form the Personalization modal starts from (the fields of its own ClientProfile that the audit can fill). */
export interface ClientDraft {
  audience: 'customer'; businessName: string; name: string; industry: string; location: string; productService: string; offer: string; callToAction: string; ctaHeadline: string; website: string;
  brandColors?: { primary: string; accent?: string };
}
/** A prompt-only source for the Personalization modal (no picture or video). */
export interface PromptOnlySource {
  sourceType: 'studio-project'; id: string; title: string; mediaType: 'prompt-only'; sourceMedia: null; poster: null; shortPrompt: string; fullPrompt: string; originalPrompt: string;
  sourceMetadata: { originStudio: 'smartreports' };
}
/** What the Personalization modal's client form starts from. Only what the audit read on the website: no phone, email or invented line. The speech lines in the modal
 *  (its call-to-action and headline) come from the website's own published call to action and offer, never from text written here. */
export function clientFromHandoff(p: HandoffPayload): ClientDraft {
  const cta = p.ctas[0]?.text || '';
  const colors = p.brand.colors;
  return {
    audience: 'customer', businessName: p.business.name, name: p.business.name,
    industry: p.business.industry || p.business.category, location: p.business.place,
    productService: p.services.slice(0, 4).join(', ').slice(0, 200),
    offer: p.offers[0] || '', callToAction: cta, ctaHeadline: p.offers[0] ? p.offers[0].slice(0, 80) : '',
    website: p.business.website,
    ...(colors[0] ? { brandColors: { primary: colors[0], ...(colors[1] ? { accent: colors[1] } : {}) } } : {}),
  };
}

/** The Personalization modal's source for a business with no picture or video yet: the modal opens on its first guided step with the client form filled in, and
 *  the person adds media themselves. */
export function personalizeSourceFromHandoff(p: HandoffPayload): PromptOnlySource {
  const prompt = `Personalize a video for ${p.business.name}${p.business.website ? ` (${p.business.website})` : ''}. Details come from a SmartReports audit; check them before you use them.`;
  let host = ''; try { host = new URL(p.business.website).hostname.replace(/^www\./, ''); } catch { /* none */ }
  return {
    sourceType: 'studio-project', id: `smartreports:${host || text(p.business.name, 40).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    title: `Personalize for ${p.business.name}`.slice(0, 80), mediaType: 'prompt-only', sourceMedia: null, poster: null,
    shortPrompt: prompt, fullPrompt: prompt, originalPrompt: prompt, sourceMetadata: { originStudio: 'smartreports' },
  };
}

// ---- Video Outreach -------------------------------------------------------------------------------------------------------------------------------------------
// The audited business is a PROSPECT, not the sender, so it goes into the campaign draft as a contact, in the shape Lead Finder leads already use (business email,
// name as company, website, address). A contact needs an email to be reachable, and the audit only has one when the website published it; without one nothing is added.
export const OUTREACH_DRAFT_KEY = 'outreach-draft-v1';   // the key both Video Outreach apps keep their campaign draft under (same browser origin as this app)
export const OUTREACH_MAX_CONTACTS = 500;
export interface ProspectContact { id: string; firstName: ''; lastName: ''; email: string; company: string; jobTitle: ''; website: string; address: string; backgroundImage: ''; linkedin: '' }
export type ProspectResult = { ok: true; status: 'added' | 'exists'; contacts: number } | { ok: false; reason: 'no-email' | 'campaign' | 'full' | 'storage' | 'busy' };

export function prospectFromHandoff(p: HandoffPayload, id = `c${Math.floor(Math.random() * 2 ** 40).toString(36)}`): ProspectContact | null {
  if (!p.business.email) return null;
  return { id, firstName: '', lastName: '', email: p.business.email, company: p.business.name.slice(0, 120), jobTitle: '', website: p.business.website, address: p.business.place.slice(0, 200), backgroundImage: '', linkedin: '' };
}

/** Adds the audited business to the campaign draft as a prospect. Never touches a campaign that has already been generated, never duplicates an email, never sends, and
 *  leaves the rest of the draft exactly as it is. */
export function addProspectToDraft(p: HandoffPayload, store: Pick<Storage, 'getItem' | 'setItem'> | null = storage2()): ProspectResult {
  const contact = prospectFromHandoff(p);
  if (!contact) return { ok: false, reason: 'no-email' };
  if (!store) return { ok: false, reason: 'storage' };
  let draft: Record<string, unknown>;
  try { const raw = JSON.parse(store.getItem(OUTREACH_DRAFT_KEY) || 'null'); draft = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : { version: 1 }; } catch { draft = { version: 1 }; }
  if (draft.campaign) return { ok: false, reason: 'campaign' };
  const contacts = Array.isArray(draft.contacts) ? (draft.contacts as Array<Record<string, unknown>>) : [];
  if (contacts.some((c) => String(c?.email || '').trim().toLowerCase() === contact.email)) return { ok: true, status: 'exists', contacts: contacts.length };
  if (contacts.length >= OUTREACH_MAX_CONTACTS) return { ok: false, reason: 'full' };
  try { store.setItem(OUTREACH_DRAFT_KEY, JSON.stringify({ ...draft, contacts: [...contacts, contact] })); } catch { return { ok: false, reason: 'storage' }; }
  return { ok: true, status: 'added', contacts: contacts.length + 1 };
}
const storage2 = (): Storage | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

/** The Web Lock and channel name Video Outreach's own tab guard uses (apps/video-outreach/src/lib/outreach/tabGuard.js). One tab edits the draft at a time. */
export const OUTREACH_LOCK = 'smartvideo-outreach-draft';
type LockApi = { request: (name: string, opts: { ifAvailable: boolean }, cb: (lock: unknown) => unknown) => Promise<unknown> };
const lockApi = (): LockApi | null => { try { const l = (globalThis as { navigator?: { locks?: LockApi } }).navigator?.locks; return l && typeof l.request === 'function' ? l : null; } catch { return null; } };

/**
 * The same write, made the way Video Outreach expects. Its draft is one storage key that the tab holding the Web Lock keeps in memory and rewrites on every save, so a write
 * made behind that tab's back would be silently overwritten while we reported success. So: take the lock only if nobody holds it (ifAvailable). If another tab is editing the
 * campaign, add nothing and say so (`busy`). After a successful write, tell any waiting Video Outreach tab on its own channel so it reloads the draft. Without Web Locks the
 * studio itself does not block either, so the plain write stands, followed by the same notice.
 */
export async function addProspectToDraftLocked(
  p: HandoffPayload, store: Pick<Storage, 'getItem' | 'setItem'> | null = storage2(), locks: LockApi | null = lockApi(), Channel: typeof BroadcastChannel | undefined = (globalThis as { BroadcastChannel?: typeof BroadcastChannel }).BroadcastChannel,
): Promise<ProspectResult> {
  let out: ProspectResult | null;
  if (!locks) out = addProspectToDraft(p, store);
  else {
    try { out = (await locks.request(OUTREACH_LOCK, { ifAvailable: true }, (lock) => (lock ? addProspectToDraft(p, store) : null))) as ProspectResult | null; } catch { return { ok: false, reason: 'storage' }; }
    if (out === null) return { ok: false, reason: 'busy' };
  }
  if (out.ok && out.status === 'added' && Channel) { try { const c = new Channel(OUTREACH_LOCK); c.postMessage({ type: 'saved', from: 'smartreports' }); c.close(); } catch { /* the draft is saved either way */ } }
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
/** A website to audit: http or https (an http-only site is exactly what the audit exists to flag, and the address is only data for the audit form, never a link this app opens),
 *  but never one that carries a user name or password, which would travel in the address and end up in logs. Returns '' when unusable. */
export function auditWebsite(v: unknown): string {
  const t = String(v || '').trim();
  if (!/^https?:\/\/\S{1,2040}$/i.test(t)) return '';
  try { const u = new URL(t); return u.username || u.password ? '' : t; } catch { return ''; }
}
export function smartreportsAuditHref(b: { website?: unknown; name?: unknown; place?: unknown }): string | null {
  const website = auditWebsite(b.website);
  if (!website) return null;
  const q = new URLSearchParams({ website });
  const name = text(b.name, 80); if (name) q.set('name', name);
  const place = text(b.place, 100); if (place) q.set('place', place);
  return `${SMARTREPORTS_ROUTE}?${q}`;
}
/** The sign-in address with the business appended (`audit`, `name`, `place`), so the service lands on the free audit with the form filled in. Unchanged when the link carries no usable website. */
export function withAuditParams(frameUrl: string, search: string): string {
  const p = new URLSearchParams(search);
  const website = auditWebsite(p.get('website'));
  if (!website) return frameUrl;
  try {
    const u = new URL(frameUrl);
    u.searchParams.set('audit', website);
    const name = text(p.get('name'), 80); if (name) u.searchParams.set('name', name);
    const place = text(p.get('place'), 100); if (place) u.searchParams.set('place', place);
    return u.href;
  } catch { return frameUrl; }
}
