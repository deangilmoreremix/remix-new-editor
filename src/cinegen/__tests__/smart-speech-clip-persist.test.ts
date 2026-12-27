// The Smart Speech settings kept on a clip (text, provider, word timing, captions) must survive the save / load round trip.
import { describe, it, expect } from 'vitest';
import { clipToRow, clipFromRow } from '@cinegen/lib/db-converters';
import type { Clip } from '@cinegen/types/timeline';

describe('clip.tts round trip', () => {
  it('is written to the row and read back unchanged', () => {
    const tts = { provider: 'piper', text: 'Hi Sarah', timing: { source: 'estimated', words: [{ word: 'Hi', startSec: 0, endSec: 0.2 }], captions: [{ text: 'Hi Sarah', startSec: 0, endSec: 1 }] } };
    const clip = { id: 'c1', trackId: 't1', assetId: 'a1', name: 'Speech: Hi', startTime: 0, duration: 2, trimStart: 0, trimEnd: 0, speed: 1, opacity: 1, volume: 1, flipH: false, flipV: false, keyframes: [], tts } as unknown as Clip;
    const back = clipFromRow({ ...clipToRow(clip, 'tl'), keyframes: [] });
    expect(back.tts).toEqual(tts);
  });
  it('native word, viseme and phoneme times and the audio identity survive the round trip unchanged', () => {
    const timing = { source: 'native', verified: true, aligner: 'native', forKey: '["Hi","headtts","af_bella","en",1]', audioSec: 1.5, words: [{ word: 'Hi', startSec: 0.2, endSec: 0.6 }], visemes: [{ viseme: 'aa', startSec: 0.2, durSec: 0.1 }], phonemes: [{ phoneme: 'h', startSec: 0.2 }], captions: [{ text: 'Hi', startSec: 0.2, endSec: 0.6 }] };
    const clip = { id: 'c3', trackId: 't1', assetId: 'a1', name: 'x', startTime: 0, duration: 2, trimStart: 0, trimEnd: 0, speed: 1, opacity: 1, volume: 1, flipH: false, flipV: false, keyframes: [], tts: { provider: 'headtts', text: 'Hi', timing } } as unknown as Clip;
    const back = clipFromRow(JSON.parse(JSON.stringify({ ...clipToRow(clip, 'tl'), keyframes: [] })));
    expect((back.tts as { timing: unknown }).timing).toEqual(timing);
  });
  it('a clip without speech settings has none after the round trip', () => {
    const clip = { id: 'c2', trackId: 't1', assetId: 'a1', name: 'x', startTime: 0, duration: 2, trimStart: 0, trimEnd: 0, speed: 1, opacity: 1, volume: 1, flipH: false, flipV: false, keyframes: [] } as unknown as Clip;
    expect(clipFromRow({ ...clipToRow(clip, 'tl'), keyframes: [] }).tts).toBeUndefined();
  });
});
