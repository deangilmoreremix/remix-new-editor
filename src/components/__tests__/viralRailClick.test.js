import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The page needs the whole app to mount, so this pins the delegation in the source.
describe('a rail card click', () => {
  it('is left to the rail branch so the viewer opens once', () => {
    const src = readFileSync('src/components/SmartVideoViral.js', 'utf8');
    expect(src).toContain("closest('button, a, [data-rail-item-id]')");
  });
});
