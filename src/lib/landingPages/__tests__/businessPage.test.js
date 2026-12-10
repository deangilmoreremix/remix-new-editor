import { describe, it, expect } from 'vitest';
import { buildPageFromBusiness, matchFont, contrastRatio } from '../businessPage.js';
import { recommendTemplates, DESIGN_INDEX } from '../templateMatch.js';
import { prePublishChecks, walk } from '../pageChecks.js';
import { sanitizeEditorData } from '../templates.js';
import { editorConfig } from '../editor/config.jsx';
import { EDITABLE_TEMPLATES } from '../editor/designs.js';
import { normalizeBeam, emptyProfile, sourced } from '../../outreach/research/profile.js';
import { BEAM_CONTRACT, BEAM_TODAY, T, NOW } from '../../outreach/__tests__/research/fixtures.ts';

const profile = () => normalizeBeam(BEAM_CONTRACT, { now: T });
const LOGO = 'https://acme-plumbing.example/img/logo-dark.png';
const VAN = 'https://acme-plumbing.example/img/van.jpg';
const types = (data) => { const t = []; walk(data.content, (c) => t.push(c.type)); return t; };
const ids = (data) => { const t = []; walk(data.content, (c) => t.push(c.props?.id)); return t.filter(Boolean); };

describe('buildPageFromBusiness', () => {
  it('turns an approved profile into valid editable page data that uses only existing components', () => {
    const r = buildPageFromBusiness(profile(), { approved: { assetUrls: [LOGO, VAN] }, videoUrl: 'https://acme-plumbing.example/media/intro.mp4', now: NOW });
    expect(sanitizeEditorData(r.editorData)).not.toBeNull();
    const known = new Set(Object.keys(editorConfig.components));
    for (const t of types(r.editorData)) expect(known.has(t), `${t} is not an editor component`).toBe(true);
    expect(r.editorData.content[0].type).toBe('NavBar');
    expect(r.editorData.content.at(-1).type).toBe('Footer');
    expect(types(r.editorData)).toEqual(expect.arrayContaining(['Hero', 'ContactBand', 'FeaturesCard']));
    expect(r.editorData.content.find((c) => c.type === 'Hero').props.slotVideo).toBe('https://acme-plumbing.example/media/intro.mp4');
  });

  it('carries the business facts and keeps the page each one came from', () => {
    const r = buildPageFromBusiness(profile(), { approved: { assetUrls: [LOGO] }, now: NOW });
    const nav = r.editorData.content[0].props;
    expect(nav.brand).toBe('Acme Plumbing');
    expect(nav.logo).toBe(LOGO);
    expect(JSON.stringify(r.editorData)).toContain('Drain cleaning');
    expect(JSON.stringify(r.editorData)).toContain('Water heater');
    expect(JSON.stringify(r.editorData)).toContain('+1 813 555 0100');
    expect(r.sources.length).toBeGreaterThan(3);
    expect(r.sources.every((s) => /^https:\/\//.test(s.sourceUrl))).toBe(true);
  });

  it('uses the brand colour and gives every component its own id', () => {
    const r = buildPageFromBusiness(profile(), { now: NOW });
    expect(r.editorData.root.props.accent).toBe('#0a5cff');
    const all = ids(r.editorData);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toContain('acme-plumbing-contact');
  });

  it('places no picture that has not been approved', () => {
    const r = buildPageFromBusiness(profile(), { now: NOW });
    expect(r.editorData.content[0].props.logo).toBe('');
    expect(JSON.stringify(r.editorData)).not.toContain('logo-dark.png');
    expect(r.skipped.find((s) => s.section === 'logo').reason).toMatch(/approved/);
    const approved = buildPageFromBusiness(profile(), { approved: { assetUrls: [LOGO] }, now: NOW });
    expect(approved.editorData.content[0].props.logo).toBe(LOGO);
  });

  it('leaves out a testimonial until permission is recorded, then includes it', () => {
    const p = profile();
    const without = buildPageFromBusiness(p, { now: NOW });
    expect(types(without.editorData)).not.toContain('QuoteCard');
    expect(without.skipped.find((s) => s.section === 'testimonials').reason).toMatch(/permission/);
    expect(types(buildPageFromBusiness(p, { approved: { testimonials: [0] }, now: NOW }).editorData)).toContain('QuoteCard');
    const granted = JSON.parse(JSON.stringify(p)); granted.testimonials[0].value.permission = 'granted';
    expect(types(buildPageFromBusiness(granted, { now: NOW }).editorData)).toContain('QuoteCard');
  });

  it('shows an offer only while it is fresh', () => {
    const p = emptyProfile('https://shop.example/');
    p.businessName = sourced('Shop', { sourceUrl: 'https://shop.example/', method: 'jsonld', discoveredAt: T });
    p.offers = [sourced({ title: '20% off this week', freshness: 'unknown' }, { sourceUrl: 'https://shop.example/offers', method: 'text', discoveredAt: T })];
    expect(JSON.stringify(buildPageFromBusiness(p, { now: NOW }).editorData)).toContain('20% off this week'); // 2 hours old: fresh
    const week = NOW + 3 * 24 * 3600 * 1000;
    const stale = buildPageFromBusiness(p, { now: week });
    expect(JSON.stringify(stale.editorData)).not.toContain('20% off');
    expect(stale.skipped.find((s) => s.section === 'offers').reason).toMatch(/day old/);
  });

  it('still returns a valid draft for a business we know almost nothing about, and says what is missing', () => {
    const r = buildPageFromBusiness(normalizeBeam(BEAM_TODAY, { now: T }), { now: NOW });
    expect(sanitizeEditorData(r.editorData)).not.toBeNull();
    expect(r.editorData.content[0].props.brand).toBe('Your business');
    expect(r.warnings.join(' ')).toMatch(/No business name/);
    for (const s of ['services', 'products', 'testimonials', 'faqs', 'locations']) expect(r.skipped.map((x) => x.section)).toContain(s);
    expect(r.editorData.content.some((c) => c.type === 'ContactBand')).toBe(true); // the page can still collect leads
  });

  it('never invents sections it has no facts for', () => {
    const r = buildPageFromBusiness(emptyProfile('https://x.example/'), { now: NOW });
    expect(types(r.editorData)).not.toEqual(expect.arrayContaining(['FeaturesCard']));
    expect(types(r.editorData)).not.toContain('QuoteCard');
    expect(types(r.editorData)).not.toContain('FaqCard');
  });

  it('only accepts https booking and purchase links', () => {
    const bad = buildPageFromBusiness(profile(), { bookingUrl: 'javascript:alert(1)', purchaseUrl: 'http://shop.example/', now: NOW });
    expect(JSON.stringify(bad.editorData)).not.toContain('javascript:');
    expect(JSON.stringify(bad.editorData)).not.toContain('http://shop.example');
    const ok = buildPageFromBusiness(profile(), { bookingUrl: 'https://cal.example/acme', now: NOW });
    expect(ok.editorData.content[0].props.ctaUrl).toBe('https://cal.example/acme');
  });
});

describe('matchFont', () => {
  it('uses an offered font as it is, a compatible one when it is not, and the design default otherwise', () => {
    expect(matchFont('Inter')).toMatchObject({ key: 'inter', exact: true });
    expect(matchFont('Playfair Display')).toMatchObject({ key: 'playfair', exact: true });
    expect(matchFont('Proxima Nova')).toMatchObject({ key: 'montserrat', exact: false });
    expect(matchFont('Georgia, serif').key).toBe('lora');
    expect(matchFont('Totally Custom Brand Font')).toMatchObject({ key: '', exact: false });
    expect(matchFont('')).toMatchObject({ key: '' });
  });
  it('measures contrast', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 1);
  });
});

describe('recommendTemplates', () => {
  const named = (name, services = []) => { const p = emptyProfile('https://x.example/'); p.businessName = sourced(name, { sourceUrl: 'https://x.example/', method: 'jsonld', discoveredAt: T }); p.services = services.map((s) => sourced({ name: s }, { sourceUrl: 'https://x.example/s', method: 'jsonld', discoveredAt: T })); return p; };

  it('every design it can recommend exists in the editor', () => {
    const real = new Set(EDITABLE_TEMPLATES.map((t) => t.id));
    for (const id of Object.keys(DESIGN_INDEX)) expect(real.has(id), id).toBe(true);
  });

  it('puts the made-for design first when one exists', () => {
    const top = recommendTemplates(profile(), { industry: 'plumbing' })[0];
    expect(top.designClass).toBe('pc-plumbing');
    expect(top.level).toBe('exact');
    expect(top.reasons.join(' ')).toMatch(/plumbing/);
  });

  it('gives a locksmith home-service pages although no locksmith page exists', () => {
    const rec = recommendTemplates(named('Quick Lock', ['Lockout service']), { industry: 'locksmith' });
    expect(rec.length).toBeGreaterThan(3);
    expect(rec[0].level).toBe('group');
    expect(rec[0].reasons.join(' ')).toMatch(/home services/);
    expect(rec.map((r) => r.designClass)).toContain('pc-plumbing');
  });

  it('falls back to general local-business pages for a business no keyword fits', () => {
    const rec = recommendTemplates(named('Zorblax Holdings'), {});
    expect(rec.length).toBeGreaterThan(0);
    expect(rec.every((r) => r.level === 'general')).toBe(true);
    expect(rec[0].reasons.join(' ')).toMatch(/general-purpose/);
  });

  it('warns about content a design shows that the business cannot supply', () => {
    const top = recommendTemplates(profile(), { industry: 'plumbing', hasVideo: false })[0];
    expect(top.warnings.join(' ')).toMatch(/testimonials/);
    expect(top.warnings.join(' ')).toMatch(/video/);
    const ok = recommendTemplates(profile(), { industry: 'plumbing', hasVideo: true, testimonialsAvailable: 2 })[0];
    expect(ok.warnings.join(' ')).not.toMatch(/testimonials/);
  });

  it('is deterministic and uses tone only to break ties', () => {
    const a = recommendTemplates(profile(), { industry: 'restaurant', tone: 'bold' }).map((r) => r.id);
    expect(recommendTemplates(profile(), { industry: 'restaurant', tone: 'bold' }).map((r) => r.id)).toEqual(a);
    expect(a[0]).toBe('editable-pd-restaurant');
  });
});

describe('prePublishChecks', () => {
  const page = () => buildPageFromBusiness(profile(), { approved: { assetUrls: [LOGO, VAN] }, now: NOW }).editorData;

  it('passes a generated page with no blocking errors', () => {
    const r = prePublishChecks(page());
    expect(r.errors).toBe(0);
    expect(r.ok).toBe(true);
  });

  it('every menu link and button on a generated page points at a section the page really has', () => {
    const d = page();
    expect(d.content[0].props.links.length).toBeGreaterThan(0);
    expect(prePublishChecks(d).issues.filter((i) => i.code === 'missing-anchor')).toEqual([]);
    const targets = []; walk(d.content, (c) => { if (c.props?.anchor) targets.push(c.props.anchor); });
    for (const l of d.content[0].props.links) expect(targets).toContain(l.url.slice(1));
  });

  it('blocks an unsafe link and a link to a section that does not exist', () => {
    const d = page(); d.content.push({ type: 'CtaBar', props: { id: 'x', text: '', label: 'Go', url: 'javascript:alert(1)' } });
    d.content.push({ type: 'CtaBar', props: { id: 'y', text: '', label: 'Go', url: '#nowhere' } });
    const r = prePublishChecks(d);
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['unsafe-link', 'missing-anchor']));
  });

  it('warns about missing alt text, long text, and personal details without a fallback', () => {
    const d = page();
    d.content.push({ type: 'PageImage', props: { id: 'p', src: 'https://a.example/x.jpg', alt: '' } });
    d.content[1].props.headline = `{{firstname}} ${'x'.repeat(100)} {{nonsense|a}}`;
    const codes = prePublishChecks(d).issues.map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(['missing-alt', 'long-text', 'token-no-fallback', 'unknown-token']));
  });

  it('flags an unlabelled form field and a missing closing brace as errors', () => {
    const d = page();
    d.content.find((c) => c.type === 'ContactBand').props.fields.push({ key: 'zip', label: '', type: 'text' });
    d.content[1].props.subhead = 'Hello {{firstname|there';
    const r = prePublishChecks(d);
    expect(r.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['unlabelled-field', 'broken-token']));
    expect(r.errors).toBeGreaterThanOrEqual(2);
  });

  it('warns when the accent or text colour is hard to read on the background', () => {
    const d = page(); d.root.props.accent = '#fafafa'; d.root.props.text = '#cccccc';
    expect(prePublishChecks(d).issues.filter((i) => i.code === 'low-contrast').length).toBe(2);
  });

  it('warns when a page cannot collect leads', () => {
    const d = page(); d.content = d.content.filter((c) => c.type !== 'ContactBand');
    expect(prePublishChecks(d).issues.map((i) => i.code)).toContain('no-form');
  });
});
