// VAR-018: a recipient's price, date, phone and number are written the way the video's language writes them.
import { describe, it, expect } from 'vitest';
import { localizeVariableValue, formatPhoneFor, formatNumberFor } from '../speechLocale.js';
import { resolveLineFor } from '../../personalize/perContact.js';

const L = (v, lang, key) => localizeVariableValue(v, lang, key);

describe('localizeVariableValue', () => {
  it('writes an ISO date in the language', () => {
    expect(L('2026-03-14', 'en')).toEqual({ value: 'March 14, 2026', kind: 'date' });
    expect(L('2026-03-14', 'es').value).toBe('14 de marzo de 2026');
    expect(L('2026-03-14', 'de').value).toBe('14. März 2026');
  });
  it('reads a numeric date only when it cannot be read two ways', () => {
    expect(L('03/14/2026', 'fr').value).toBe('14 mars 2026');
    expect(L('03/04/2026', 'fr')).toEqual({ value: '03/04/2026', kind: null });
  });
  it('writes a price with the locale currency format, digits kept', () => {
    expect(L('$1,299.50', 'de').value).toMatch(/1\.299,50/);
    expect(L('$1,299.50', 'en').value).toBe('$1,299.50');
    expect(L('€20', 'es').value).toMatch(/20/);
  });
  it('writes a plain number with the language grouping and decimal mark', () => {
    expect(L('12,500', 'de')).toEqual({ value: '12.500', kind: 'number' });
    expect(L('12500', 'en')).toEqual({ value: '12,500', kind: 'number' });
    expect(L('1234.5', 'fr').value.replace(/\s/g, ' ')).toMatch(/^1 ?234,5$/);
    expect(L('3.5', 'es').value).toBe('3,5');
  });
  it('groups a phone number the way the language groups it and never changes a digit', () => {
    expect(formatPhoneFor('(555) 010-0199', 'en')).toBe('555 010 0199');
    expect(formatPhoneFor('0612345678', 'fr')).toBe('06 12 34 56 78');
    expect(L('555-0100', 'en', 'businessPhone')).toEqual({ value: '555 0100', kind: 'phone' });
    for (const [v, lang] of [['(555) 010-0199', 'en'], ['0612345678', 'fr'], ['+1 555 010 0199', 'es']]) {
      expect((formatPhoneFor(v, lang) || '').replace(/\D/g, '')).toBe(v.replace(/\D/g, ''));
    }
  });
  it('leaves names, addresses and free text alone', () => {
    for (const v of ['Maple Dental', '12 Main Street', 'Free checkup', 'acme.example/book']) expect(L(v, 'de').kind).toBe(null);
  });
  it('a year or a short number is not turned into a phone number', () => {
    expect(L('2026', 'en').kind).not.toBe('phone');
    expect(formatNumberFor('abc', 'en')).toBe(null);
  });
});

describe('resolveLineFor with a language', () => {
  const profile = { id: 'c1', contact: { firstName: 'Ana', phone: '(555) 010-0199' }, variables: { price: '$1,299.50', nextVisit: '2026-03-14' }, personalization: { business: { price: '$1,299.50', phone: '(555) 010-0199' } } };
  it('is unchanged without a language', () => {
    expect(resolveLineFor('Hi {{firstName}}, only {{price}}.', profile)).toBe('Hi Ana, only $1,299.50.');
  });
  it('writes the price for the language of the video', () => {
    const de = resolveLineFor('Hi {{firstName}}, nur {{price}}.', profile, 'de');
    expect(de).toMatch(/^Hi Ana, nur 1\.299,50/);
  });
  it('still stops on a missing token', () => {
    expect(resolveLineFor('Hi {{firstName}} {{nothingHere}}', profile, 'de')).toBe(null);
  });
});
