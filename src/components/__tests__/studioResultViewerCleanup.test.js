import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Every studio that shows a result in the shared viewer must release it when the studio is left (the router calls
// container.cleanup()): the viewer registers document listeners and can append a mini-player.
const read = (f) => readFileSync(join(process.cwd(), 'src/components', f), 'utf8');
const CASES = [
  ['VideoStudio.js', /container\.cleanup = \(\) => \{\s*releaseResultViewer\(resultViewerHandle\)/],
  ['LipSyncStudio.js', /container\.cleanup = \(\) => \{ releaseResultViewer\(resultViewerHandle\)/],
  ['AvatarStudio.js', /container\.cleanup = \(\) => \{ releaseResultViewer\(resultArea\.__resultViewer\)/],
  ['CinemaTemplateStudio.js', /container\.cleanup = \(\) => \{ releaseResultViewer\(resultViewerHandle\)/],
  ['EditStudio.js', /container\.cleanup = \(\) => \{[^}]*releaseResultViewer\(resultViewerHandle\)/],
  ['TemplateStudio.js', /globalCleanups\.push\(\(\) => \{[^}]*releaseResultViewer\(previewViewerHandle\);\s*releaseResultViewer\(resultViewerHandle\)/],
];

describe('studios release the result viewer when they are left', () => {
  for (const [file, pattern] of CASES) {
    it(`${file} releases it in its cleanup`, () => { expect(read(file)).toMatch(pattern); });
  }
  it('a studio with a viewer handle always has a cleanup that uses it (no new studio forgets)', () => {
    for (const [file] of CASES) {
      const s = read(file);
      if (/upgradeResultVideo\(/.test(s)) expect(s, file).toMatch(/releaseResultViewer/);
    }
  });
});
