// @vitest-environment jsdom
// Task 07, host side: the window message from the framed SmartReports service is NOT trusted. Every field is validated, capped and cleaned here, and only https
// addresses survive. Nothing in the module creates, publishes or sends anything.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HANDOFF_ACTIONS, HANDOFF_SLOT, MAX_MESSAGE_CHARS, briefingFromHandoff, clearHandoffSlot, hostMessage, isHello, parseHandoff, peekHandoffSlot, sanitizePayload,
  saveHandoffSlot, smartreportsAuditHref, takeHandoffSlot, thumbDataFromHandoff, withAuditParams,
} from '../handoff';
import { sanitizeBriefing } from '../../smartsales/briefing';

// This repo's test setup replaces sessionStorage with a no-op mock; the one-slot hand-over needs a real one.
const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => (m.has(k) ? m.get(k)! : null), setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); }, clear: () => m.clear(), key: (i: number) => Array.from(m.keys())[i] ?? null, get length() { return m.size; } }; };
beforeEach(() => { vi.stubGlobal('sessionStorage', memory()); });
afterEach(() => { vi.unstubAllGlobals(); });

const payload = () => ({
  business: { name: 'Acme Plumbing', website: 'https://acme.example/', industry: 'Plumber', place: 'Austin, TX', category: 'Plumber' },
  facts: [{ text: 'Describes itself as: Plumber', provenance: 'discovered', from: 'website', source: 'https://acme.example/', collectedAt: '2026-06-01T12:00:00.000Z' }],
  brand: { colors: ['#0057B8', '#fff', 'red'], logoUrl: 'https://acme.example/logo.png' },
  services: ['Drain cleaning'], offers: ['Free quote'], ctas: [{ text: 'Call now', url: 'https://acme.example/call', intent: 'call' }],
  findings: [{ id: 'seo-1', title: 'Pages share one title', action: 'Write a unique title for each page.', impact: 'high', effort: 'low', priority: 'high', service: 'Local SEO tune-up', evidence: [{ text: 'Two pages share a title', source: 'https://acme.example/', collectedAt: '2026-06-01T12:00:00.000Z' }] }],
  proposal: { saved: true, packages: [{ name: 'Good', items: ['Local SEO tune-up'], unpriced: 0, oneTime: 1500, monthly: null }] },
  reportId: 'a'.repeat(32), createdAt: '2026-06-01T12:00:00.000Z',
});
const msg = (over: Record<string, unknown> = {}) => ({ type: 'smartreports:handoff', v: 1, action: 'practice', payload: payload(), ...over });

describe('parsing a handoff message', () => {
  it('accepts a well-formed message for each offered action', () => {
    for (const action of HANDOFF_ACTIONS) expect(parseHandoff(msg({ action }))?.action).toBe(action);
    const p = parseHandoff(msg())!.payload;
    expect(p.business).toEqual({ name: 'Acme Plumbing', website: 'https://acme.example/', industry: 'Plumber', place: 'Austin, TX', category: 'Plumber', email: '' });
    expect(p.brand.colors).toEqual(['#0057b8', '#fff']);
    expect(p.proposal.packages[0]).toMatchObject({ name: 'Good', oneTime: 1500, monthly: null, unpriced: 0 });
  });
  it('refuses the wrong type, version, action, an action this app does not offer, junk, and oversize messages', () => {
    expect(parseHandoff(msg({ type: 'smartreports:reauth' }))).toBeNull();
    expect(parseHandoff(msg({ v: 2 }))).toBeNull();
    expect(parseHandoff(msg({ action: 'format-disk' }))).toBeNull();
    expect(parseHandoff(msg({ action: 'thumbnail' }), ['practice'])).toBeNull();
    for (const junk of [null, undefined, 'x', 42, [], {}, { type: 'smartreports:handoff' }]) expect(parseHandoff(junk)).toBeNull();
    expect(parseHandoff(msg({ payload: null }))).toBeNull();
    expect(parseHandoff(msg({ payload: { business: { name: '   ' } } }))).toBeNull();
    const big = payload(); big.facts = Array.from({ length: 400 }, () => ({ ...big.facts[0], text: 'x'.repeat(190) }));
    expect(JSON.stringify(msg({ payload: big })).length).toBeGreaterThan(MAX_MESSAGE_CHARS);
    expect(parseHandoff(msg({ payload: big }))).toBeNull();
  });
  it('survives a circular structure instead of throwing', () => {
    const loop: Record<string, unknown> = { type: 'smartreports:handoff', v: 1, action: 'practice' }; loop.payload = loop;
    expect(parseHandoff(loop)).toBeNull();
  });
});

describe('cleaning every field', () => {
  it('keeps text as text, strips control characters, caps lengths and drops unknown keys', () => {
    const dirty = payload() as Record<string, any>;
    dirty.business.name = `Acme\u0000\u0007 <img src=x onerror=alert(1)>${'z'.repeat(500)}`;
    dirty.facts = Array.from({ length: 30 }, (_, i) => ({ text: `fact ${i} ${'y'.repeat(400)}`, provenance: 'assumed', from: 'listing', extra: 'drop me' }));
    dirty.services = Array.from({ length: 30 }, () => 's'.repeat(300));
    dirty.admin = { x: 1 }; dirty.__proto__ = { polluted: true };
    const p = sanitizePayload(dirty)!;
// eslint-disable-next-line no-control-regex
    expect(p.business.name.length).toBeLessThanOrEqual(160); expect(p.business.name).not.toMatch(/[\u0000-\u001f]/);
    expect(p.business.name).toContain('<img src=x onerror=alert(1)>');   // kept as inert text; every studio shows it as text, never as markup
    expect(p.facts).toHaveLength(12); expect(p.facts.every((f) => f.text.length <= 200 && f.provenance === 'discovered' && f.from === 'website')).toBe(true);
    expect(p.services).toHaveLength(8); expect(p.services.every((s) => s.length <= 80)).toBe(true);
    expect(Object.keys(p).sort()).toEqual(['brand', 'business', 'createdAt', 'ctas', 'facts', 'findings', 'offers', 'proposal', 'reportId', 'services']);
    expect(({} as any).polluted).toBeUndefined();
  });
  it('keeps only https addresses', () => {
    const d = payload() as Record<string, any>;
    d.business.website = 'http://acme.example/'; d.brand.logoUrl = 'javascript:alert(1)'; d.ctas = [{ text: 'a', url: 'data:text/html,x' }, { text: 'b', url: 'https://user:pw@acme.example/' }, { text: 'c', url: 'https://ok.example/x' }];
    d.findings[0].evidence[0].source = 'ftp://x';
    const p = sanitizePayload(d)!;
    expect(p.business.website).toBe(''); expect(p.brand.logoUrl).toBe(''); expect(p.ctas.map((c) => c.url)).toEqual(['', '', 'https://ok.example/x']); expect(p.findings[0].evidence[0].source).toBe('');
  });
  it('limits prices to real numbers and levels to the three known words', () => {
    const d = payload() as Record<string, any>;
    d.proposal.packages = [{ name: 'A', items: [], unpriced: -4, oneTime: 'free', monthly: 1e12 }, { name: 'B', items: [], unpriced: 2, oneTime: 12.345, monthly: 0 }];
    d.findings[0].impact = 'catastrophic';
    const p = sanitizePayload(d)!;
    expect(p.proposal.packages).toEqual([{ name: 'A', items: [], unpriced: 0, oneTime: null, monthly: null }, { name: 'B', items: [], unpriced: 2, oneTime: 12.35, monthly: 0 }]);
    expect(p.findings[0].impact).toBe('medium');
  });
});

describe('what each studio receives', () => {
  const p = sanitizePayload(payload())!;
  it('SmartSales: website facts are discovered, recommendations are only assumed', () => {
    const b = briefingFromHandoff(p, () => '2026-06-01T12:00:00.000Z')!;
    expect(b.source).toBe('smartreports'); expect(b.businessName).toBe('Acme Plumbing'); expect(b.website).toBe('https://acme.example/');
    expect(b.facts.filter((f) => f.provenance === 'discovered').map((f) => f.from)).toEqual(['website']);
    const assumed = b.facts.filter((f) => f.provenance === 'assumed');
    expect(assumed).toHaveLength(1); expect(assumed[0].text).toMatch(/^Audit recommendation to test: Write a unique title/);
    expect(sanitizeBriefing(b)).toEqual(b);   // the SmartSales page reads it back through its own validator unchanged
  });
  it('thumbnail designer: only what was read, in its own field names', () => {
    expect(thumbDataFromHandoff(p)).toEqual({ businessName: 'Acme Plumbing', website: 'https://acme.example/', domain: 'acme.example', industry: 'Plumber', location: 'Austin, TX', brandColor: '#0057b8', accentColor: '#fff', logoUrl: 'https://acme.example/logo.png', offer: 'Free quote' });
    const bare = sanitizePayload({ business: { name: 'Bare Co' } })!;
    expect(thumbDataFromHandoff(bare)).toEqual({ businessName: 'Bare Co' });
  });
  it('answers a hello with the offered actions only, and recognises nothing else as a hello', () => {
    expect(isHello({ type: 'smartreports:hello', v: 1 })).toBe(true); expect(isHello({ type: 'smartreports:hello', v: 2 })).toBe(false); expect(isHello({ type: 'x', v: 1 })).toBe(false);
    expect(hostMessage(['practice'])).toEqual({ type: 'smartreports:host', v: 1, actions: ['practice'] });
  });
});

describe('the one-slot hand-over to the next studio', () => {
  afterEach(() => sessionStorage.clear());
  const p = sanitizePayload(payload())!;
  it('is read back through the same cleaning, only by the studio it is for, and cleared once taken', () => {
    expect(saveHandoffSlot(p, 'thumbnail')).toBe(true);
    expect(peekHandoffSlot('practice')).toBeNull(); expect(takeHandoffSlot('video-page')).toBeNull();
    expect(sessionStorage.getItem(HANDOFF_SLOT)).not.toBeNull();            // another studio's slot stays
    expect(peekHandoffSlot('thumbnail')?.business.name).toBe('Acme Plumbing'); expect(peekHandoffSlot('thumbnail')).not.toBeNull();
    expect(takeHandoffSlot('thumbnail')?.business.name).toBe('Acme Plumbing'); expect(takeHandoffSlot('thumbnail')).toBeNull();
  });
  it('re-cleans a tampered slot and ignores a corrupt one', () => {
    sessionStorage.setItem(HANDOFF_SLOT, JSON.stringify({ action: 'thumbnail', payload: { business: { name: 'T', website: 'javascript:1' }, services: ['x'.repeat(999)] } }));
    const t = peekHandoffSlot('thumbnail')!; expect(t.business.website).toBe(''); expect(t.services[0]).toHaveLength(80);
    sessionStorage.setItem(HANDOFF_SLOT, '{not json'); expect(peekHandoffSlot('thumbnail')).toBeNull();
    clearHandoffSlot('thumbnail'); expect(takeHandoffSlot('thumbnail')).toBeNull();
  });
});

describe('sending a person to the audit with a business filled in', () => {
  it('builds the link only for a real website, with name and town capped', () => {
    expect(smartreportsAuditHref({ website: 'https://acme.example/', name: 'Acme', place: 'Austin' })).toBe('/studio/smartreports?website=https%3A%2F%2Facme.example%2F&name=Acme&place=Austin');
    expect(smartreportsAuditHref({ website: 'javascript:alert(1)' })).toBeNull(); expect(smartreportsAuditHref({ website: '' })).toBeNull(); expect(smartreportsAuditHref({})).toBeNull();
    expect(smartreportsAuditHref({ website: 'http://a.example', name: 'n'.repeat(500) })!.length).toBeLessThan(200);
  });
  it('never carries a user name or password in the audit link (http stays allowed: an http-only site is what the audit flags)', () => {
    expect(smartreportsAuditHref({ website: 'https://user:pw@acme.example/' })).toBeNull(); expect(smartreportsAuditHref({ website: 'http://user@acme.example/' })).toBeNull();
    expect(smartreportsAuditHref({ website: 'http://acme.example/' })).toMatch(/website=http%3A%2F%2Facme\.example%2F/);
    const url = 'https://smartreports.example.com/_gate/exchange?token=T';
    expect(withAuditParams(url, '?website=https%3A%2F%2Fu%3Ap%40acme.example%2F')).toBe(url);
  });
  it('adds the business to the sign-in address only for a usable website, leaving everything else unchanged', () => {
    const url = 'https://smartreports.example.com/_gate/exchange?token=T';
    const out = new URL(withAuditParams(url, '?website=https%3A%2F%2Facme.example%2F&name=Acme%20Co&place=Austin'));
    expect(out.searchParams.get('token')).toBe('T'); expect(out.searchParams.get('audit')).toBe('https://acme.example/'); expect(out.searchParams.get('name')).toBe('Acme Co'); expect(out.searchParams.get('place')).toBe('Austin');
    for (const search of ['', '?website=javascript%3Aalert(1)', '?website=//evil.example', '?name=only']) expect(withAuditParams(url, search)).toBe(url);
    expect(withAuditParams('not a url', '?website=https%3A%2F%2Fa.example')).toBe('not a url');
  });
});
