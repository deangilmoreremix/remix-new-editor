import { describe, it, expect } from 'vitest';
import { planAutoSync, applyAutoSync, captionsFromSpeech, firstSoundSec } from '../lib/editor/auto-sync';
import type { Clip, Timeline } from '../types/timeline';

const speech = (over: Partial<Clip> = {}): Clip => ({
  id: 'n1', assetId: 'a', trackId: 't', startTime: 3, duration: 4, trimStart: 0, trimEnd: 0, speed: 1, name: 'n', volume: 1,
  tts: { timing: { words: [{ word: 'Hi', startSec: 0.2, endSec: 0.5 }, { word: 'there', startSec: 0.6, endSec: 1 }] } },
  ...over,
} as unknown as Clip);
const tl = (clips: Clip[]): Timeline => ({ id: 'tl', clips, tracks: [], markers: [] } as unknown as Timeline);

describe('AutoSync', () => {
  it('moves the first spoken word onto the nearest scene start', () => {
    const t = tl([speech()]);
    expect(firstSoundSec(t.clips[0])).toBeCloseTo(3.2);
    const plan = planAutoSync(t, [0, 4]);
    expect(plan.moves).toHaveLength(1);
    expect(applyAutoSync(t, plan).clips[0].startTime).toBeCloseTo(3.8);
  });
  it('leaves a line that is too far from every scene', () => {
    expect(planAutoSync(tl([speech({ startTime: 10 })]), [0, 4]).moves).toHaveLength(0);
  });
  it('builds caption words in timeline ms and shifts them with the clip', () => {
    const c = speech();
    const caps = captionsFromSpeech(c) as unknown as { words: Array<{ text: string; start: number }> };
    expect(caps.words.map((w) => [w.text, w.start])).toEqual([['Hi', 3200], ['there', 3600]]);
    const t = tl([{ ...c, captions: caps as never }]);
    const moved = applyAutoSync(t, planAutoSync(t, [0, 4]));
    expect((moved.clips[0].captions as unknown as { words: Array<{ start: number }> }).words[0].start).toBe(4000);
  });
});
