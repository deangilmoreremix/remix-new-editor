import { describe, it, expect } from 'vitest';
import { compress, normalizeFx, planSilenceCuts, applyKeep, makeTimeMap, deEss, midSide, fromMidSide, separationReport, applyPan, describeFx } from '../trackFx.js';

const RATE = 48000;
const tone = (hz, sec, amp = 0.3) => Float32Array.from({ length: Math.round(sec * RATE) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / RATE));
const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

describe('trackFx pure parts', () => {
  it('normalizeFx bounds values and drops no-op settings', () => {
    expect(normalizeFx({})).toBeNull();
    expect(normalizeFx({ highpassHz: 9999 }).highpassHz).toBe(1000);
    expect(normalizeFx({ lowpassHz: 20000 })).toBeNull();
    expect(normalizeFx({ eq: { lowDb: 99, midDb: 0, highDb: 0 } }).eq.lowDb).toBe(12);
    expect(normalizeFx({ eq: { lowDb: 0, midDb: 0, highDb: 0 } })).toBeNull();
    expect(normalizeFx({ isolate: 'x' })).toBeNull();
    expect(describeFx({ highpassHz: 100, pan: -0.5 })).toEqual(['high-pass 100 Hz', 'pan left 50%']);
  });
  it('removes long silences, keeps the pad around speech, and maps times', () => {
    const a = tone(300, 1), gap = new Float32Array(RATE * 2), b = tone(300, 1);
    const L = Float32Array.from([...a, ...gap, ...b]);
    const plan = planSilenceCuts(L, L, RATE, { thresholdDb: -45, minSilenceSec: 0.4, keepSec: 0.1 });
    expect(plan.removedSec).toBeGreaterThan(1.7); expect(plan.removedSec).toBeLessThan(1.85);
    const [out] = applyKeep([L, L], plan.keep);
    expect(out.length / RATE).toBeCloseTo(4 - plan.removedSec, 1);
    const map = makeTimeMap(plan.keep, RATE);
    expect(map(0.5)).toBeCloseTo(0.5, 2);
    expect(map(3.5)).toBeCloseTo(3.5 - plan.removedSec, 1);
  });
  it('keeps a file that is all silence', () => {
    const z = new Float32Array(RATE);
    expect(planSilenceCuts(z, z, RATE).keep).toEqual([[0, RATE]]);
  });
  it('de-esser lowers only the sibilant band', () => {
    const low = tone(500, 1, 0.2), hiss = tone(8000, 1, 0.3);
    const mix = Float32Array.from(low, (v, i) => v + hiss[i]);
    const out = deEss(mix, RATE, { freqHz: 6500, thresholdDb: -30, maxReductionDb: 10 });
    expect(out.maxReductionDb).toBeGreaterThan(5);
    const lowOnly = deEss(low, RATE, { freqHz: 6500, thresholdDb: -30, maxReductionDb: 10 });
    expect(lowOnly.maxReductionDb).toBeLessThan(0.5);
    expect(rms(lowOnly.channel.slice(RATE / 2))).toBeCloseTo(rms(low.slice(RATE / 2)), 2);
  });
  it('mid/side round-trips and reports separation quality', () => {
    const L = tone(220, 1), R = tone(330, 1);
    const { mid, side } = midSide(L, R); const r = fromMidSide(mid, side);
    expect(Math.abs(r.L[1000] - L[1000])).toBeLessThan(1e-6);
    const centred = tone(220, 1);
    expect(separationReport(centred, centred).quality).toBe('low');
    expect(separationReport(L, R).quality).not.toBe('low');
  });
  it('pan reduces the far channel only', () => {
    const x = tone(440, 0.2);
    const { L, R } = applyPan(x, x, 1);
    expect(rms(L)).toBeLessThan(1e-3); expect(rms(R)).toBeCloseTo(rms(x), 4);
  });
  it('compress adds no gain below the threshold and lowers loud sound by the ratio', () => {
    const n = 48000, quiet = new Float32Array(n).fill(0.01), loud = new Float32Array(n).fill(0.5);
    const q = compress(quiet, quiet, 48000, { thresholdDb: -20, ratio: 4 });
    expect(Math.abs(q.L[n - 1] - 0.01)).toBeLessThan(1e-4);
    const l = compress(loud, loud, 48000, { thresholdDb: -20, ratio: 4 });
    // 0.5 is -6 dB; 14 dB over the threshold at 4:1 leaves 3.5 dB over, so the level ends near -16.5 dB
    const outDb = 20 * Math.log10(l.L[n - 1]);
    expect(outDb).toBeGreaterThan(-18); expect(outDb).toBeLessThan(-15);
  });
});
