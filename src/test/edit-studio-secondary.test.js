import { describe, it, expect } from 'vitest';
import { FREE_STUDIO_TOOLS, validateEditInputs, showWhenHolds } from '../components/EditStudio.js';

describe('free tools that need a second picture', () => {
  const bg = FREE_STUDIO_TOOLS.find((t) => t.slug === 'background-studio');

  it('keeps Background Studio\'s second-picture configuration', () => {
    expect(bg.secondary).toBeTruthy();
    expect(bg.secondary.label).toMatch(/background/i);
    expect(bg.secondary.showWhen).toEqual({ key: 'mode', in: ['Your image'] });
  });

  it('evaluates showWhen rules', () => {
    expect(showWhenHolds(null, {})).toBe(true);
    expect(showWhenHolds({ key: 'mode', in: ['Your image'] }, { mode: 'Your image' })).toBe(true);
    expect(showWhenHolds({ key: 'mode', in: ['Your image'] }, { mode: 'Solid colour' })).toBe(false);
    expect(showWhenHolds({ key: 'mode', notIn: ['A'] }, { mode: 'B' })).toBe(true);
  });

  it('asks for the picture only in the mode that uses it', () => {
    const base = { sourceUrl: 'blob:src', values: { mode: 'Your image' } };
    expect(validateEditInputs(bg, base)).toMatch(/background picture/i);
    expect(validateEditInputs(bg, { ...base, secondaryUrl: 'blob:bg' })).toBeNull();
    expect(validateEditInputs(bg, { sourceUrl: 'blob:src', values: { mode: 'Solid colour' } })).toBeNull();
  });
});
