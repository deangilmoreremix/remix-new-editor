import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { splitText } from '../../scripts/askChunkSplit.mjs';

const words = (s) => s.split(/\s+/).filter(Boolean);
const MAX = 60;

describe('splitText (Ask index chunking)', () => {
  const long = 'Write with a model on this device. It lacks 16-bit shaders) and a long script that keeps going '.repeat(8).trim();

  it('keeps every word: joined chunks carry exactly the source words', () => {
    for (let max = 20; max < 130; max += 7) {
      expect(words(splitText(long, max).join(' '))).toEqual(words(long));
    }
  });
  it('never ends or starts a chunk mid-word, and respects the limit', () => {
    const src = new Set(words(long));
    const parts = splitText(long, MAX);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) {
      expect(p.length).toBeLessThanOrEqual(MAX);
      for (const w of words(p)) expect(src.has(w)).toBe(true);
    }
  });
  it('keeps a short tail instead of dropping it', () => {
    const text = `${'a'.repeat(MAX - 1)} t`;
    expect(splitText(text, MAX)).toEqual(['a'.repeat(MAX - 1), 't']);
  });
  it('hard-cuts only a single token longer than the limit, losing no characters', () => {
    const token = 'x'.repeat(MAX * 2 + 5);
    expect(splitText(`hi ${token}`, MAX).join('')).toBe(`hi${token}`);
  });
  it('keeps line-boundary packing for multi-line text', () => {
    expect(splitText('one\ntwo\nthree', 100)).toEqual(['one\ntwo\nthree']);
  });
});

describe('committed askIndex.json', () => {
  const idx = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../data/askIndex.json'), 'utf8'));
  const joined = (prefix) => idx.chunks.filter((c) => c.id.startsWith(prefix)).map((c) => c.text).join(' ');

  it('keeps the two long Video Outreach features whole (no lost tail, no split token)', () => {
    const voice = joined('studio:outreach:feature:free-local-voice-');
    expect(voice).toMatch(/a long script is spoken sentence by sentence\./);
    expect(voice).toContain('they are not guessed.');
    const model = joined('studio:outreach:feature:write-with-a-model-on-this-device-');
    expect(model).toContain('16-bit');
    expect(model).not.toMatch(/16-bi\s/);
  });
  it('has no chunk with stray leading or trailing whitespace', () => {
    for (const c of idx.chunks) expect(c.text).toBe(c.text.trim());
  });
});
