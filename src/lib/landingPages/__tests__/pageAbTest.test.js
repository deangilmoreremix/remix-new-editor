import { describe, it, expect } from 'vitest';
import { variantForSession, assignVariant, abResults, sanitizeAbTest, applyPageVariant, applyPageVariantToEditor, getSessionId } from '../pageAbTest.js';

const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) }; };

describe('assignment', () => {
  it('is stable for the same id and page', () => {
    for (let i = 0; i < 50; i++) expect(variantForSession(`s${i}`, 'p')).toBe(variantForSession(`s${i}`, 'p'));
  });
  it('is roughly balanced across 1000 ids', () => {
    const b = Array.from({ length: 1000 }, (_, i) => variantForSession(`id-${i}-${(i * 7919).toString(16)}`, 'page1')).filter((v) => v === 'B').length;
    expect(b).toBeGreaterThan(430); expect(b).toBeLessThan(570);
  });
  it('a returning visitor keeps their version; blocked storage still returns A or B', () => {
    const st = memory();
    const first = assignVariant('page1', { storage: st });
    for (let i = 0; i < 5; i++) expect(assignVariant('page1', { storage: st })).toBe(first);
    expect(getSessionId(st)).toBe(getSessionId(st));
    const blocked = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
    expect(['A', 'B']).toContain(assignVariant('page1', { storage: blocked }));
  });
});

describe('text', () => {
  const ab = sanitizeAbTest({ enabled: true, headlineB: 'New headline', ctaLabelB: 'Go' });
  it('B overrides, A and an inactive test do not; never mutates', () => {
    const cfg = { headline: 'Old', cta: { label: 'Book', url: 'https://x.y' } };
    expect(applyPageVariant(cfg, ab, 'A')).toBe(cfg);
    const b = applyPageVariant(cfg, ab, 'B');
    expect(b).toMatchObject({ headline: 'New headline', cta: { label: 'Go', url: 'https://x.y' } });
    expect(cfg.headline).toBe('Old');
    expect(applyPageVariant(cfg, sanitizeAbTest({ enabled: true }), 'B')).toBe(cfg);
    const d = { content: [{ type: 'Hero', props: { headline: 'Old' } }, { type: 'VideoPlayer', props: { ctaLabel: 'Book' } }] };
    const e = applyPageVariantToEditor(d, ab, 'B');
    expect(e.content[0].props.headline).toBe('New headline'); expect(e.content[1].props.ctaLabel).toBe('Go'); expect(d.content[0].props.headline).toBe('Old');
  });
  it('sanitizes malformed settings', () => {
    expect(sanitizeAbTest(null)).toEqual({ enabled: false, headlineB: '', ctaLabelB: '' });
    expect(sanitizeAbTest({ enabled: 'yes', headlineB: 'x'.repeat(999) }).headlineB).toHaveLength(200);
  });
});

describe('results', () => {
  it('warns when under 100 views per version and names no winner', () => {
    const r = abResults({ views_a: 40, views_b: 60, cta_a: 1, cta_b: 30 });
    expect(r.rows.every((x) => x.smallSample)).toBe(true);
    expect(r.winner).toBeNull(); expect(r.message).toMatch(/Sample too small/);
  });
  it('still no winner between 100 and 500 views', () => {
    const r = abResults({ views_a: 300, views_b: 300, cta_a: 10, cta_b: 90 });
    expect(r.winner).toBeNull(); expect(r.message).toMatch(/No winner yet/);
  });
  it('names a winner only with 500+ views each and a significant gap', () => {
    expect(abResults({ views_a: 600, views_b: 600, cta_a: 30, cta_b: 90 }).winner).toBe('B');
    expect(abResults({ views_a: 600, views_b: 600, cta_a: 60, cta_b: 62 }).winner).toBeNull();
  });
  it('handles empty and nonsense counts', () => {
    expect(abResults().winner).toBeNull();
    expect(abResults({ views_a: -5, cta_a: 'x', views_b: 10, cta_b: 99 }).rows[1].ctaClicks).toBeLessThanOrEqual(10);
  });
});
