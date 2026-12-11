// Every promo video has a WebVTT captions file next to it, wired in src/data/promoVideos.json.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import PROMOS from '../promoVideos.json';

const PUBLIC = join(process.cwd(), 'public');
const entries = [['platform tour', PROMOS.platform], ...Object.entries(PROMOS.studios)];

const toSeconds = (t) => {
  const [h, m, s] = t.split(':');
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
};

describe('promo video captions', () => {
  it.each(entries)('%s has a captions file that exists', (_name, p) => {
    expect(p.captions).toMatch(/^\/promo-videos\/.+\.vtt$/);
    expect(existsSync(join(PUBLIC, p.captions))).toBe(true);
  });

  it.each(entries)('%s captions are valid, ordered, inside the video and free of offer wording', (name, p) => {
    const text = readFileSync(join(PUBLIC, p.captions), 'utf8');
    expect(text.startsWith('WEBVTT')).toBe(true);
    const cues = [...text.matchAll(/(\d\d:\d\d:\d\d\.\d{3}) --> (\d\d:\d\d:\d\d\.\d{3})\n([^\n]+)/g)];
    expect(cues.length).toBeGreaterThan(5);
    let prevEnd = 0;
    for (const [, a, b, line] of cues) {
      const start = toSeconds(a);
      const end = toSeconds(b);
      expect(start).toBeGreaterThanOrEqual(prevEnd - 0.001);
      expect(end).toBeGreaterThan(start);
      expect(end).toBeLessThanOrEqual(p.seconds + 1.5);
      expect(line).not.toMatch(/\$|lifetime|upgrade|\bincluded\b/i);
      // The three promos make no pricing claims at all. The platform tour may say the Personalization steps are free.
      if (name !== 'platform tour') expect(line).not.toMatch(/\bfree\b|no paid account|nothing'?s? charged/i);
      prevEnd = end;
    }
  });
});
