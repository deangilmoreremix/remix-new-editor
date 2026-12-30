import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(resolve(process.cwd(), 'src/components/SmartVideoViral.js'), 'utf8');

describe('Smart Video Viral play button', () => {
  it('stays clickable while the video autoplays', () => {
    const rule = source.match(/\.smart-card-media\.is-playing \.smart-play-toggle \{[^}]*\}/)[0];
    expect(rule).not.toContain('pointer-events');
  });
});
