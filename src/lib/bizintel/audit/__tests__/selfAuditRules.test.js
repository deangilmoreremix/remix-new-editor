// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { pageModelFromEditor, selfAuditRules } from '../selfAuditRules.js';

const hero = (props = {}) => ({ type: 'Hero', props: { id: 'h1', headline: 'Hi', buttons: [], showForm: 'no', ...props } });
const ids = (m) => selfAuditRules(m).map((r) => r.id);
const page = (over = {}) => ({ title: 'Austin Roof Repair and Free Estimates | Smith', config: { publish: { metaDescription: 'Smith Roofing repairs and replaces roofs across Austin with free written estimates and a ten year warranty.', ogImage: 'https://x.test/og.png' } }, ...over });

describe('shared self-audit rules (SEO + conversion)', () => {
  it('flags missing title, description and share image', () => {
    const m = pageModelFromEditor({ editor: { content: [hero()] }, page: {} });
    expect(ids(m)).toEqual(expect.arrayContaining(['seo-title-missing', 'seo-description-missing', 'seo-share-image-missing']));
  });
  it('checks title and description length bands', () => {
    expect(ids(pageModelFromEditor({ editor: { content: [hero()] }, page: { title: 'T'.repeat(80), config: { publish: { metaDescription: 'short' } } } }))).toEqual(expect.arrayContaining(['seo-title-long', 'seo-description-short']));
  });
  it('flags no CTA, no form, and no phone or booking link; all advice only (never critical)', () => {
    const m = pageModelFromEditor({ editor: { content: [{ type: 'TextBlock', props: { id: 't', text: 'x' } }] }, page: page() });
    expect(ids(m)).toEqual(expect.arrayContaining(['conv-no-cta', 'conv-no-form', 'conv-no-phone-or-booking']));
    expect(selfAuditRules(m).every((r) => ['warning', 'info'].includes(r.level))).toBe(true);
  });
  it('is satisfied by a button, a lead form and a tel: or booking link', () => {
    const m = pageModelFromEditor({ editor: { content: [hero({ showForm: 'yes', formFields: [{ key: 'email', type: 'email' }], buttons: [{ label: 'Call', url: 'tel:+15125550100' }, { label: 'Book', url: 'https://calendly.com/x/y' }] })] }, page: page() });
    expect(m).toMatchObject({ formCount: 1, hasPhoneLink: true, hasBookingLink: true });
    expect(m.ctaCount).toBeGreaterThanOrEqual(2);
    expect(selfAuditRules(m)).toEqual([]);
  });
  it('counts pictures without alt text and sees components nested in other components', () => {
    const m = pageModelFromEditor({ editor: { content: [{ type: 'Grid', props: { id: 'g', items: [{ type: 'PageImage', props: { id: 'i', src: 'https://x/y.png', alt: '' } }] } }] }, page: page() });
    expect(m.imagesWithoutAlt).toBe(1);
    expect(ids(m)).toContain('seo-image-alt');
  });
});
