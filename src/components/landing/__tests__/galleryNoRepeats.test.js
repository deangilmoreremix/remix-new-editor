import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { orderForAllView } from '../sections/AIVideoGallery.jsx';
import { minimaxH3Demos } from '../../../data/minimaxH3Demos.js';

const root = path.resolve(__dirname, '../../../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

describe('Every Style gallery does not repeat clips shown in other rows', () => {
  const reel = [...read('src/components/landing/sections/MadeWithSmartVideo.jsx').split('REEL_SLUGS = [')[1].split('];')[0].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const ugc = [...read('src/components/landing/sections/UGCDemoShowcase.jsx').matchAll(/slug: '([^']+)'/g)].map((m) => m[1]);
  const social = minimaxH3Demos.filter((d) => d.category === 'Social').map((d) => d.slug);

  it('the first 12 cards of the default view avoid the reel, UGC and social rows', () => {
    const firstTwelve = orderForAllView(minimaxH3Demos).slice(0, 12).map((d) => d.slug);
    const curated = new Set([...reel, ...ugc, ...social]);
    expect(firstTwelve.filter((s) => curated.has(s))).toEqual([]);
  });

  it('still lists every clip', () => {
    expect(orderForAllView(minimaxH3Demos)).toHaveLength(minimaxH3Demos.length);
  });
});
