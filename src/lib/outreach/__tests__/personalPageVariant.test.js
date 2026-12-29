// @vitest-environment jsdom
// VO-10 slice B hand-over: the personal-page variant builder reads the research approvals RNE already keeps (rec.approved, rec.overrides, rec.approved.vars) and gives each
// prospect's page ONLY what its owner approved or typed. Test contacts only (*.example); nothing is sent, fetched or published.
import { describe, it, expect, vi } from 'vitest';
import { approveVar, rejectVar } from '../research/approvedVars.js';
import { approvedProfileFor, planPersonalPage, createPersonalPage, factsStatusOf } from '../personalPage.js';
import { buildProspectVariant, sameBusiness } from '../prospectVariant.js';
import { sanitizeVariant, applyVariantToPuck } from '../../landingPages/enhance/variants.js';
import { defaultConfig, TEMPLATES } from '../../landingPages/templates.js';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const ISO = new Date(NOW - 3600e3).toISOString();
const ann = { id: 'ann12345', firstName: 'Ann', lastName: 'Lee', company: 'Acme Plumbing', website: 'https://acme-plumbing.example', email: 'ann@acme-plumbing.example' };
const bob = { id: 'bob12345', firstName: 'Bob', lastName: 'Ray', company: 'Bobs Bakery', website: 'https://bobs-bakery.example' };
const rec = (identity, name) => ({ identity, status: 'done', approved: { businessName: name }, overrides: {} });

function withVars(research, id, list) {
  let r = research;
  for (const [field, input] of list) { const out = approveVar(r, id, field, input, { now: new Date(NOW).toISOString() }); expect(out.ok, `${field}: ${out.reason}`).toBe(true); r = out.research; }
  return r;
}
const typed = (value) => ({ value, typed: true });
const read = (value) => ({ value, sourceUrl: 'https://acme-plumbing.example/pricing', readAt: ISO });

describe('approved business variables reach the prospect\u2019s own page variant', () => {
  const research = withVars({ [ann.id]: rec('acme-plumbing.example', 'Acme Plumbing'), [bob.id]: rec('bobs-bakery.example', 'Bobs Bakery') }, ann.id, [
    ['price', read('$1,200')], ['headline', typed('Plumbing done right')], ['cta', typed('Book a visit')], ['bookingLink', typed('https://calendly.com/acme/intro')],
    ['purchaseLink', typed('https://buy.stripe.com/test_abc')], ['phone', typed('+1 813 555 0100')], ['email', typed('info@acme-plumbing.example')], ['address', typed('12 Main St, Tampa FL')], ['brandColor', typed('#1A2B3C')],
  ]);

  it('carries price, headline, button text, booking and purchase links, phone, email, address and brand colour; the server allow-list keeps them', () => {
    const plan = planPersonalPage({ prospect: ann, rec: research[ann.id], factsStatus: 'approved', now: NOW });
    expect(plan.ok).toBe(true);
    expect(plan.variant).toMatchObject({ price: '$1,200', priceMethod: 'researched', subhead: 'Plumbing done right', ctaLabel: 'Book a visit', bookingUrl: 'https://calendly.com/acme/intro', purchaseUrl: 'https://buy.stripe.com/test_abc', accent: '#1a2b3c', contact: { phone: '+1 813 555 0100', email: 'info@acme-plumbing.example', address: '12 Main St, Tampa FL' } });
    expect(plan.transfer.included).toEqual(expect.arrayContaining(['business name', 'price', 'business headline', 'button text', 'booking link', 'purchase link', 'brand colour']));
    const stored = sanitizeVariant(plan.variant);
    for (const k of ['price', 'subhead', 'ctaLabel', 'bookingUrl', 'purchaseUrl', 'accent', 'contact']) expect(stored[k], k).toBeTruthy();
  });

  it('Bob has approved only his name: none of Ann\u2019s variables reach his page (no cross-prospect leakage)', () => {
    const b = planPersonalPage({ prospect: bob, rec: research[bob.id], factsStatus: 'approved', now: NOW });
    expect(b.ok).toBe(true);
    expect(Object.keys(b.variant).sort()).toEqual(['headline']);
    expect(JSON.stringify(b.variant)).not.toMatch(/1,200|acme|calendly|stripe|555/i);
  });

  it('an unapproved, rejected or taken-back variable never appears; a rejected price is not used', () => {
    let r = withVars({ [ann.id]: rec('acme-plumbing.example', 'Acme Plumbing') }, ann.id, [['phone', typed('+1 813 555 0100')]]);
    r = rejectVar(r, ann.id, 'price', read('$50'), { now: ISO }).research;
    const p = planPersonalPage({ prospect: ann, rec: r[ann.id], factsStatus: 'approved', now: NOW });
    expect(p.variant.price).toBeUndefined(); expect(p.variant.contact).toEqual({ phone: '+1 813 555 0100' });
    expect(p.variant.ctaLabel).toBeUndefined(); expect(p.variant.bookingUrl).toBeUndefined();
  });

  it('a researched price older than a day is left out; a typed one stays', () => {
    const old = new Date(NOW - 3 * 86400e3).toISOString();
    const stale = withVars({ [ann.id]: rec('acme-plumbing.example', 'Acme Plumbing') }, ann.id, [['price', { value: '$10', sourceUrl: 'https://acme-plumbing.example/p', readAt: old }]]);
    // approved while fresh, then a day passes: the builder is asked three days later
    const later = planPersonalPage({ prospect: ann, rec: stale[ann.id], factsStatus: 'approved', now: NOW + 3 * 86400e3 });
    expect(later.variant.price).toBeUndefined();
    const t = withVars({ [ann.id]: rec('acme-plumbing.example', 'Acme Plumbing') }, ann.id, [['price', typed('$10')]]);
    expect(planPersonalPage({ prospect: ann, rec: t[ann.id], factsStatus: 'approved', now: NOW + 30 * 86400e3 }).variant.price).toBe('$10');
  });

  it('only https, tel and mailto are ever made: a booking link on an unsupported host or a purchase link that is not a hosted checkout is left out with a reason', () => {
    const r = withVars({ [ann.id]: rec('acme-plumbing.example', 'Acme Plumbing') }, ann.id, [['bookingLink', typed('https://acme-plumbing.example/book')], ['purchaseLink', typed('https://acme-plumbing.example/cart')]]);
    const p = planPersonalPage({ prospect: ann, rec: r[ann.id], factsStatus: 'approved', now: NOW });
    expect(p.variant.bookingUrl).toBeUndefined(); expect(p.variant.purchaseUrl).toBeUndefined();
    expect(p.transfer.omitted.map((o) => o.what)).toEqual(expect.arrayContaining(['booking link', 'purchase link']));
    // an unsafe address cannot even be approved
    for (const bad of ['http://calendly.com/x', 'javascript:alert(1)', 'https://u:p@calendly.com/x']) expect(approveVar(r, ann.id, 'bookingLink', typed(bad), { now: ISO }).ok, bad).toBe(false);
    const clean = sanitizeVariant({ contact: { phone: 'tel:+15550100', email: 'mailto:a@b.co', address: '<script>x</script>' }, bookingUrl: 'http://calendly.com/x' });
    expect(clean.contact).toBeUndefined(); expect(clean.bookingUrl).toBeUndefined();
  });

  it('the sender\u2019s own button text wins over the approved call-to-action text', () => {
    const p = planPersonalPage({ prospect: ann, rec: research[ann.id], factsStatus: 'approved', extras: { ctaLabel: 'Book a call' }, now: NOW });
    expect(p.variant.ctaLabel).toBe('Book a call');
    expect(planPersonalPage({ prospect: ann, rec: research[ann.id], factsStatus: 'approved', now: NOW }).variant.ctaLabel).toBe('Book a visit');
  });

  it('owner approval is required: with nothing approved (or no facts status) no page is made', () => {
    const none = { identity: 'acme-plumbing.example', status: 'done', approved: {}, overrides: {} };
    expect(factsStatusOf(none, ann, { now: NOW })).toBe('');
    expect(planPersonalPage({ prospect: ann, rec: none, factsStatus: 'approved', now: NOW }).ok).toBe(false);
    expect(planPersonalPage({ prospect: ann, rec: research[ann.id], factsStatus: '', now: NOW }).ok).toBe(false);
    expect(factsStatusOf(research[ann.id], ann, { now: NOW })).toBe('approved');
  });

  it('a profile of another business is never used for this prospect', () => {
    expect(sameBusiness(ann, approvedProfileFor(ann, research[ann.id], null, { now: NOW }))).toBe(true);
    const wrong = planPersonalPage({ prospect: { ...ann, website: 'https://other-business.example' }, rec: research[ann.id], factsStatus: 'approved', now: NOW });
    expect(wrong.ok).toBe(false);
    expect(buildProspectVariant(bob, approvedProfileFor(ann, research[ann.id], null, { now: NOW })).ok).toBe(false);
  });

  it('the price and contact facts show on the page (a design with a free label); a page that cannot take one says so', () => {
    const plan = planPersonalPage({ prospect: ann, rec: research[ann.id], factsStatus: 'approved', now: NOW });
    const t = TEMPLATES.find((x) => x.editable && x.editorData);
    expect(t).toBeTruthy();
    const out = applyVariantToPuck(JSON.parse(JSON.stringify(defaultConfig(t.id).editor || t.editorData)), sanitizeVariant(plan.variant), { now: NOW });
    expect(out.applied.concat(out.fallbacks).join(' ')).toMatch(/price/);
  });

  it('createPersonalPage never claims published: the page is a draft and the host is told to hold the link', async () => {
    const host = vi.fn(async (i) => ({ pageId: i.masterPageId, contactId: i.contactId, url: `https://x.example/p/${i.masterPageId}?c=${i.contactId}`, published: true }));
    const r = await createPersonalPage({ prospect: ann, rec: research[ann.id], factsStatus: 'approved', host, masterPageId: 'abcdefgh12', contactId: 'ann12345', extras: {}, now: NOW });
    expect(r.ok).toBe(true); expect(r.page.status).toBeUndefined(); expect(host.mock.calls[0][0].hold).toBe(true);
    expect(JSON.stringify(host.mock.calls[0][0])).not.toMatch(/ann@|bob/i);
  });

  it('(c) the default design has no free hero label (it holds a greeting), so the price goes on its list of short points; the sender\u2019s own points stay', () => {
    const t = TEMPLATES.find((x) => x.id === 'editable-starter');
    const hero = (d) => d.content.find((c) => c.type === 'Hero').props;
    expect(String(hero(t.editorData).chip || '').trim()).not.toBe('');
    const out = applyVariantToPuck(t.editorData, sanitizeVariant({ price: '$99', priceMethod: 'typed' }), { now: NOW });
    expect(out.applied).toContain('price'); expect(out.fallbacks.join(' ')).not.toMatch(/price/);
    expect(hero(out.data).bullets.map((b) => b.text)).toEqual(['Price: $99', ...hero(t.editorData).bullets.map((b) => b.text)]);
    expect(hero(out.data).chip).toBe(hero(t.editorData).chip);
  });
});
