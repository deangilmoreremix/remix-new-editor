// [remix] Keeps the timeline editor close to CineGen's own code: each timeline file may differ from the vendored, unmodified copy in
// apps/cinegen/src (after the @cinegen/ -> @/ alias) by at most the budget below. Raise a budget only on purpose (and mark the edit [remix]).
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const BUDGET: Record<string, number> = {
  'components/edit/time-ruler.tsx': 0,
  // [remix] 17: hover-help labels (data-help) on the track controls, added by the Timeline Editor help audit.
  'components/edit/track-row.tsx': 17,
  // [remix] 70: the Lock / unlock scene control and the speech-clip word and phrase markers were added by the Timeline Editor workflow, and the merge with develop kept both sets of clip-card changes.
  'components/edit/clip-card.tsx': 70,
  'components/edit/tool-sidebar.tsx': 30,
  // [remix] 123: hover-help labels (data-help) on the Edit left-panel controls, added by the Timeline Editor help audit.
  'components/edit/left-panel.tsx': 123,
  // [remix] 72: Studio designs paint with the other overlays in the published order (#344) after the 70 budget was set.
  'components/edit/timeline-viewer.tsx': 72,
  // [remix] 240: the Landing pages tab, Template videos modal and desktop drop-to-track were added to this file after the 220 budget was set.
  'components/edit/timeline-editor.tsx': 240,
  // [remix] 270: Lead Generator / List Builder designs (onAddOverlay takes a design id and reuses the one List Builder a video has) were added after the 260 budget was set.
  // [remix] 315: the Simple / Advanced workflow bar, undo / redo wiring and scene markers, plus the Retarget follow-up clip chooser (#566, #577), were added after the 270 budget was set.
  'components/edit/edit-tab.tsx': 315,
  // [remix] 90: playback stops at the end the viewer shows, and the range loop keeps the padded stop (#577) after the 80 budget was set.
  'lib/editor/playback-engine.ts': 90,
};

function changedLines(a: string[], b: string[]): number {
  // simple LCS-free estimate: lines present on one side only (multiset difference), enough to catch drift
  const count = new Map<string, number>();
  for (const l of a) count.set(l, (count.get(l) ?? 0) + 1);
  let common = 0;
  for (const l of b) { const n = count.get(l) ?? 0; if (n > 0) { common++; count.set(l, n - 1); } }
  return (a.length - common) + (b.length - common);
}

describe('timeline files stay close to CineGen', () => {
  const ref = join(root, 'apps/cinegen/src');
  for (const [file, budget] of Object.entries(BUDGET)) {
    it(`${file} differs by at most ${budget} lines`, () => {
      const refPath = join(ref, file);
      if (!existsSync(refPath)) return; // vendored copy not present in this checkout
      const ours = readFileSync(join(root, 'src/cinegen', file), 'utf8').replace(/@cinegen\//g, '@/').split('\n');
      const theirs = readFileSync(refPath, 'utf8').split('\n');
      expect(changedLines(ours, theirs)).toBeLessThanOrEqual(budget);
    });
  }
});
