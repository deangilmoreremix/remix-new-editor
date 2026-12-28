import { describe, it, expect } from 'vitest';
import { detectLanguageLocal, detectSourceLanguage, localizeFormats, textDirection, cleanUnicode } from '../speechLocale.js';
import { memoryLookup, memoryStore, parseGlossary, applyGlossaryPlan, getGlossaryText, setGlossaryText } from '../translationMemory.js';
import { checkTokens, migrateLegacyTokens } from '../speechVars.js';
import { translateLine } from '../speechTranslate.js';

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
const canon = (n) => ({ first_name: 'firstName', 'First Name': 'firstName', firstName: 'firstName', businessName: 'businessName', company: 'companyName' }[n] || null);

describe('local language detection and direction', () => {
  it('tells scripts and Latin languages apart', () => {
    expect(detectLanguageLocal('مرحبا بك في عيادة الأسنان اليوم').lang).toBe('ar');
    expect(detectLanguageLocal('今日はご予約ください').lang).toBe('ja');
    expect(detectLanguageLocal('Hola, bienvenido a la clínica. Reserva tu cita hoy para tus dientes.').lang).toBe('es');
    expect(detectLanguageLocal('Hello and welcome to our clinic, book your visit today.').lang).toBe('en');
    expect(detectLanguageLocal('ok').lang).toBeNull();
  });
  it('prefers the browser detector, else local, never throws', async () => {
    expect((await detectSourceLanguage('x', { browserDetect: async () => 'fr' })).source).toBe('browser');
    expect((await detectSourceLanguage('Hola, bienvenido a la clínica. Reserva tu cita hoy.', { browserDetect: async () => { throw new Error('no'); } })).lang).toBe('es');
  });
  it('direction and unicode clean-up', () => {
    expect(textDirection('x', 'ar')).toBe('rtl'); expect(textDirection('שלום')).toBe('rtl'); expect(textDirection('hi', 'en')).toBe('ltr');
    expect(cleanUnicode('a‮b​ć')).toBe('abć'.normalize('NFC'));
  });
});

describe('locale formats', () => {
  it('writes dates and amounts the local way, digits unchanged', () => {
    const r = localizeFormats('Hasta el 2026-03-14 por solo $49.99.', 'es');
    expect(r.text).toContain('14 de marzo de 2026');
    expect(r.text).toMatch(/49,99/);
    expect(r.changes.map((c) => c.kind)).toEqual(['date', 'currency']);
  });
  it('leaves text with no date or amount alone', () => { expect(localizeFormats('Hello', 'de')).toEqual({ text: 'Hello', changes: [] }); });
});

describe('translation memory and glossary', () => {
  it('reuses a stored line and a person\'s edit wins', () => {
    const s = store();
    memoryStore('en', 'es', 'Hello {{firstName}}', 'Hola {{firstName}}', {}, s);
    expect(memoryLookup('en', 'es', 'Hello   {{firstName}}', s).text).toBe('Hola {{firstName}}');
    memoryStore('en', 'es', 'Hello {{firstName}}', 'Buenas {{firstName}}', { edited: true }, s);
    expect(memoryLookup('en', 'es', 'Hello {{firstName}}', s)).toMatchObject({ text: 'Buenas {{firstName}}', edited: true });
  });
  it('translateLine answers from memory without any model, and refuses a damaged memory entry', async () => {
    const s = store();
    memoryStore('en', 'es', 'Hi {{firstName}}, visit AcmeDental.com', 'Hola {{firstName}}, visita AcmeDental.com', {}, s);
    const r = await translateLine({ text: 'Hi {{firstName}}, visit AcmeDental.com', from: 'en', to: 'es', storage: s, providers: [] });
    expect(r).toMatchObject({ engine: 'memory', fromMemory: true });
    const bad = store();
    memoryStore('en', 'es', 'Hi {{firstName}}', 'Hola', {}, bad);
    await expect(translateLine({ text: 'Hi {{firstName}}', from: 'en', to: 'es', storage: bad, providers: [] })).rejects.toThrow();
  });
  it('glossary protects the term and puts the wanted wording in', () => {
    const g = parseGlossary('Free estimate = Presupuesto gratis\nbad line');
    expect(g).toEqual([['Free estimate', 'Presupuesto gratis']]);
    const plan = applyGlossaryPlan('Get a free estimate today', g);
    expect(plan.terms).toEqual(['free estimate'.replace('free', 'Free')].map(() => 'Free estimate'));
    expect(plan.finish('Obtenga un free estimate hoy')).toBe('Obtenga un Presupuesto gratis hoy');
    expect(applyGlossaryPlan('x', [['x', '{{firstName}}']]).used).toEqual([]);
    const s = store(); setGlossaryText('es', 'a = b', s); expect(getGlossaryText('es', s)).toBe('a = b');
  });
});

describe('token checks against the registry and legacy migration', () => {
  it('classes tokens', () => {
    const c = checkTokens('Hi {{first_name}} at {{businessName}} {{nope}} {{d firstName "x"}}', canon);
    expect(c.legacy).toEqual([{ from: 'first_name', to: 'firstName' }]);
    expect(c.unknown).toEqual(['nope']);
  });
  it('migrates old spellings and bracket styles, only for known names', () => {
    const m = migrateLegacyTokens('Hi {{First Name}}, {first_name} [company] [Note] %first_name% <<first_name>>', canon);
    expect(m.text).toBe('Hi {{firstName}}, {{firstName}} {{companyName}} [Note] {{firstName}} {{firstName}}');
  });
});
