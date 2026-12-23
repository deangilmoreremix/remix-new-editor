import { describe, expect, it } from 'vitest';
import { storableVariant, sanitizeVariant } from '../enhance/variants.js';
import { contactVariantState } from '../enhance/campaign.js';
import { withNextRevision } from '../enhance/businessProfile.js';

describe('storableVariant', () => {
  it('sanitizes and stamps the revision it is given, ignoring the revision inside the variant', () => {
    const r = storableVariant({ headline: 'Hi', evil: 1, approvedProfileRevision: 50 }, 4);
    expect(r).toEqual({ variant: { headline: 'Hi', approvedProfileRevision: 4 }, profileRevision: 4 });
  });
  it('leaves no revision when the page has no saved profile', () => {
    expect(storableVariant({ headline: 'Hi', approvedProfileRevision: 9 }, 0).variant).toEqual({ headline: 'Hi' });
  });
  it('names the reason for each refusal', () => {
    expect(storableVariant('x').error).toBe('BAD_VARIANT');
    expect(storableVariant([]).error).toBe('BAD_VARIANT');
    expect(storableVariant({ unknown: 1 }).error).toBe('VARIANT_EMPTY');
    expect(storableVariant({ headline: 'a', filler: 'x'.repeat(30000) }).error).toBe('VARIANT_TOO_LARGE');
    const card = (i) => ({ name: `n${i}`, description: 'd'.repeat(200), image: `https://i.test/${'p'.repeat(600)}${i}.png` });
    const big = { headline: 'a', products: Array.from({ length: 8 }, (_, i) => card(i)), services: Array.from({ length: 8 }, (_, i) => card(i + 9)) };
    expect(sanitizeVariant(big)).toEqual({});
    expect(storableVariant(big).error).toBe('VARIANT_TOO_LARGE');
  });
});

describe('contactVariantState', () => {
  const v = { headline: 'Hi', approvedProfileRevision: 2 };
  it('none, approved and stale', () => {
    expect(contactVariantState({ firstname: 'A' }, 5)).toBe('none');
    expect(contactVariantState({ variant: 'x' }, 5)).toBe('none');
    expect(contactVariantState({ variant: { evil: 1 } }, 5)).toBe('none');
    expect(contactVariantState({ variant: v }, 2)).toBe('approved');
    expect(contactVariantState({ variant: v }, 3)).toBe('stale');
    expect(contactVariantState({ variant: v, profileRevision: 4 }, 0)).toBe('stale');
    expect(contactVariantState({ variant: { headline: 'Hi' } }, 9)).toBe('approved');   // approved with no saved profile: nothing to go out of date against
  });
});

describe('withNextRevision', () => {
  it('keeps a revision that already went up and bumps one that did not', () => {
    expect(withNextRevision({ revision: 4, a: 1 }, 3).revision).toBe(4);
    expect(withNextRevision({ revision: 3, a: 1 }, 3)).toEqual({ revision: 4, a: 1 });
    expect(withNextRevision({ a: 1 }, 0).revision).toBe(1);
    expect(withNextRevision({ revision: 1 }, 7).revision).toBe(8);
    expect(withNextRevision(null, 3)).toBeNull();
  });
});
