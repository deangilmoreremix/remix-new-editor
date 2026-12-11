import { describe, expect, it } from 'vitest';
import { TESTID_HELP } from '../testidHelp.js';
import { resolveHelpByTestId } from '../../../../lib/help/personalizationHelp.js';

describe('testid help', () => {
  it('has a name, a one-line summary and a longer text for every entry', () => {
    for (const [id, row] of Object.entries(TESTID_HELP)) {
      expect(row, id).toHaveLength(3);
      expect(row[0].length, `${id} name`).toBeGreaterThan(0);
      expect(row[1].length, `${id} summary`).toBeGreaterThan(0);
      expect(row[1].length, `${id} summary length`).toBeLessThanOrEqual(90);
      expect(row[2].length, `${id} what`).toBeGreaterThan(0);
    }
  });

  it('resolves a testid and returns null for an unknown one', () => {
    expect(resolveHelpByTestId('optimize-assets')).toMatchObject({ name: 'Optimize assets' });
    expect(resolveHelpByTestId('nope')).toBeNull();
  });
});
