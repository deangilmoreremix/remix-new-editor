import { describe, it, expect } from 'vitest';
import { localizeNumbers } from '../speechLocale.js';
import { translateScenes, splitScenes } from '../speechTranslate.js';


describe('localizeNumbers (TRN-029)', () => {
  const src = 'We served 12,500 clients, rated 3.5 stars, call 555.010.0199, v1.2.3, only $49.99, total 1,234,567.89.';
  it('rewrites English numbers the Spanish way and keeps the digits', () => {
    const r = localizeNumbers('Atendimos 12,500 clientes, 3.5 estrellas, 555.010.0199, v1.2.3, 49,99 US$, total 1,234,567.89.', src, 'en', 'es');
    expect(r.text).toBe('Atendimos 12.500 clientes, 3,5 estrellas, 555.010.0199, v1.2.3, 49,99 US$, total 1.234.567,89.');
    expect(r.changes.map((c) => c.to)).toEqual(['12.500', '3,5', '1.234.567,89']);
  });
  it('leaves a number alone when the translation did not keep it as written, or the languages agree', () => {
    expect(localizeNumbers('3,5 estrellas', 'rated 3.5 stars', 'en', 'es').changes).toEqual([]);
    expect(localizeNumbers('12,500 clients', '12,500 clients', 'en', 'ja').text).toBe('12,500 clients');
    expect(localizeNumbers('12,500', '12,500', 'en', 'en').changes).toEqual([]);
  });
  it('never changes a phone number, a version or an ambiguous 1,5,0', () => {
    const r = localizeNumbers('555.010.0199 v1.2.3 1,5,0', '555.010.0199 v1.2.3 1,5,0', 'en', 'de');
    expect(r.changes).toEqual([]);
  });
  it('reads a French source back to English', () => {
    expect(localizeNumbers('We have 12\u00a0500 and 3,5', 'Nous avons 12\u00a0500 et 3,5', 'fr', 'en').text).toBe('We have 12,500 and 3.5');
  });
});

describe('translateScenes (TRN-011)', () => {
  const fake = (run) => ({ id: 'opus-mt', label: 'fake', sizeMB: () => 1, memoryMB: 1, availability: async () => 'ready', translate: async (texts) => texts.map(run) });
  const dict = (t) => t.replace('Hello Sarah.', 'Hola Sarah.').replace('We served 12,500 clients, rated 3.5.', 'Atendimos 12,500 clientes, 3.5.').replace('Call now.', 'Llama ya.');
  it('splits on blank lines and keeps the exact separators', () => {
    const { blocks, seps } = splitScenes('One.\n\nTwo.\n  \n\nThree.');
    expect(blocks).toEqual(['One.', 'Two.', 'Three.']);
    expect(seps).toHaveLength(2);
  });
  it('translates each scene on its own, in order, keeps the scene count and the blank lines, and localizes numbers', async () => {
    const sent = []; const seen = [];
    const provider = fake((t) => { sent.push(t); return dict(t); });
    const r = await translateScenes({ text: 'Hello Sarah.\n\nWe served 12,500 clients, rated 3.5.\n\nCall now.', from: 'en', to: 'es', providers: [provider], useMemory: false, localize: true, onScene: (s) => seen.push(s.index) });
    expect(r.scenes).toHaveLength(3);
    expect(r.text).toBe('Hola Sarah.\n\nAtendimos 12.500 clientes, 3,5.\n\nLlama ya.');
    expect(seen).toEqual([1, 2, 3]);
    expect(sent.some((t) => t.includes('Sarah') && t.includes('Call'))).toBe(false);
    expect(r.formats.map((f) => f.to)).toEqual(['12.500', '3,5']);
  });
  it('stops on a cancelled run and returns nothing half translated', async () => {
    const ac = new AbortController(); ac.abort();
    await expect(translateScenes({ text: 'A.\n\nB.', from: 'en', to: 'es', providers: [fake((t) => t)], signal: ac.signal, useMemory: false })).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('amounts survive being written the local way', () => {
  it('accepts "1.234,50" for a protected "1,234.50" but still rejects a changed amount', async () => {
    const { lostAmounts, protect } = await import('../../../../features/personalization/shared/personalization/localAI/speech/protectedTokens.ts');
    const p = protect('A year costs 1,234.50 dollars.');
    expect(lostAmounts('Un año cuesta 1.234,50 dólares.', p)).toEqual([]);
    expect(lostAmounts('Un año cuesta 1,234.50 dólares.', p)).toEqual([]);
    expect(lostAmounts('Un año cuesta 1.234,5 dólares.', p)).toHaveLength(1);
    expect(lostAmounts('Un año cuesta 234,50 dólares.', p)).toHaveLength(1);
  });
});
