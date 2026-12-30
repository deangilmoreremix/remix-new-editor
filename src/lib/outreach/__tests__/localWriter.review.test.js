// PR 632 review fixes for localWriter.js.
import { describe, it, expect } from 'vitest';
import { tokenizeCompany, groundingCheck } from '../localWriter.js';

describe('tokenizeCompany: a company that is also an ordinary word', () => {
  const contact = { company: 'Next' };
  it('replaces the company reference but not the ordinary word "next"', () => {
    expect(tokenizeCompany('Hi {{firstname}}, next week works for Next.', { contact })).toBe('Hi {{firstname}}, next week works for {{company}}.');
  });
  it('leaves a sentence-initial ordinary word alone when the name is ambiguous', () => {
    expect(tokenizeCompany('Hi {{firstname}}. Next week I am free, so next week works. I made this for Next.', { contact })).toBe('Hi {{firstname}}. Next week I am free, so next week works. I made this for {{company}}.');
  });
  it('still replaces an unambiguous name in any case, and multi-word names', () => {
    expect(tokenizeCompany('A video for harbor dental and HARBOR DENTAL.', { contact: { company: 'Harbor Dental' } })).toBe('A video for {{company}} and {{company}}.');
    expect(tokenizeCompany('Made for Acme, and Acme again.', { contact: { company: 'Acme' } })).toBe('Made for {{company}}, and {{company}} again.');
  });
  it('does not touch a name inside a longer word', () => {
    expect(tokenizeCompany('Nextdoor is not Next.', { contact })).toBe('Nextdoor is not {{company}}.');
  });
});

describe('groundingCheck: every claim match is checked', () => {
  it('a supported claim word does not hide a later unsupported one', () => {
    const r = groundingCheck('We generated a short video. We boost sales.', { userText: 'We generated a short video.' });
    expect(r.flags.some((f) => f.kind === 'claim' && /boost/i.test(f.text))).toBe(true);
    expect(r.ok).toBe(false);
  });
  it('when every match is in the notes there is no claim flag', () => {
    const r = groundingCheck('We generated a short video.', { userText: 'We generated a short video.' });
    expect(r.flags.filter((f) => f.kind === 'claim')).toEqual([]);
  });
  it('flags several unsupported matches of one pattern once each', () => {
    const r = groundingCheck('Best prices. The best team. Guaranteed, guaranteed.', {});
    const claims = r.flags.filter((f) => f.kind === 'claim').map((f) => f.text.toLowerCase());
    expect(claims).toEqual(expect.arrayContaining(['best', 'guaranteed']));
    expect(new Set(claims).size).toBe(claims.length);
  });
});
