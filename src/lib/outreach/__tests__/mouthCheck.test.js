import { describe, it, expect } from 'vitest';
import {
  analyzeMouth, speechEnvelope, envelopeAtFrames, mouthFromFace, mouthActivity, smoothSeries, agreement, pearson, percentile,
  greetingWindow, windowTimes, mouthAdvice, MIN_COVERAGE, TALK_RANGE,
} from '../../../lib/outreach/mouthCheck.js';

// SYNTHETIC series and audio. Nothing here is a real face or a real voice.
const FPS = 10;
const SR = 8000;
// Greeting-like audio: syllable bursts at ~4 Hz (loud 0.125 s, quiet 0.125 s) over 3 s.
const syllables = (sec = 3, amp = 0.3) => Float32Array.from({ length: sec * SR }, (_, i) => ((Math.floor((i / SR) * 8) % 2 === 0) ? amp * Math.sin(i * 0.3) : 0.01 * Math.sin(i * 0.3)));
const tms = (sec = 3) => Array.from({ length: sec * FPS }, (_, i) => (i + 0.5) / FPS);
const mouth = (jaw, extra = {}) => ({ jawOpen: jaw, mouthClose: 0, mouthFunnel: 0, mouthPucker: 0, ...extra });
// Mouth that follows the greeting bursts (phase-aligned) or is shifted a quarter cycle (uncorrelated).
const talk = (phase = 0, scale = 0.16, noise = 0) => tms().map((t) => ({ t, mouth: mouth(0.02 + scale * (Math.floor((t + phase) * 8) % 2 === 0 ? 1 : 0.1) + noise * Math.sin(t * 91)) }));
const env = (amp) => speechEnvelope(syllables(3, amp).map((v) => v), SR);
const scaled = (k) => speechEnvelope(syllables(3, 0.3).map((v) => v * k), SR);

describe('speechEnvelope / envelopeAtFrames', () => {
  it('is RMS with a 20 ms hop and scales per take', () => {
    const { env: e, hopSec } = speechEnvelope(new Float32Array(SR).fill(0.5), SR);
    expect(hopSec).toBeCloseTo(0.02, 5); expect(e.length).toBe(50); expect(e[10]).toBeCloseTo(0.5, 3);
    expect(speechEnvelope(new Float32Array(0), SR).env.length).toBe(0);
  });
  it('a quiet voice and a loud voice give the same normalised envelope', () => {
    const a = envelopeAtFrames(scaled(0.1).env, 0.02, tms(), 0.1); const b = envelopeAtFrames(scaled(1).env, 0.02, tms(), 0.1);
    a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(0.05));
  });
});

describe('analyzeMouth verdicts', () => {
  const e = env(0.3);
  it('closed mouth: ok / at-rest, even though the series is noisy', () => {
    const frames = tms().map((t) => ({ t, mouth: mouth(0.01 + 0.004 * Math.sin(t * 50)) }));
    const r = analyzeMouth({ frames, ...e });
    expect(r.verdict).toBe('ok'); expect(r.reason).toBe('at-rest'); expect(r.talking).toBe(false);
    expect(Math.max(...r.series.mouth)).toBeLessThan(0.4); // the floor stops a still mouth being stretched to full scale
  });
  it('talking mouth that follows the greeting audio: ok / matches', () => {
    const r = analyzeMouth({ frames: talk(0), ...e });
    expect(r.talking).toBe(true); expect(r.agreement).toBeGreaterThanOrEqual(0.6); expect(r.verdict).toBe('ok'); expect(r.reason).toBe('matches');
  });
  it('talking mouth that does not follow the audio: risky', () => {
    // A different rhythm (5 bursts a second, not 8 half-cycles of the greeting) over the same window.
    const frames = tms().map((t) => ({ t, mouth: mouth(0.02 + 0.16 * (Math.floor(t * 5.3) % 2 === 0 ? 1 : 0.1)) }));
    const r = analyzeMouth({ frames, ...e });
    expect(r.talking).toBe(true); expect(r.agreement).toBeLessThan(0.6); expect(r.verdict).toBe('risky');
    expect(mouthAdvice(r)).toEqual(['name-card', 'cover', 'rerecord-name', 'paid-lipsync']);
  });
  it('one slow open (a smile or a yawn) is not talking', () => {
    const frames = tms().map((t) => ({ t, mouth: mouth(t < 1.5 ? 0.01 : 0.2) }));
    expect(analyzeMouth({ frames, ...e }).talking).toBe(false);
  });
  it('no face at all: unknown / no-face', () => {
    const r = analyzeMouth({ frames: tms().map((t) => ({ t, mouth: null })), ...e });
    expect(r).toMatchObject({ verdict: 'unknown', reason: 'no-face', coverage: 0, agreement: null });
  });
  it('never scores under 40% face coverage, scores at 40% and above', () => {
    const mk = (n) => talk(0).map((f, i) => (i < n ? f : { t: f.t, mouth: null }));
    const low = analyzeMouth({ frames: mk(11), ...e }); // 11/30 = 36.7%
    expect(low.verdict).toBe('unknown'); expect(low.reason).toBe('low-coverage'); expect(low.coverage).toBeLessThan(MIN_COVERAGE);
    expect(analyzeMouth({ frames: mk(12), ...e }).verdict).not.toBe('unknown'); // 12/30 = 40%
  });
  it('empty input is unknown, never a verdict', () => {
    expect(analyzeMouth({}).verdict).toBe('unknown');
    expect(analyzeMouth({ frames: talk(0).slice(0, 5), ...e }).reason).toBe('too-few-frames');
  });
  it('normalises per take: the same movement at half the amplitude reaches the same verdict', () => {
    const big = analyzeMouth({ frames: talk(0, 0.18), ...e }); const small = analyzeMouth({ frames: talk(0, 0.1), ...e });
    expect(big.verdict).toBe(small.verdict); expect(big.talking).toBe(true); expect(small.talking).toBe(true);
    expect(Math.max(...small.series.mouth)).toBeGreaterThan(0.9);
  });
  it('a movement below the visible threshold is not talking', () => {
    expect(TALK_RANGE).toBeGreaterThan(0.02);
    expect(analyzeMouth({ frames: talk(0, 0.02), ...e }).talking).toBe(false);
  });
  it('tolerates a small audio/camera offset (lag search)', () => {
    const r = analyzeMouth({ frames: talk(0.1), ...e });
    expect(r.agreement).toBeGreaterThan(0.5); // a 100 ms offset is forgiven by the lag search (a bit under the 0.6 match line on this square-wave rhythm)
  });
});

describe('helpers', () => {
  it('reads blendshapes, and null when the mouth was not read', () => {
    expect(mouthFromFace({ blend: { jawOpen: 0.1, mouthClose: 0.2 } })).toEqual({ jawOpen: 0.1, mouthClose: 0.2, mouthFunnel: 0, mouthPucker: 0 });
    expect(mouthFromFace({ blend: { eyeBlinkLeft: 1 } })).toBeNull(); expect(mouthFromFace(null)).toBeNull();
    expect(mouthActivity(null)).toBeNull(); expect(mouthActivity(mouth(0.2, { mouthClose: 1 }))).toBeCloseTo(0.1, 5);
  });
  it('smooths and fills single-frame gaps only', () => {
    expect(smoothSeries([0, null, 0.2, null, null, 0.3])).toEqual([expect.any(Number), expect.any(Number), expect.any(Number), null, null, expect.any(Number)]);
  });
  it('pearson, percentile and agreement behave', () => {
    expect(pearson([1, 2, 3], [2, 4, 6])).toBeCloseTo(1); expect(pearson([1, 1, 1], [1, 2, 3])).toBe(0);
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3); expect(percentile([], 0.5)).toBe(0);
    expect(agreement([1, 2], [1, 2]).pairs).toBe(0);
  });
  it('window: the greeting length within the take, at most 10 s; times start inside the window', () => {
    expect(greetingWindow(2.4, 30)).toBe(2.4); expect(greetingWindow(2.4, 1.5)).toBe(1.5); expect(greetingWindow(40, 90)).toBe(10); expect(greetingWindow(0, 30)).toBe(0);
    const t = windowTimes(3); expect(t).toHaveLength(30); expect(t[0]).toBeGreaterThan(0); expect(t[29]).toBeLessThan(3); expect(windowTimes(0)).toEqual([]);
  });
  it('advice is only offered for risky, and as ids', () => {
    expect(mouthAdvice('ok')).toEqual([]); expect(mouthAdvice({ verdict: 'unknown' })).toEqual([]); expect(mouthAdvice('risky')).toHaveLength(4);
  });
});
