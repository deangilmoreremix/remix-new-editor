// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createKitStore, makeSavedKit, sanitizeKit, kitForPage, applySavedKit, KIT_LIMITS } from '../enhance/brandKits.js';

const kit = { version: 1, name: "Joe's Pizza", colors: ['#b91c1c', 'red', '#123'], fonts: ['Inter', 'Lora'], logoUrl: 'https://c/logo.png', tagline: 'Hot & fast', tone: 'friendly', sourceProfileRevision: 7, website: 'https://joes.example' };
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } }; };

describe('reusable brand kits (VP-031)', () => {
  it('keeps only hex colours, an https logo with no secret in it, and short text', () => {
    const c = sanitizeKit({ ...kit, logoUrl: 'https://c/l.png?token=abc' });
    expect(c.colors).toEqual(['#b91c1c']); expect(c.logoUrl).toBe(''); expect(sanitizeKit({ ...kit, logoUrl: 'http://c/l.png' }).logoUrl).toBe('');
    expect(c).not.toHaveProperty('sourceProfileRevision'); expect(c).not.toHaveProperty('website');
  });
  it('refuses to save an empty kit', () => { expect(makeSavedKit({ kit: { colors: [], fonts: [] }, name: 'x' }).ok).toBe(false); });
  it('saves, replaces by name (version 2), lists and deletes, privately per owner', () => {
    const st = mem(); const a = createKitStore(st, 'u1'); const b = createKitStore(st, 'u2');
    const r1 = a.save(makeSavedKit({ kit, name: 'Joe' }).kit); expect(r1.ok && r1.replaced).toBe(false);
    const r2 = a.save(makeSavedKit({ kit, name: 'joe' }).kit); expect(r2.replaced).toBe(true); expect(r2.kits).toHaveLength(1); expect(r2.kits[0].version).toBe(2);
    expect(b.read()).toEqual([]);
    expect(a.remove(r2.kits[0].id).kits).toEqual([]);
  });
  it('stops at the limit and survives hand-edited or broken storage', () => {
    const a = createKitStore(mem(), 'u');
    for (let i = 0; i < KIT_LIMITS.kits; i++) expect(a.save(makeSavedKit({ kit, name: `k${i}` }).kit).ok).toBe(true);
    expect(a.save(makeSavedKit({ kit, name: 'one more' }).kit).ok).toBe(false);
    const bad = mem(); bad.setItem(createKitStore(bad, 'u').key, '{not json'); expect(createKitStore(bad, 'u').read()).toEqual([]);
    const evil = mem(); evil.setItem(createKitStore(evil, 'u').key, JSON.stringify([{ id: 'k', name: 'E', kit: { colors: ['#00ff00', '<script>'], logoUrl: 'javascript:alert(1)' } }]));
    expect(createKitStore(evil, 'u').read()[0].kit).toMatchObject({ colors: ['#00ff00'], logoUrl: '' });
  });
  it('applies the accent and fonts to a page without touching other settings, and drops the profile link', () => {
    const saved = makeSavedKit({ kit, name: 'Joe' }).kit;
    const root = applySavedKit({ background: '#ffffff', accent: '#2563eb', other: 'keep' }, saved);
    expect(root).toMatchObject({ accent: '#b91c1c', other: 'keep' });
    expect(kitForPage(saved)).toMatchObject({ name: 'Joe', sourceProfileRevision: 0, colors: ['#b91c1c'] });
  });
});
