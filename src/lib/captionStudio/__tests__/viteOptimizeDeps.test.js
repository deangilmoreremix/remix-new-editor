// Regression: on a cold Vite dev server, "Verify timing" (Whisper) was the first thing to import @remotion/captions (src/lib/captionStudio/model.js).
// Vite then re-optimised and RELOADED the page, closing the Smart Speech window and the recogniser worker, so the verify never finished
// (the e2e specs waited 6 minutes). Pre-bundling it in optimizeDeps.include removes the late discovery.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../../../..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const includeList = () => {
  const cfg = read('vite.config.js');
  const start = cfg.indexOf('optimizeDeps:');
  const from = cfg.indexOf('include: [', start);
  const to = cfg.indexOf('],', from);
  return cfg.slice(from, to).split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
};

describe('dev server pre-bundling for the Verify timing path', () => {
  it('pre-bundles every package the caption model imports on first use', () => {
    const list = includeList();
    const pkgs = [...read('src/lib/captionStudio/model.js').matchAll(/^import[^;]*?from\s+'([^'.][^']*)'/gm)].map((m) => m[1]);
    expect(pkgs).toContain('@remotion/captions');
    for (const p of pkgs) expect(list, `${p} must be in optimizeDeps.include`).toContain(`'${p}'`);
  });
});
