import { describe, it, expect } from 'vitest';
import { aspectLabel } from '../sections/minimax/relatedDemos.js';

describe('aspectLabel', () => {
  it('maps unreduced ultrawide ratios to 21:9', () => {
    for (const r of ['40:17', '92:39', '7:3']) expect(aspectLabel(r)).toBe('21:9');
  });
  it('maps near-16:9 ratios to 16:9', () => {
    for (const r of ['427:240', '26:15', '9:5', '7:4']) expect(aspectLabel(r)).toBe('16:9');
  });
  it('keeps common shapes as they are', () => {
    for (const r of ['16:9', '9:16', '1:1', '4:5', '4:3', '3:4']) expect(aspectLabel(r)).toBe(r);
  });
  it('falls back to the raw ratio when nothing is close, and tolerates empty input', () => {
    expect(aspectLabel('8:9')).toBe('8:9');
    expect(aspectLabel('')).toBe('');
    expect(aspectLabel(undefined)).toBe('');
    expect(aspectLabel('auto')).toBe('auto');
  });
});
