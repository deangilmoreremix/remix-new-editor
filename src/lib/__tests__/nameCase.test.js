import { describe, it, expect } from 'vitest';
import { fixNameCase, fixPersonName, fixBusinessName, nameKindOf, fixByKey } from '../nameCase.js';
import { fillTokens } from '../landingPages/templates.js';
import { fillTemplate } from '../outreach/draft.js';
import { contactTokenValues, fillTokens as fillEmail } from '../emailMarketing/emailTemplates';
import { toThumbData } from '../../features/personalization/components/social-publishing/thumbnail/designer/personalized/data';
import { mergeFieldReport } from '../outreach/contactQa.js';
import { contactData } from '../../features/personalization/components/social-publishing/thumbnail/designer/personalized/bulk';

describe('fixNameCase', () => {
  it('title-cases an all-lower-case or ALL-CAPS person', () => {
    expect(fixPersonName('dana smith')).toBe('Dana Smith');
    expect(fixPersonName('DANA SMITH')).toBe('Dana Smith');
    expect(fixPersonName("o'brien")).toBe("O'Brien");
    expect(fixPersonName("mary-jane o'neil")).toBe("Mary-Jane O'Neil");
    expect(fixPersonName('élodie dupont')).toBe('Élodie Dupont');
    expect(fixPersonName('j. r. smith')).toBe('J. R. Smith');
    expect(fixPersonName('j.r. smith')).toBe('J.R. Smith');
  });
  it('keeps initials inside an ALL-CAPS full name', () => {
    expect(fixPersonName('AJ SMITH')).toBe('AJ Smith');
    expect(fixPersonName('J.R. SMITH')).toBe('J.R. Smith');
    expect(fixPersonName('MARY J. BLIGE')).toBe('Mary J. Blige');
    expect(fixPersonName('ED SMITH')).toBe('Ed Smith');
    expect(fixPersonName('JOHN SMITH JR')).toBe('John Smith Jr');
  });
  it('treats an ALL-CAPS surname particle like a lower-case one, and still keeps initials', () => {
    expect(fixPersonName('JOHN DE LA CRUZ')).toBe('John de la Cruz');
    expect(fixPersonName('john de la cruz')).toBe('John de la Cruz');
    expect(fixPersonName('MARIA VAN DER BERG')).toBe('Maria van der Berg');
    expect(fixPersonName('DE LA CRUZ')).toBe('De la Cruz');
    expect(fixPersonName('AJ DE LA CRUZ')).toBe('AJ de la Cruz');
  });
  it("never touches a name that already has mixed case, or initials", () => {
    for (const n of ['Dana Smith', 'McDonald', 'van der Berg', 'DeShawn', 'AJ', 'TJ', 'iPhone Repair Co']) expect(fixPersonName(n)).toBe(n);
  });
  it('fixes only an all-lower-case business and keeps brands, acronyms and all-caps names', () => {
    expect(fixBusinessName('acme dental')).toBe('Acme Dental');
    expect(fixBusinessName('bank of america')).toBe('Bank of America');
    expect(fixBusinessName("joe's pizza")).toBe("Joe's Pizza");
    expect(fixBusinessName('smith & sons llc')).toBe('Smith & Sons LLC');
    for (const n of ['ABC Dental', 'IBM', 'ACME DENTAL', 'iPhone Repair Co', 'McDonald Plumbing']) expect(fixBusinessName(n)).toBe(n);
  });
  it('leaves text with no letter case, empty values and non-strings alone', () => {
    expect(fixNameCase('דנה')).toBe('דנה');
    expect(fixNameCase('田中', 'business')).toBe('田中');
    expect(fixNameCase('')).toBe('');
    expect(fixNameCase(undefined)).toBeUndefined();
    expect(fixNameCase(42)).toBe(42);
  });
  it('skips leading punctuation, keeps digit-led words, and handles a hyphenated initial', () => {
    expect(fixPersonName('(dana) smith')).toBe('(Dana) Smith');
    expect(fixBusinessName('(acme) dental')).toBe('(Acme) Dental');
    expect(fixBusinessName('2nd street cafe')).toBe('2nd Street Cafe');
    expect(fixPersonName('AJ-JOHN SMITH')).toBe('AJ-John Smith');
    expect(fixPersonName('MARY-JANE SMITH')).toBe('Mary-Jane Smith');
  });
  it('never re-cases markup, links, emails or domains, and keeps a dotted domain as written', () => {
    for (const v of ['<b>x</b>', '<script>alert(1)</script>', 'https://acme.com', 'dana@acme.com', 'a/b testing']) { expect(fixPersonName(v)).toBe(v); expect(fixBusinessName(v)).toBe(v); }
    expect(fixBusinessName('acme.com')).toBe('Acme.com');
    expect(fixBusinessName('a.b.c. holdings')).toBe('A.B.C. Holdings');
    expect(fixPersonName('j.r.s. smith')).toBe('J.R.S. Smith');
  });
  it('knows which token keys are names', () => {
    expect(nameKindOf('firstName')).toBe('person');
    expect(nameKindOf('last_name')).toBe('person');
    expect(nameKindOf('company')).toBe('business');
    expect(nameKindOf('business_name')).toBe('business');
    expect(nameKindOf('city')).toBe('');
    expect(fixByKey('city', 'new york')).toBe('new york');
  });
});

describe('where the name is used', () => {
  it('video page text: a lower-case name and company are capitalised, a fallback is not changed', () => {
    expect(fillTokens('Hi {{firstname|there}}, made for {{company}}', { firstname: 'dana', company: 'acme dental' })).toBe('Hi Dana, made for Acme Dental');
    expect(fillTokens('Hi {{firstname|there}}', {})).toBe('Hi there');
    expect(fillTokens('Hi {first_name}', { firstname: 'SAM' })).toBe('Hi Sam');
    expect(fillTokens('Hi {{firstname}}', { firstname: 'DeShawn' })).toBe('Hi DeShawn');
    expect(fillTokens('In {{city}}', { city: 'new york' })).toBe('In new york');
  });
  it('outreach email text', () => {
    expect(fillTemplate('Hi {{firstname}} at {{company}}', { firstName: 'dana', company: 'river cafe' })).toBe('Hi Dana at River Cafe');
    expect(fillTemplate('Hi {{firstname}}', { firstname: 'Dana' }, { firstname: 'there' })).toBe('Hi Dana');
    expect(fillTemplate('Hi {{firstname}}', {}, { firstname: 'there' })).toBe('Hi there');
  });
  it('email marketing merge values', () => {
    const v = contactTokenValues({ firstName: 'dana', lastName: 'SMITH', company: 'acme dental', jobTitle: 'owner' });
    expect(v).toMatchObject({ firstname: 'Dana', lastname: 'Smith', company: 'Acme Dental', jobtitle: 'owner' });
    expect(fillEmail('Hi {{firstname}} {{lastname}}', v)).toBe('Hi Dana Smith');
  });
  it('the contact QA report never re-cases a fallback word', () => {
    const run = (contact) => mergeFieldReport({ templates: { greeting: 'Hi {{firstname}}, {{company}}' }, contacts: [contact], fallbacks: { firstname: 'there', company: 'your business' } }).rows[0];
    expect(run({}).filled.greeting).toBe('Hi there, your business');
    expect(run({ firstName: 'dana', company: 'acme dental' }).filled.greeting).toBe('Hi Dana, Acme Dental');
    expect(run({ firstName: 'dana' }).filled.greeting).toBe('Hi Dana, your business');
  });
  it('a bulk row derives first and last name from the same full name the thumbnail shows', () => {
    for (const [name, first, last, full] of [['JOHN DE LA CRUZ', 'John', 'de la Cruz', 'John de la Cruz'], ['van der Berg', 'van', 'der Berg', 'van der Berg'], ['sam jones', 'Sam', 'Jones', 'Sam Jones']]) {
      const d = contactData({ id: 'x', values: { name, business: 'ABC Dental' } }, null).data;
      expect([d.firstName, d.lastName, d.fullName]).toEqual([first, last, full]);
    }
    const given = contactData({ id: 'y', values: { firstName: 'sam', lastName: 'JONES' } }, null).data;
    expect([given.firstName, given.lastName, given.fullName]).toEqual(['Sam', 'Jones', 'Sam Jones']);
  });
  it('thumbnail data from a profile and from a bulk row', () => {
    const t = toThumbData({ contact: { firstName: 'dana', lastName: 'smith', company: 'acme dental' } });
    expect([t.firstName, t.lastName, t.fullName, t.businessName]).toEqual(['Dana', 'Smith', 'Dana Smith', 'Acme Dental']);
    const b = contactData({ id: 'r1', values: { name: 'sam jones', business: 'river cafe' } }, null).data;
    expect([b.firstName, b.lastName, b.fullName, b.businessName]).toEqual(['Sam', 'Jones', 'Sam Jones', 'River Cafe']);
    const kept = contactData({ id: 'r2', values: { name: 'Sam McDonald', business: 'ABC Dental' } }, null).data;
    expect([kept.fullName, kept.businessName]).toEqual(['Sam McDonald', 'ABC Dental']);
  });
});
