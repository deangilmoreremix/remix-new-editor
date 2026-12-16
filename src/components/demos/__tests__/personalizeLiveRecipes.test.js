import { describe, it, expect } from 'vitest';
import {
  sanitizeField,
  sanitizeInputs,
  resolveRecipe,
  DEFAULT_RECIPE,
  SAMPLE_INPUTS,
  MAX_FIELD_LENGTH,
} from '../personalizeLiveRecipes.js';
import { getShowcaseSlides, SHOWCASE_SLUGS } from '../../../data/personalizationShowcase.js';

describe('sanitizeField', () => {
  it('strips markup characters, control chars and collapses whitespace', () => {
    expect(sanitizeField('  <img src=x onerror=1>\n\tAlex  ')).toBe('img src=x onerror=1 Alex');
    expect(sanitizeField('{{company}}')).toBe('company');
  });
  it('caps length', () => {
    expect(sanitizeField('a'.repeat(200))).toHaveLength(MAX_FIELD_LENGTH);
  });
  it('handles null/undefined', () => {
    expect(sanitizeField(undefined)).toBe('');
    expect(sanitizeInputs().firstName).toBe('');
  });
});

describe('resolveRecipe', () => {
  it('fills tokens from the visitor input', () => {
    const boxes = resolveRecipe(DEFAULT_RECIPE, SAMPLE_INPUTS);
    expect(boxes.map((b) => b.text)).toEqual([
      'Hi Alex, this one is for you',
      'ACME CO',
      'Cut your editing time in half',
    ]);
  });
  it('uses the {{d}} fallback and drops boxes needing empty fields', () => {
    const boxes = resolveRecipe(DEFAULT_RECIPE, {});
    expect(boxes).toHaveLength(1);
    expect(boxes[0].text).toBe('Hi there, this one is for you');
  });
  it('never leaks a raw token', () => {
    const boxes = resolveRecipe({ boxes: [{ id: 'x', text: 'Hi {{nonsenseToken}}' }] }, SAMPLE_INPUTS);
    expect(boxes).toEqual([]);
  });
  it('neutralises injected token syntax in user input', () => {
    const boxes = resolveRecipe(DEFAULT_RECIPE, { firstName: '{{company}}', company: 'X' });
    expect(boxes[0].text).toBe('Hi company, this one is for you');
  });
  it('falls back to the default recipe when none is given', () => {
    expect(resolveRecipe(null, SAMPLE_INPUTS)).toHaveLength(3);
  });
});

describe('showcase data', () => {
  it('resolves every curated slug to a real demo', () => {
    expect(getShowcaseSlides()).toHaveLength(SHOWCASE_SLUGS.length);
  });
});
