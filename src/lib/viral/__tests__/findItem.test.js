import { describe, expect, it } from 'vitest';
import { findItem } from '../findItem.js';

describe('findItem', () => {
  const list = [{ imglumeId: 'seedance-1402' }, { imglumeId: 7 }];
  it('matches string and numeric ids', () => {
    expect(findItem(list, 'seedance-1402')).toBe(list[0]);
    expect(findItem(list, '7')).toBe(list[1]);
    expect(findItem(list, null)).toBeUndefined();
  });
});
