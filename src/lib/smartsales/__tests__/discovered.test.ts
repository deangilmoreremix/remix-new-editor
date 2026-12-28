import { describe, expect, it } from 'vitest';
import { briefingFromProfile } from '../briefing';
import { DISCOVERED_TOTAL_MAX, discoveredFromBriefing, encodeDiscovered, sanitizeDiscovered } from '../discovered';
import { practiceContext, withContext } from '../../smartsalesContext';

describe('discovered facts for Advanced AI', () => {
  it('labels website facts discovered and assumptions simulated', () => {
    const b = briefingFromProfile({ services: [{ name: 'Whitening' }, { name: 'Implants' }], offers: [{ name: 'Free check-up' }] }, { name: 'Smile Dental', website: 'https://www.smile.example/about' })!;
    b.facts.push({ text: 'Probably busy on Mondays', provenance: 'assumed' });
    const d = discoveredFromBriefing(b)!;
    expect(d.name).toBe('Smile Dental');
    expect(d.website).toBe('smile.example');
    expect(d.items[0].text).toMatch(/^Services/);
    expect(d.items.find((i) => i.text.includes('Mondays'))?.source).toBe('simulated');
    expect(d.items.filter((i) => i.source === 'discovered').length).toBeGreaterThan(0);
  });

  it('drops emails, phones, keys, tokens and credentialed urls', () => {
    const d = sanitizeDiscovered({
      name: 'Smile Dental', website: 'https://u:p@smile.example',
      items: [
        { text: 'mail me at owner@smile.example', source: 'discovered' },
        { text: 'call +1 (555) 123-4567', source: 'discovered' },
        { text: 'sk-proj-abcdefghijklmnop1234', source: 'discovered' },
        { text: 'Bearer abc.def', source: 'discovered' },
        { text: 'Offers whitening', source: 'discovered' },
      ],
    })!;
    expect(d.website).toBeUndefined();
    expect(d.items).toEqual([{ text: 'Offers whitening', source: 'discovered' }]);
  });

  it('strips control characters, caps items and the total, defaults unknown source to simulated', () => {
    const items = Array.from({ length: 20 }, (_, i) => ({ text: `Fact ${i}\u0000 ${'a'.repeat(400)}`, source: 'weird' }));
    const d = sanitizeDiscovered({ name: 'X\nCo', items, extra: 'ignored' })!;
    expect(d.name).toBe('X Co');
    expect(d.items.length).toBeLessThanOrEqual(6);
    expect(d.items.every((i) => i.source === 'simulated' && i.text.length <= 160 && !i.text.includes('\u0000'))).toBe(true);
    expect(JSON.stringify(d).length).toBeLessThanOrEqual(DISCOVERED_TOTAL_MAX);
    expect(sanitizeDiscovered('{bad')).toBeNull();
    expect(sanitizeDiscovered({ items: [] })).toBeNull();
  });

  it('rides the existing context channel as one query parameter', () => {
    const discovered = { name: 'Smile Dental', items: [{ text: 'Offers whitening', source: 'discovered' }] };
    const ctx = practiceContext({ source: 'leadfinder', businessName: 'Smile Dental', discovered });
    expect(JSON.parse(ctx.discovered!)).toEqual(discovered);
    const url = new URL(withContext('https://pod.example/x?token=t', ctx));
    expect(JSON.parse(url.searchParams.get('discovered')!).name).toBe('Smile Dental');
    expect(practiceContext({ discovered }).discovered).toBeUndefined();
    expect(encodeDiscovered(null)).toBe('');
  });
});
