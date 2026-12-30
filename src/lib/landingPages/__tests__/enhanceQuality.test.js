// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { checkPage, criticalIssues, auditDocument, mergeReports } from '../enhance/qualityGate.js';
import { TEMPLATES } from '../templates.js';

const page = { video_url: 'https://cdn.example/v.mp4' };
const mk = (props, type = 'TextBlock') => ({ root: { props: { background: '#ffffff', text: '#0f172a', accent: '#2563eb' } }, content: [{ type, props: { id: 'x1', ...props } }] });

describe('checkPage (VP-044, VP-134)', () => {
  it('no shipped design is blocked by a critical rule (regression for existing pages)', () => {
    const blocked = TEMPLATES.filter((t) => t.editorData).map((t) => ({ id: t.id, c: checkPage({ puck: t.editorData, page, templateId: t.id }).critical })).filter((x) => x.c.length);
    expect(blocked).toEqual([]);
  });
  it('flags an empty page as critical', () => {
    expect(checkPage({ puck: { content: [], root: { props: {} } }, page }).critical[0].rule).toBe('empty-page');
    expect(checkPage({ puck: null }).ok).toBe(false);
  });
  it('flags broken tokens as critical and unknown tokens as advice', () => {
    expect(checkPage({ puck: mk({ title: 'Hi {{firstname' }), page }).critical.map((i) => i.rule)).toEqual(['broken-token']);
    const r = checkPage({ puck: mk({ title: 'Hi {{nickname|there}} {{firstname|you}}' }), page });
    expect(r.ok).toBe(true);
    expect(r.warnings.map((i) => i.rule)).toContain('unknown-token');
    expect(checkPage({ puck: mk({ title: 'Hi {{firstname}}' }), page }).issues.map((i) => i.rule)).toContain('token-no-fallback');
  });
  it('does not read the "}}" closing a nested cue object in the cues JSON text as a broken {{token}}', () => {
    const cues = JSON.stringify([{ id: 'c1', type: 'cta', start: 2, label: 'Book', action: { type: 'link', url: 'https://ok.example/x' } }, { id: 'c2', type: 'chapter', start: 0, label: 'Intro' }]);
    expect(cues).toContain('}}');
    const r = checkPage({ puck: mk({ headline: 'Plain headline', cues }), page });
    expect(r.critical).toEqual([]);
    expect(r.issues.map((i) => i.rule)).not.toContain('broken-token');
  });
  it('still flags a real broken token inside cue text and in plain text next to cues', () => {
    const cues = JSON.stringify([{ id: 'c1', type: 'cta', start: 2, label: 'Hi {{firstname', action: { type: 'link', url: 'https://ok.example/x' } }]);
    expect(checkPage({ puck: mk({ headline: 'Plain', cues }), page }).critical.map((i) => i.rule)).toEqual(['broken-token']);
    expect(checkPage({ puck: mk({ headline: 'Hi {{firstname', cues: '[{"a":{"b":1}}]' }), page }).critical.map((i) => i.rule)).toEqual(['broken-token']);
    expect(checkPage({ puck: mk({ title: 'Stray }} braces' }), page }).critical.map((i) => i.rule)).toEqual(['broken-token']);
  });
  it('blocks dangerous links, warns on dead ones, allows tokens and anchors', () => {
    expect(checkPage({ puck: mk({ url: 'javascript:alert(1)' }, 'CtaBar'), page }).critical[0].rule).toBe('dangerous-link');
    expect(checkPage({ puck: mk({ url: 'data:text/html,x' }, 'CtaBar'), page }).critical).toHaveLength(1);
    expect(checkPage({ puck: mk({ url: 'example.com' }, 'CtaBar'), page }).warnings.map((i) => i.rule)).toContain('bad-link');
    expect(checkPage({ puck: mk({ url: '#lead' }, 'CtaBar'), page }).issues.filter((i) => /link/.test(i.rule))).toHaveLength(0);
    expect(checkPage({ puck: mk({ url: 'https://ok.example/x' }, 'CtaBar'), page }).issues.filter((i) => /link/.test(i.rule))).toHaveLength(0);
  });
  it('checks contrast: unreadable text blocks, weak text warns', () => {
    const bad = mk({}); bad.root.props.text = '#fafafa';
    expect(checkPage({ puck: bad, page }).critical[0].rule).toBe('contrast');
    const weak = mk({}); weak.root.props.text = '#777777';
    const r = checkPage({ puck: weak, page });
    expect(r.ok).toBe(true);
    expect(r.warnings.find((i) => i.rule === 'contrast')).toBeTruthy();
  });
  it('warns on missing alt, missing media, placeholder text, second Hero, form without consent', () => {
    const p = { root: { props: {} }, content: [{ type: 'PageImage', props: { id: 'i', src: 'https://a/x.jpg', alt: '' } }, { type: 'Hero', props: { id: 'h1', headline: 'Lorem ipsum', formFields: [{ key: 'email', type: 'email' }] } }, { type: 'Hero', props: { id: 'h2' } }] };
    const rules = checkPage({ puck: p, page: {} }).issues.map((i) => i.rule);
    expect(rules).toEqual(expect.arrayContaining(['missing-alt', 'missing-media', 'placeholder-text', 'multiple-main-headings', 'form-consent']));
  });
  it('reports sample content and unreviewed or rejected imports', () => {
    const t = TEMPLATES.find((x) => x.sampleTypes?.length);
    expect(checkPage({ puck: t.editorData, page, templateId: t.id }).issues.some((i) => i.rule === 'sample-content')).toBe(true);
    const r = checkPage({ puck: mk({}), page, imports: [{ path: 'x1#src', rights: 'unreviewed' }, { path: 'x1#logo', rights: 'rejected' }] });
    expect(r.issues.map((i) => i.rule)).toEqual(expect.arrayContaining(['unreviewed-rights', 'rejected-asset']));
    expect(r.ok).toBe(false);
    expect(criticalIssues(r.issues)).toHaveLength(1);
  });
});

describe('auditDocument (VP-042, VP-043)', () => {
  const render = (html) => { document.body.innerHTML = html; return auditDocument(document, window); };
  it('reports missing alt, unnamed controls, unlabeled inputs, heading skips and multiple h1', () => {
    const r = render('<div data-puck-component="c1"><img src="https://a/x.jpg"><a href="/x"></a><button></button><input type="text"><h1>A</h1><h1>B</h1><h4>C</h4></div>');
    const rules = r.issues.map((i) => i.rule);
    expect(rules).toEqual(expect.arrayContaining(['img-alt-missing', 'no-accessible-name', 'form-label', 'multiple-h1', 'heading-skip']));
    expect(r.issues.find((i) => i.rule === 'img-alt-missing').componentId).toBe('c1');   // lets the editor jump to the block
  });
  it('is quiet for an accessible fragment', () => {
    const r = render('<main><h1>Title</h1><h2>Sub</h2><img src="https://a/x.jpg" alt="x"><a href="/x">Read more</a><label for="e">Email</label><input id="e" type="email"></main>');
    expect(r.issues).toEqual([]);
  });
  it('flags low-contrast text from computed styles', () => {
    const r = render('<div style="background:#ffffff"><p style="color:#cccccc">Faint</p></div>');
    expect(r.issues.some((i) => i.rule === 'text-contrast')).toBe(true);
    expect(render('<div style="background:#ffffff"><p style="color:#111111">Dark</p></div>').issues.some((i) => i.rule === 'text-contrast')).toBe(false);
  });
  it('flags horizontal overflow when the layout engine reports it', () => {
    document.body.innerHTML = '<p>x</p>';
    const win = { innerWidth: 390, getComputedStyle: window.getComputedStyle.bind(window) };
    const doc = { documentElement: { scrollWidth: 700, clientWidth: 390 }, querySelectorAll: () => [] };
    expect(auditDocument(doc, win).issues[0].rule).toBe('horizontal-overflow');
  });
  it('merges reports without duplicates', () => {
    const a = checkPage({ puck: null }); const m = mergeReports(a, a);
    expect(m.issues).toHaveLength(1);
  });
});
