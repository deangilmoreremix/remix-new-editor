import { describe, it, expect } from 'vitest';
import { fillTokens } from '../templates.js';

const syntaxes = ['{{firstname}}', '{{ First Name }}', '{firstname}', '${first_name}', '[name]', '%FIRSTNAME%', '<<firstname>>', '*|FNAME|*', '{{firstname|friend}}'];

describe('fillTokens never publishes a placeholder, in any spelling', () => {
  it.each(syntaxes)('%s falls back safely', (t) => {
    const out = fillTokens(`Hi ${t}, welcome`, {});
    expect(out).toMatch(/^Hi (there|friend), welcome$/);
  });
  it.each(syntaxes.filter((t) => !t.includes('friend') && !t.includes('First Name')))('%s fills from the same map', (t) => {
    expect(fillTokens(`Hi ${t}, welcome`, { firstname: 'Ann' })).toBe('Hi Ann, welcome');
  });
  it('known tokens fill through any syntax; unknown ones vanish tidily', () => {
    expect(fillTokens('{business_name} / [company] / %COMPANY%', { company: 'Acme' })).toBe('Acme / Acme / Acme');
    expect(fillTokens('For {{company}} and {industry}', {})).toBe('For your business and your industry');
    expect(fillTokens('Unknown {{zzz}} and {zzz}', {})).toBe('Unknown and');
    expect(fillTokens('Hey {{firstname}},', {})).toBe('Hey there,');
    expect(fillTokens('Hi {{zzz}}, welcome', {})).toBe('Hi, welcome');
  });
  it('leaves normal text, percentages and accent markers alone', () => {
    expect(fillTokens('Save 50% on [[sale]] items, 20% off', {})).toBe('Save 50% on [[sale]] items, 20% off');
    expect(fillTokens('Read [more] and 5%x%', {})).toBe('Read [more] and 5%x%');
  });
  it('a value cannot smuggle a placeholder back in', () => {
    expect(fillTokens('Hi {firstname}', { firstname: 'Ann {{secret}} [[x]]' })).toBe('Hi Ann secret x');
    expect(fillTokens('Hi {{firstname}}', { firstname: 'A\u202eB' })).toBe('Hi A B');
  });
});
