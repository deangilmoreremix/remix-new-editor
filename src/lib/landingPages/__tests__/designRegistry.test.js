// The one-file designs are listed in an index (not found with import.meta.glob) so the esbuild-bundled Netlify function knows them too.
// A file added to either folder but missing from its index would silently never appear, so compare each index with the folder.
import { describe, it, expect } from 'vitest';
import { SITE_DESIGNS } from '../siteDesigns/index.js';
import { EDITOR_DESIGNS } from '../editor/designs/index.js';

const idsOf = (files) => Object.entries(files).sort(([a], [b]) => a.localeCompare(b)).map(([, m]) => m.default.id);

describe('design registries', () => {
  it('siteDesigns/index.js lists every design file, in file-name order', () => {
    const onDisk = idsOf(import.meta.glob('../siteDesigns/[0-9]*.js', { eager: true }));
    expect(onDisk.length).toBeGreaterThan(0);
    expect(SITE_DESIGNS.map((d) => d.id)).toEqual(onDisk);
  });

  it('editor/designs/index.js lists every design file, in file-name order', () => {
    const onDisk = idsOf(import.meta.glob('../editor/designs/[0-9]*.js', { eager: true }));
    expect(onDisk.length).toBeGreaterThan(0);
    expect(EDITOR_DESIGNS.map((d) => d.id)).toEqual(onDisk);
  });
});
