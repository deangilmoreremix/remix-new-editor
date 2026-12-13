import { describe, it, expect } from 'vitest';
import { MODAL_FEATURES, VIDEO_GROUPS } from '../modalFeatures.js';
import { PERSONALIZATION_HELP, resolvePersonalizationHelp } from '../../../../lib/help/personalizationHelp.js';
import { helpKey } from '../../../../lib/help/studioHelp.js';
import { EDITOR_TIPS } from '../../shared/personalization/guided/editor/editorTips.ts';

describe('personalization modal feature inventory', () => {
  it('has unique keys once normalized the way the hover layer normalizes a label', () => {
    const keys = MODAL_FEATURES.map((row) => helpKey(row.key));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('gives every row a label and a short summary', () => {
    for (const row of MODAL_FEATURES) {
      expect(row.label, row.key).toBeTruthy();
      expect(row.summary, row.key).toBeTruthy();
      expect(row.summary.length, row.key).toBeLessThanOrEqual(90);
    }
  });

  it('points every row at a real video group', () => {
    const groups = new Set(VIDEO_GROUPS.map((g) => g.id));
    for (const row of MODAL_FEATURES) expect(groups.has(row.group), `${row.key} -> ${row.group}`).toBe(true);
  });

  it('only names editor tips that exist, and builds no second tooltip for them', () => {
    for (const row of MODAL_FEATURES.filter((r) => r.tip)) {
      expect(EDITOR_TIPS[row.tip], `${row.key} -> ${row.tip}`).toBeTruthy();
      expect(PERSONALIZATION_HELP[helpKey(row.key)], row.key).toBeUndefined();
    }
  });

  it('resolves labels the way the buttons are written', () => {
    expect(resolvePersonalizationHelp('Search by name and location')?.name).toBe('Search by name and location');
    expect(resolvePersonalizationHelp('Browse all 137 designs')?.name).toBe('Browse all designs');
    expect(resolvePersonalizationHelp('Replace my layout (starts over)')?.name).toBe('Replace my layout');
    expect(resolvePersonalizationHelp('Totally unknown control')).toBeNull();
  });
});
