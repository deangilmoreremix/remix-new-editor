import { describe, it, expect } from 'vitest';
import { qaForLine } from '../speechQaRun.js';

// Verified word timing for a line that ends at 7.5 s from a start of 0.
const timing = { verified: true, source: 'transcribed', confidence: 0.9, words: [{ word: 'Hello', startSec: 0.1, endSec: 0.6 }, { word: 'there', startSec: 7.0, endSec: 7.5 }] };
const run = (target, fit) => qaForLine({ url: 'blob:x', script: 'Hello there', timing, target, fit, decodeAudio: async () => ({ samples: new Float32Array(100), sampleRate: 100 }) });
const bounds = (r) => r.checks?.find((c) => c.id === 'captionBounds') ?? r.items?.find((c) => c.id === 'captionBounds');

describe('qaForLine: captions inside the video', () => {
  it('fails when the line ends after the video and nothing extends the scene', async () => {
    const r = await run({ startSec: 0, videoSec: 5, availableSec: 3 }, null);
    expect(bounds(r)?.status ?? 'missing').toBe('fail');
  });
  it('counts the seconds the fit adds to the scene as part of the video', async () => {
    const r = await run({ startSec: 0, videoSec: 5, availableSec: 3 }, { extendSec: 3 });
    expect(bounds(r)?.status ?? 'missing').toBe('pass');
  });
});
