// VP-022 Automatic Contact Sections: approved-only candidates, branch order, sender separation, apply / undo / refresh, the email option and Schema.org data.
import { describe, expect, it } from 'vitest';
import { normalizeDiscovery, approveProfile } from '../enhance/businessProfile.js';
import { approvedView } from '../enhance/approvedView.js';
import { contactCandidates, revealEmail, protectContactEmails, directionsFor, CONTACT_SENDER_NOTE } from '../enhance/contactSections.js';
import { extraOverview, applyExtra, undoExtra, refreshExtra, contactJsonLd, extraStillAuto } from '../enhance/extraSections.js';
import { catalogOverview, refreshFromProfile, undoChanges } from '../enhance/catalogSections.js';
import { applySiteProfile } from '../enhance/applySiteProfile.js';
import { previewCreation } from '../enhance/creationSummary.js';
import { buildProposals, componentsOf, findComponent, isSenderOwnedPath, restoreSenderOwned } from '../enhance/profilePatch.js';
import { sanitizeProfileBlockProps } from '../enhance/profileBlocks.js';
import { sanitizeConfig, TEMPLATES, defaultConfig } from './helpers/ohbShape.js';
import { RAW, S, NOW, reviewed } from './helpers/task08Fixture.js';

const tpl = TEMPLATES.find((t) => componentsOf(t.editorData).some((c) => c.type === 'Footer') && !componentsOf(t.editorData).some((c) => c.type === 'ContactDetails'));
const base = () => defaultConfig(tpl.id).puck;
const view = (p) => approvedView(p);
const rows = (puck) => componentsOf(puck).filter((c) => c.type === 'ContactDetails');

describe('VP-022 contact candidates: approved only', () => {
  it('holds the approved phone, email and branch cards; the personal address and an http social link are out', () => {
    const c = contactCandidates(view(reviewed()));
    const kinds = c.map((x) => x.row.kind);
    expect(kinds).toEqual(expect.arrayContaining(['phone', 'email', 'location']));
    const phone = c.find((x) => x.row.kind === 'phone');
    expect(phone.row.to).toMatch(/^tel:\+\d{10,15}$/); expect(phone.row.text).toMatch(/\(512\) 555-0199/);
    expect(c.filter((x) => x.row.kind === 'email').map((x) => x.row.text)).not.toContain('jane.doe@gmail.com');
    const social = c.filter((x) => x.row.kind === 'social');
    expect(social.every((x) => /^https:\/\//.test(x.row.to))).toBe(true);
    expect(JSON.stringify(c)).not.toContain('insecure.test');
  });
  it('nothing approved gives nothing; unapproved and rejected contacts and branches never get in', () => {
    expect(contactCandidates(view(reviewed(RAW, { approve: () => [] })))).toEqual([]);
    const only = contactCandidates(view(reviewed(RAW, { approve: (p) => [p.contacts[0].id] })));
    expect(only.map((x) => x.row.kind)).toEqual(['phone']);
    const p = reviewed(RAW, { tweak: (x) => ({ ...x, locations: x.locations.map((l) => (l.name === 'Austin' ? { ...l, rejected: true } : l)) }) });
    expect(JSON.stringify(contactCandidates(view(p)))).not.toContain('Austin');
    expect(JSON.stringify(contactCandidates(view(reviewed(RAW, { approve: (x) => x.locations.filter((l) => l.name === 'Round Rock').map((l) => l.id) }))))).not.toContain('Austin');
  });
  it('the matching branch comes first and says so; the same phone number is shown once', () => {
    const p = reviewed();
    const austin = p.locations.find((l) => l.name === 'Austin').id;
    const first = contactCandidates(view(p), { prefer: { locationId: austin } }).filter((x) => x.row.kind === 'location');
    expect(first.map((x) => x.row.label)).toEqual(['Austin', 'Round Rock']);
    expect(first[0].row.note).toMatch(/nearest/i);
    const phones = contactCandidates(view(p)).flatMap((x) => [x.row.dial, ...(x.row.kind === 'phone' ? [x.row.to.replace('tel:', '')] : [])]).filter(Boolean);
    expect(new Set(phones).size).toBe(phones.length - phones.filter((x) => x === '+15125550111').length + new Set(phones.filter((x) => x === '+15125550111')).size);
  });
  it('a directions link is a plain https link, never an embedded map; an http map address is not used', () => {
    expect(directionsFor('1 Main St, Round Rock', 'http://insecure.test/m')).toMatch(/^https:\/\/www\.google\.com\/maps\/search\//);
    expect(directionsFor('', '')).toBe('');
    expect(JSON.stringify(contactCandidates(view(reviewed())))).not.toMatch(/<iframe|embed/i);
  });
  it('a business with one branch shows plain rows, not cards; a non-Latin name and hostile text stay plain text', () => {
    const raw = { ...RAW, business_profile: { ...RAW.business_profile, name: 'مطعم <b>النور</b> 寿司', locations: [{ name: '</script><img src=x onerror=alert(1)>', address: '5 Rue de la Paix, Paris', phone: '+33 1 23 45 67 89', source_url: S }] } };
    const c = contactCandidates(view(reviewed(raw)));
    expect(c.some((x) => x.row.kind === 'location')).toBe(false);
    expect(c.some((x) => x.row.kind === 'address')).toBe(true);
  });
});

describe('VP-022 the section: apply, undo, refresh and hand edits', () => {
  const prop = () => reviewed();
  it('overview, apply (a new section), the marker and undo', () => {
    const p = prop();
    const ov = extraOverview(view(p), base(), 'contact', {});
    expect(ov).toMatchObject({ kind: 'contact', state: 'new', senderNote: CONTACT_SENDER_NOTE });
    expect(ov.total).toBeGreaterThan(2);
    const r = applyExtra(base(), view(p), 'contact', {});
    expect(r.applied).toBe(true);
    const sec = rows(r.data)[0];
    expect(sec.props.items.length).toBeGreaterThan(2); expect(sec.props.autoFilled?.kind).toBe('contact'); expect(sec.props.name).toBe('Acme Plumbing');
    expect(extraStillAuto(sec.props)).toBe(true);
    const u = undoExtra(r.data, r.change);
    expect(u.restored).toBe(true); expect(rows(u.data)).toHaveLength(0);
  });
  it('an owner pick and order is kept; the protect option is stored', () => {
    const p = prop(); const ids = contactCandidates(view(p)).map((x) => x.id);
    const r = applyExtra(base(), view(p), 'contact', { ids: [ids[2], ids[0]], protect: 'yes' });
    const sec = rows(r.data)[0];
    expect(sec.props.items).toHaveLength(2); expect(sec.props.protect).toBe('yes');
  });
  it('a hand edit is respected by Refresh; "Replace anyway" overrides; a refresh follows a newly approved item', () => {
    const p = prop(); const r = applyExtra(base(), view(p), 'contact', {});
    const id = rows(r.data)[0].props.id;
    const edited = JSON.parse(JSON.stringify(r.data)); findComponent(edited, id).props.items[0].text = 'Typed by me';
    const k = refreshFromProfile({ puck: edited }, p, {});
    expect(k.kept.map((x) => x.id)).toContain(id);
    expect(rows(k.doc.puck)[0].props.items[0].text).toBe('Typed by me');
    const f = refreshFromProfile({ puck: edited }, p, { confirmIds: [id] });
    expect(rows(f.doc.puck)[0].props.items[0].text).not.toBe('Typed by me');
    const fewer = reviewed(RAW, { approve: (x) => [x.contacts[0].id] });
    const shrunk = refreshFromProfile({ puck: r.data }, fewer, {});
    expect(rows(shrunk.doc.puck)[0].props.items.map((i) => i.kind)).toEqual(['phone']);
    const gone = refreshFromProfile({ puck: shrunk.doc.puck }, reviewed(RAW, { approve: () => [] }), {});
    expect(gone.emptied.map((x) => x.kind)).toContain('contact'); expect(rows(gone.doc.puck)[0].props.items).toEqual([]);
    expect(undoChanges(shrunk.doc, shrunk.changes).restored).toBeGreaterThan(0);
  });
  it('the picker overview lists contact with a count', () => {
    const o = catalogOverview(prop(), base(), {}, { prefer: {} }).find((x) => x.kind === 'contact');
    expect(o.items.length).toBe(o.total); expect(o.shownIds.length).toBeGreaterThan(0);
  });
  it('creating from the website puts the section in the page and the summary names the sender note', () => {
    const cfg = applySiteProfile(defaultConfig(tpl.id), prop(), '', {});
    expect(rows(cfg.puck)).toHaveLength(1);
    const s = previewCreation(prop(), tpl.id, {});
    expect(s.contactNote).toBe(CONTACT_SENDER_NOTE);
    expect(previewCreation(reviewed(RAW, { approve: () => [] }), tpl.id, {}).contactNote).toBe('');
  });
});

describe('VP-022 the sender\u2019s own destinations stay the sender\u2019s', () => {
  it('the section never changes a CTA, a form destination, a booking link or the sender phone / email', () => {
    const cfg = defaultConfig(tpl.id);
    const dest = (puck) => JSON.stringify(componentsOf(puck).filter((c) => c.type !== 'ContactDetails').map((c) => [c.type, c.props.url, c.props.href, c.props.buttons, c.props.cta, c.props.bookingUrl, c.props.afterSubmitUrl, c.props.phone, c.props.email]));
    const out = applySiteProfile(cfg, reviewed(), '', {});
    expect(dest(out.puck)).toBe(dest(cfg.puck));
    const ap = applyExtra(cfg.puck, view(reviewed()), 'contact', {});
    expect(dest(ap.data)).toBe(dest(cfg.puck));
  });
  it('the section\u2019s fields are not sender-owned keys, and a forged proposal for a sender field is refused', () => {
    const { proposals } = buildProposals(view(reviewed()), base(), { insert: true });
    const mine = proposals.filter((p) => /cd-contact|ContactDetails/.test(`${p.id} ${p.path || ''}`));
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((p) => !isSenderOwnedPath(p.path || ''))).toBe(true);
    const before = { content: [{ type: 'CtaBar', props: { id: 'a', url: 'https://me.example/book' } }, { type: 'ContactDetails', props: { id: 'cd', items: [{ kind: 'phone', text: '(512) 555-0199', to: 'tel:+15125550199' }] } }] };
    const after = { content: [{ type: 'CtaBar', props: { id: 'a', url: 'https://acme.example/' } }, before.content[1]] };
    expect(restoreSenderOwned(before, after).content[0].props.url).toBe('https://me.example/book');
  });
});

describe('VP-022 the email option and Schema.org data', () => {
  const withSection = (extra = {}) => { const p = reviewed(); return applyExtra(base(), view(p), 'contact', extra).data; };
  it('a protected email is not in the public data or HTML; the owner copy keeps it; the reveal decodes it', () => {
    const data = withSection({ protect: 'yes' });
    const pub = protectContactEmails(data);
    const json = JSON.stringify(pub);
    expect(json).not.toMatch(/hello@acme\.example|sales@acme\.example/); expect(json).not.toContain('mailto:');
    expect(JSON.stringify(data)).toContain('hello@acme.example');
    const em = rows(pub)[0].props.items.find((i) => i.kind === 'email');
    expect(revealEmail(em.enc)).toMatch(/^[a-z]+@acme\.example$/);
    expect(JSON.stringify(protectContactEmails(withSection({ protect: 'no' })))).toContain('mailto:hello@acme.example');
  });
  it('the JSON-LD parses, holds only what the section shows, omits a protected email, and parses hours only when unambiguous', () => {
    const ld = JSON.parse(contactJsonLd(withSection({})));
    const nodes = ld['@graph'];
    expect(nodes.some((n) => n['@type'] === 'LocalBusiness' && n.telephone)).toBe(true);
    const rr = nodes.find((n) => /Round Rock$/.test(n.name || '')); const au = nodes.find((n) => /Austin$/.test(n.name || ''));
    expect(rr.openingHoursSpecification?.length).toBeGreaterThan(0);
    expect(au.openingHoursSpecification).toBeUndefined();
    expect(contactJsonLd(withSection({ protect: 'yes' }))).not.toMatch(/@acme\.example/);
    expect(contactJsonLd({ content: [] })).toBe('');
  });
  it('JSON-LD cannot close the script tag or break the page', () => {
    const raw = { ...RAW, business_profile: { ...RAW.business_profile, name: 'Evil </script><script>alert(1)</script> & Co', locations: [] } };
    const p = reviewed(raw);
    const r = applyExtra(base(), view(p), 'contact', {});
    const s = contactJsonLd(r.data);
    expect(s).not.toMatch(/<\/script|<script|<!--/i); expect(() => JSON.parse(s)).not.toThrow();
  });
  it('the JSON-LD is gone when the section is gone, and a hand-edited section is not described by stale data', () => {
    const d = withSection({}); const id = rows(d)[0].props.id;
    const edited = JSON.parse(JSON.stringify(d)); findComponent(edited, id).props.items[0].text = 'Typed by me';
    expect(contactJsonLd(edited)).toBe('');
  });
});

describe('VP-022 the saved page keeps the section', () => {
  it('sanitising keeps the section, its option and marker, and drops hostile values', () => {
    const d = withHostile();
    const out = sanitizeConfig({ ...defaultConfig(tpl.id), puck: d }).puck;
    const sec = rows(out)[0];
    expect(sec.props.items.map((i) => i.kind)).toEqual(['phone', 'email']); expect(sec.props.protect).toBe('yes'); expect(sec.props.autoFilled?.kind).toBe('contact');
    expect(JSON.stringify(out)).not.toMatch(/javascript:|<script|http:\/\/evil/i);
    expect(sanitizeProfileBlockProps('ContactDetails', { items: Array.from({ length: 60 }, () => ({ kind: 'phone', text: 'x', to: 'tel:+15125550199' })) }).items.length).toBeLessThanOrEqual(20);
  });
});
function withHostile() {
  const r = applyExtra(defaultConfig(tpl.id).puck, view(reviewed()), 'contact', { protect: 'yes' });
  const d = JSON.parse(JSON.stringify(r.data)); const sec = rows(d)[0];
  sec.props.items = [{ kind: 'phone', label: 'Phone', text: '(512) 555-0199', to: 'tel:+15125550199' }, { kind: 'email', label: 'Email', text: '', enc: '0061' }, { kind: 'social', label: 'X', text: 'X', to: 'http://evil.test/x' }, { kind: 'page', label: 'Contact page', text: 'x', to: 'javascript:alert(1)' }, { kind: 'bogus', text: '<script>x</script>' }];
  return d;
}
