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

describe('timing of regenerated or edited narration (stale timing is never applied)', () => {
  const words = [{ word: 'Hi', startSec: 0.2, endSec: 0.5 }, { word: 'there', startSec: 0.6, endSec: 1 }];
  const key = (text: string) => JSON.stringify([text, 'headtts', 'af_bella', 'en', 1]);
  const clipWith = (forText: string, nowText: string) => speech({ tts: { provider: 'headtts', voice: 'af_bella', language: 'en', speed: 1, text: nowText, timing: { source: 'native', forKey: key(forText), words, speechEndSec: 1 } } } as unknown as Partial<Clip>);
  it('uses timing made for this narration', () => {
    expect(captionsFromSpeech(clipWith('Hi there', 'Hi there'))?.words?.length).toBe(2);
  });
  it('does not caption new audio with the previous audio\'s word times', () => {
    expect(captionsFromSpeech(clipWith('Hi there', 'Hello Dana, welcome'))).toBeNull();
    expect(firstSoundSec(clipWith('Hi there', 'Hello Dana, welcome'))).toBe(3);
  });
  it('captions never run past the audio or overlap', () => {
    const c = speech({ duration: 1, tts: { timing: { words: [{ word: 'a', startSec: 0, endSec: 0.6 }, { word: 'b', startSec: 0.4, endSec: 2 }, { word: 'c', startSec: 3, endSec: 4 }] } } } as unknown as Partial<Clip>);
    const w = (captionsFromSpeech(c) as unknown as { words: Array<{ start: number; end: number }> }).words;
    expect(w.length).toBe(2);
    expect(w[1].end).toBeLessThanOrEqual(3000 + 1000);
    for (let i = 1; i < w.length; i++) expect(w[i].start).toBeGreaterThanOrEqual(w[i - 1].end);
  });
});
