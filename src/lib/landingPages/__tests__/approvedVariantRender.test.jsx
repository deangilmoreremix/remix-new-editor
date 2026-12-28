// @vitest-environment jsdom
// VO-10 slice B, end to end on the real page components: the approved variables (variantFields; RNE has no personal-page builder yet) -> the server's allow-list -> applyVariantToPuck -> the real Puck render.
import { describe, it, expect, vi } from 'vitest';

vi.hoisted(() => { globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; });
import { renderToString } from 'react-dom/server';
import { Render } from '@page-editor/core';
import { filterHiddenSections } from '../editor/visibilityRules.js';
import { sanitizeVariant, applyVariantToPuck } from '../enhance/variants.js';
import { editorConfig } from '../editor/config.jsx';
import { PageContext } from '../editor/context.js';
import { sanitizeEditorData } from '../templates.js';
import { approveVar, rejectVar, variantFields } from '../../outreach/research/approvedVars.js';

const data = () => ({
  root: { props: { accent: '#2563eb', background: '#ffffff' } },
  content: [
    { type: 'Hero', props: { id: 'hero', headline: 'GENERIC-HEADLINE', subhead: 'generic sub', buttons: [], formFields: [], showForm: 'no' } },
    { type: 'ContactDetails', props: { id: 'cd', title: 'Contact us', name: '', protect: 'no', items: [{ kind: 'phone', label: 'Phone', text: 'SENDER-PHONE-0000', to: 'tel:+10000000000' }] } },
  ],
});
const NOW = Date.parse('2026-12-01T12:00:00.000Z'); const T = '2026-12-01T10:00:00.000Z';
const rec = () => ({ contactId: '1', identity: 'acme-plumbing.example', status: 'complete', approved: { businessName: 'Acme Plumbing' }, overrides: {}, rejectedAssets: [], snapshot: { ref: 'acme-plumbing.example', at: T } });
const src = (u) => ({ sourceUrl: `https://acme-plumbing.example/${u}`, readAt: T });

// What the server does for one personal link: the stored variant is re-sanitized, applied to a copy of the page, then rendered.
const serve = (stored) => {
  const v = sanitizeVariant(stored);
  const puck = Object.keys(v).length ? (sanitizeEditorData(applyVariantToPuck(data(), v, { now: NOW }).data) || data()) : data();
  const d = filterHiddenSections(puck, { tokens: {}, personalLink: true, now: NOW });
  return renderToString(<PageContext.Provider value={{ page: { id: 'p1', video_url: 'https://cdn.test/page.mp4', title: 't' }, tokens: {}, personalLink: true, now: NOW, handlers: {}, preview: false }}><Render config={editorConfig} data={d} /></PageContext.Provider>);
};
const variantFor = (r) => variantFields(r, { now: NOW }).fields;
const ok = (x) => { expect(x.ok, x.reason).toBe(true); return x.research; };

describe('a personalised page shows approved variables only', () => {
  let a = { 1: rec() };
  a = ok(approveVar(a, '1', 'price', { value: '$1,200.00', ...src('p') }));
  a = ok(approveVar(a, '1', 'phone', { value: '+1 813 555 0100', ...src('contact') }));
  a = ok(approveVar(a, '1', 'email', { value: 'info@acme-plumbing.example', typed: true }));
  a = ok(approveVar(a, '1', 'brandColor', { value: '#0a5d3a', ...src('brand') }));
  a = ok(approveVar(a, '1', 'headline', { value: 'Plumbing done right', ...src('') }));
  // approved only partly: the address was rejected, the call-to-action text never looked at
  a = ok(rejectVar(a, '1', 'address', { value: '12 Main St, Tampa FL', ...src('contact') }));
  const htmlA = serve(variantFor(a['1']));
  const htmlNone = serve(variantFor(rec()));
  const htmlBare = serve({});

  it('the approved price, contact facts, headline and colour are on the page, with tel: and mailto: links made from the validated values', () => {
    expect(htmlA).toContain('$1,200.00'); expect(htmlA).toContain('Plumbing done right');
    expect(htmlA).toContain('+1 813 555 0100'); expect(htmlA).toContain('href="tel:+18135550100"');
    expect(htmlA).toContain('info@acme-plumbing.example'); expect(htmlA).toContain('href="mailto:info@acme-plumbing.example"');
    expect(htmlA).toContain('#0a5d3a');
    expect(htmlA).not.toContain('SENDER-PHONE-0000');
  });
  it('the rejected address and the never-approved call-to-action text and links are absent', () => {
    expect(htmlA).not.toContain('12 Main St'); expect(htmlA).not.toMatch(/Main St|Tampa/);
    expect(htmlA).not.toMatch(/\[add:/); // a published page never shows a gap marker
  });
  it('a prospect with nothing approved gets the generic page: none of the values appear', () => {
    for (const html of [htmlNone, htmlBare]) {
      for (const m of ['$1,200', '555 0100', 'info@acme', 'Plumbing done right', '#0a5d3a']) expect(html).not.toContain(m);
      expect(html).toContain('SENDER-PHONE-0000');
    }
  });
});
