import { describe, it, expect } from 'vitest';
import { SCRIPT_TYPES, planScript, writeScript, autoScript, chooseScriptType, renderScriptGen, scriptGenVariants, shortenToScene, expandToScene, wordBudgetFor, cleanFacts } from '../speechScriptTypes.js';

const facts = { business: 'Acme Dental', what: 'family dentistry', audience: 'busy parents', benefit: 'visits that fit around school hours', offer: 'a free whitening consultation', cta: 'Book this week', site: 'acmedental.example', phone: '555 0100' };
const mk = (o) => ({ id: Math.random().toString(36).slice(2), ...o });

describe('script types', () => {
  it('has the eight types', () => {
    expect(SCRIPT_TYPES.map((t) => t.id)).toEqual(['marketing', 'product', 'service', 'outreach', 'vsl', 'educational', 'testimonial', 'cta']);
  });
  it('every type writes only from typed facts and keeps names, offer and call to action exactly', () => {
    for (const t of SCRIPT_TYPES) {
      const { segments } = writeScript(t.id, { ...facts, problem: 'long waits', steps: 'Pick a time\nCome in', topic: 'how a check up works', testimonial: 'They were kind and quick.', author: 'Maria' }, mk);
      const text = segments.map((s) => s.text).join(' ');
      if (t.id === 'cta') { expect(text).toContain('Book this week'); expect(text).toContain('acmedental.example'); }
      expect(text).not.toMatch(/\bbest\b|guarantee|#1|number one/i);
      for (const s of segments) { expect(s.approved).toBe(false); expect(s.gen.type).toBe('script'); }
    }
  });
  it('leaves out a sentence whose fact was not typed, and says what would make the script longer', () => {
    const r = planScript('marketing', { business: 'Acme Dental' });
    expect(r.slots.length).toBeLessThan(4);
    expect(r.missing.length).toBeGreaterThan(0);
  });
  it('outreach lines keep the person\'s tokens and carry a fallback', () => {
    const { segments } = writeScript('outreach', facts, mk);
    expect(segments.some((s) => /\{\{firstName\}\}|\{\{companyName\}\}/.test(s.text))).toBe(true);
    expect(segments.every((s) => !/\{\{/.test(s.fallback || '') )).toBe(true);
  });
  it('typed text cannot smuggle in a token', () => {
    const f = cleanFacts({ business: 'Acme {{secret}} Dental' });
    expect(f.business).not.toContain('{{');
  });
  it('one sentence can be written again with another wording and the same facts', () => {
    const { segments } = writeScript('marketing', facts, mk);
    const g = segments[0].gen;
    expect(scriptGenVariants(g)).toBeGreaterThan(1);
    const a = renderScriptGen(g, 0), b = renderScriptGen(g, 1);
    expect(a).not.toBe(b);
    expect(b).toContain('Acme Dental');
  });
  it('auto script picks a type from what was typed', () => {
    expect(chooseScriptType({ problem: 'long waits', offer: 'free' })).toBe('vsl');
    expect(chooseScriptType({ steps: 'a\nb', topic: 't' })).toBe('educational');
    expect(autoScript(facts, mk).segments.length).toBeGreaterThan(0);
  });
});

describe('scene-aware length', () => {
  const long = 'Welcome to Acme Dental, where we really are very happy to help families with simple and friendly dentistry. Book this week and get a free whitening consultation at acmedental.example today.';
  it('shortens to the scene and never removes protected facts', () => {
    const r = shortenToScene(long, 11, { facts });
    expect(r.changed).toBe(true); expect(r.fits).toBe(true);
    expect(r.words).toBeLessThanOrEqual(wordBudgetFor(11));
    for (const k of ['Acme Dental', 'Book this week', 'acmedental.example']) expect(r.text).toContain(k);
    const tight = shortenToScene(long, 6, { facts });
    expect(tight.fits).toBe(false); expect(tight.why).toMatch(/Nothing was cut off/);
    for (const k of ['Acme Dental', 'Book this week', 'acmedental.example']) expect(tight.text).toContain(k);
  });
  it('expands a short line only with typed facts', () => {
    const r = expandToScene('Welcome to Acme Dental.', 12, facts);
    expect(r.changed).toBe(true);
    for (const a of r.added) expect(['benefit', 'offer', 'call to action', 'website']).toContain(a);
    expect(r.text).not.toMatch(/guarantee|award|best/i);
    const nothing = expandToScene('Welcome to Acme Dental.', 12, {});
    expect(nothing.changed).toBe(false);
  });
});
