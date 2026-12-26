// @vitest-environment jsdom
// Gap C, host side: the Personalization modal and Video Outreach entry points. The message is not trusted (injection strings, junk, bad types are cleaned or refused),
// the modal gets only what the audit read, and Video Outreach gets the audited business as a prospect in its campaign draft, never touching a generated campaign.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addProspectToDraft, clientFromHandoff, parseHandoff, personalizeSourceFromHandoff, prospectFromHandoff, sanitizePayload } from '../handoff';
import { normalizePersonalizationSource } from '../../../features/personalization/shared/personalization/sourceNormalizer';

const base = (over: Record<string, unknown> = {}) => ({
  business: { name: 'Acme Plumbing', website: 'https://www.acme.example/', industry: 'Plumber', place: 'Austin, TX', category: 'Plumber' },
  facts: [], brand: { colors: ['#0057B8', '#ffcc00'], logoUrl: 'https://acme.example/logo.png' }, services: ['Drain cleaning'], offers: ['10% off'],
  ctas: [{ text: 'Book online', url: 'https://acme.example/book', intent: 'booking' }], findings: [], proposal: { saved: false, packages: [] }, reportId: 'a'.repeat(32), createdAt: '2026-06-01T12:00:00.000Z', ...over,
});
const P = (over: Record<string, unknown> = {}) => sanitizePayload(base(over))!;
const msg = (action: string, payload: unknown = base()) => ({ type: 'smartreports:handoff', v: 1, action, payload });

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('the two new actions in the message', () => {
  it('are accepted when offered, ignored when not, and refuse junk', () => {
    expect(parseHandoff(msg('personalize'))?.action).toBe('personalize');
    expect(parseHandoff(msg('outreach'))?.action).toBe('outreach');
    expect(parseHandoff(msg('outreach'), ['practice', 'thumbnail'])).toBeNull();      // a host that does not offer it ignores it
    expect(parseHandoff(msg('send-email'))).toBeNull(); expect(parseHandoff(msg('outreach', null))).toBeNull(); expect(parseHandoff(msg('personalize', { business: { name: '' } }))).toBeNull();
  });
  it('clean injection strings: markup stays text, non-https addresses and control characters are dropped', () => {
    const evil = P({ business: { name: '<img src=x onerror=alert(1)>Acme\u0000\n', website: 'javascript:alert(1)', industry: '"><script>x</script>', place: 'Austin' }, brand: { colors: ['red', 'url(javascript:1)', '#abc'], logoUrl: 'http://acme.example/logo.png' }, ctas: [{ text: 'Go', url: 'data:text/html,x', intent: 'x' }] });
    expect(evil.business.website).toBe(''); expect(evil.brand.logoUrl).toBe(''); expect(evil.brand.colors).toEqual(['#abc']); expect(evil.ctas[0].url).toBe('');
    expect(evil.business.name).toBe('<img src=x onerror=alert(1)>Acme');       // kept as plain text; it is only ever rendered as text
    expect(addProspectToDraft(evil)).toEqual({ ok: false, reason: 'no-email' });   // nothing the audit did not read is added
    expect(localStorage.getItem('outreach-draft-v1')).toBeNull();
  });
});

describe('Personalization modal', () => {
  it('opens with a media-free source the modal accepts, and a client form of only what the audit read', () => {
    const p = P();
    const src = personalizeSourceFromHandoff(p);
    expect(src).toMatchObject({ mediaType: 'prompt-only', sourceMedia: null, poster: null, id: 'smartreports:acme.example' });
    expect(normalizePersonalizationSource(src)).not.toBeNull();     // the provider would otherwise silently refuse to open
    const c = clientFromHandoff(p);
    expect(c).toEqual({ audience: 'customer', businessName: 'Acme Plumbing', name: 'Acme Plumbing', industry: 'Plumber', location: 'Austin, TX', productService: 'Drain cleaning', offer: '10% off', callToAction: 'Book online', ctaHeadline: '10% off', website: 'https://www.acme.example/', brandColors: { primary: '#0057b8', accent: '#ffcc00' } });
  });
  it('leaves fields empty rather than inventing them', () => {
    const c = clientFromHandoff(P({ services: [], offers: [], ctas: [], brand: { colors: [], logoUrl: '' } }));
    expect(c).toMatchObject({ productService: '', offer: '', callToAction: '', ctaHeadline: '' }); expect('brandColors' in c).toBe(false);
  });
});

describe('Video Outreach: the audited business as a prospect in the campaign draft', () => {
  const KEY = 'outreach-draft-v1';
  const withMail = (over: Record<string, unknown> = {}) => P({ business: { name: 'Acme Plumbing', website: 'https://www.acme.example/', industry: 'Plumber', place: 'Austin, TX', category: 'Plumber', email: 'Office@Acme.example' }, ...over });
  const draft = () => JSON.parse(localStorage.getItem(KEY) as string);
  it('adds the business as a contact in the shape Lead Finder leads use, and nothing else', () => {
    const c = prospectFromHandoff(withMail(), 'cabc123')!;
    expect(c).toEqual({ id: 'cabc123', firstName: '', lastName: '', email: 'office@acme.example', company: 'Acme Plumbing', jobTitle: '', website: 'https://www.acme.example/', address: 'Austin, TX', backgroundImage: '', linkedin: '' });
    expect(addProspectToDraft(withMail())).toEqual({ ok: true, status: 'added', contacts: 1 });
    expect(draft().contacts).toHaveLength(1); expect(draft().contacts[0]).toMatchObject({ email: 'office@acme.example', company: 'Acme Plumbing' }); expect(draft().contacts[0].id).toMatch(/^[A-Za-z0-9_-]{1,80}$/);
  });
  it('needs the email the website published: without one nothing is added', () => {
    expect(addProspectToDraft(P())).toEqual({ ok: false, reason: 'no-email' }); expect(localStorage.getItem(KEY)).toBeNull();
    expect(sanitizePayload(base({ business: { name: 'X', website: 'https://x.example/', email: '<script>@x.example' } }))!.business.email).toBe('');
  });
  it('keeps the rest of an existing draft exactly as it is, and does not add the same email twice', () => {
    localStorage.setItem(KEY, JSON.stringify({ version: 1, name: 'Spring push', message: 'Hello', sender: { company: 'My Agency' }, contacts: [{ id: 'c1', firstName: 'Sam', email: 'sam@other.example' }] }));
    expect(addProspectToDraft(withMail())).toMatchObject({ ok: true, status: 'added', contacts: 2 });
    const d = draft();
    expect(d).toMatchObject({ name: 'Spring push', message: 'Hello', sender: { company: 'My Agency' } }); expect(d.contacts.map((c: { id: string }) => c.id)[0]).toBe('c1');
    expect(addProspectToDraft(withMail({ business: { name: 'Acme again', website: 'https://www.acme.example/', email: 'OFFICE@acme.example' } }))).toEqual({ ok: true, status: 'exists', contacts: 2 });
    expect(draft().contacts).toHaveLength(2);
  });
  it('never touches a campaign that has already been generated', () => {
    localStorage.setItem(KEY, JSON.stringify({ version: 1, campaign: { id: 'camp1' }, contacts: [] }));
    const before = localStorage.getItem(KEY);
    expect(addProspectToDraft(withMail())).toEqual({ ok: false, reason: 'campaign' }); expect(localStorage.getItem(KEY)).toBe(before);
  });
  it('stops at the campaign\'s contact limit, and survives a draft that is junk or storage that refuses', () => {
    localStorage.setItem(KEY, JSON.stringify({ contacts: Array.from({ length: 500 }, (_, i) => ({ id: `c${i}`, email: `p${i}@x.example` })) }));
    expect(addProspectToDraft(withMail())).toEqual({ ok: false, reason: 'full' });
    localStorage.setItem(KEY, '{not json'); expect(addProspectToDraft(withMail())).toMatchObject({ ok: true, status: 'added' });
    localStorage.setItem(KEY, '[1,2]'); expect(addProspectToDraft(withMail())).toMatchObject({ ok: true, status: 'added', contacts: 1 });
    expect(addProspectToDraft(withMail(), { getItem: () => null, setItem: () => { throw new Error('quota'); } })).toEqual({ ok: false, reason: 'storage' });
    expect(addProspectToDraft(withMail(), null)).toEqual({ ok: false, reason: 'storage' });
  });
});
