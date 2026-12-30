import { describe, it, expect } from 'vitest';
import { phonemesToIds, textToIds, sentencesToIds, splitSentences } from '../../ml/vendor/piper/phonemeIds.js';

// a 130-symbol voice map (cut down): ç is ONE symbol, there is no combining cedilla
const MAP = { _: [0], '^': [1], $: [2], ' ': [3], '.': [10], h: [20], a: [14], 'ç': [40], 'ˈ': [120], 'ː': [122] };

describe('phonemesToIds (voice phoneme_id_map, like the reference Piper)', () => {
  it('wraps with BOS/EOS and pads after every symbol', () => {
    expect(phonemesToIds(['h', 'a', '.'], MAP).ids).toEqual([1, 0, 20, 0, 14, 0, 10, 0, 2]);
  });
  it('composes a decomposed letter (c + U+0327) into the voice\'s own ç instead of an out-of-range id', () => {
    const { ids, skipped } = phonemesToIds(['ç'], MAP);
    expect(ids).toEqual([1, 0, 40, 0, 2]);
    expect(skipped).toEqual([]);
  });
  it('skips phonemes the voice never saw, and reports them', () => {
    const { ids, skipped } = phonemesToIds(['a', 'ʃ', 'h'], MAP);
    expect(ids).toEqual([1, 0, 14, 0, 20, 0, 2]);
    expect(skipped).toEqual(['ʃ']);
  });
  it('never emits an id outside the table the voice has', () => {
    const { ids } = phonemesToIds([...'hˈaːç.xyz'], MAP);
    expect(Math.max(...ids)).toBeLessThanOrEqual(122);
  });
  it('keeps a "." inside a word as a symbol (Chinese retroflex "ts.") and does not split the sentence there', () => {
    const { ids } = phonemesToIds(['t', 's', '.', 'a'], { ...MAP, t: [32], s: [31] });
    expect(ids.filter((i) => i === 1).length).toBe(1);
    expect(ids.filter((i) => i === 2).length).toBe(1);
  });
  it('one BOS..EOS run per sentence', () => {
    const { ids } = sentencesToIds([['h'], ['a']], MAP);
    expect(ids).toEqual([1, 0, 20, 0, 2, 1, 0, 14, 0, 2]);
  });
});

describe('textToIds (voices trained on letters, phoneme_type "text")', () => {
  const T = { _: [0], '^': [1], $: [2], ' ': [3], '.': [10], 'и': [6], '̆': [7], п: [8] };
  it('lower-cases, decomposes and skips what the voice has no letter for', () => {
    const { ids, skipped } = textToIds('Пий. ABC', T);
    expect(ids.slice(0, 11)).toEqual([1, 0, 8, 0, 6, 0, 6, 0, 7, 0, 10]);
    expect(skipped.length).toBeGreaterThan(0);
  });
});

describe('splitSentences', () => {
  it('splits sentences and drops items with no letters', () => {
    expect(splitSentences('Hello there. This is two!')).toEqual(['Hello there.', 'This is two!']);
    expect(splitSentences('   ')).toEqual([]);
    expect(splitSentences('... ?!')).toEqual([]);
  });
});
