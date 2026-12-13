import { describe, it, expect } from 'vitest';
import { translateLine } from '../speechTranslate.js';

const line = 'Hi {{firstName}}, welcome to Acme Dental at https://acme.example. Save $50 today.';
describe('translateLine', () => {
  it('protects tokens, URLs and brand terms through translation and puts them back', async () => {
    let sent = '';
    const r = await translateLine({
      text: line, from: 'en', to: 'es', terms: ['Acme Dental'],
      translators: { browser: async () => null, local: async (t) => { sent = t; return t.replace('Hi', 'Hola').replace('welcome to', 'bienvenido a').replace('at', 'en').replace('Save $50 today.', 'Ahorra $50 hoy.'); } },
    });
    expect(sent).not.toMatch(/firstName|acme|Acme/);
    expect(r.text).toBe('Hola {{firstName}}, bienvenido a Acme Dental en https://acme.example. Ahorra $50 hoy.');
    expect(r.engine).toBe('m2m100');
  });
  it('uses the browser translator when it has the pair', async () => {
    const r = await translateLine({ text: 'Hello {{firstName}}', from: 'en', to: 'fr', translators: { browser: async (t) => t.replace('Hello', 'Bonjour') } });
    expect(r).toEqual({ text: 'Bonjour {{firstName}}', engine: 'browser' });
  });
  it('rejects a translation that lost a token instead of speaking a corrupted name', async () => {
    await expect(translateLine({ text: 'Hi {{firstName}}', from: 'en', to: 'de', translators: { browser: async () => 'Hallo' } })).rejects.toThrow(/rejected/);
  });
  it('asks before downloading the local model and stops when declined', async () => {
    const storage = { getItem: () => null, setItem: () => {} };
    await expect(translateLine({ text: 'Hello', from: 'en', to: 'es', storage, translators: { browser: async () => null }, confirmDownload: async () => false })).rejects.toThrow(/not downloaded/);
  });
  it('does nothing for the same language or empty text', async () => {
    expect(await translateLine({ text: 'x', from: 'en', to: 'en' })).toEqual({ text: 'x', engine: 'none' });
  });
});
