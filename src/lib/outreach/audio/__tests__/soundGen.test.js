// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { generate, generatedFile, generatedLicense, rngFrom, SFX_PRESETS, MUSIC_PRESETS, SAMPLE_RATE } from '../../../../lib/outreach/audio/soundGen.js';

const stats = (s) => { let peak = 0; let sum = 0; for (const v of s) { peak = Math.max(peak, Math.abs(v)); sum += v * v; } return { peak, rms: Math.sqrt(sum / s.length) }; };
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i += 7) h = Math.imul(h ^ Math.round(s[i] * 32767), 16777619); return h >>> 0; };

describe('generated sound effects and music (unit)', () => {
  it('makes every preset audible, within range, and the length it says', () => {
    for (const [kind, list] of [['sfx', SFX_PRESETS], ['music', MUSIC_PRESETS]]) {
      for (const p of list) {
        const g = generate(kind, p.id);
        const { peak, rms } = stats(g.samples);
        expect(g.sampleRate, p.id).toBe(SAMPLE_RATE);
        expect(peak, p.id).toBeGreaterThan(0.5); expect(peak, p.id).toBeLessThanOrEqual(0.9);
        expect(rms, p.id).toBeGreaterThan(0.03);
        expect(g.duration * SAMPLE_RATE).toBeCloseTo(g.samples.length, 0);
        if (kind === 'music') expect(g.duration).toBeCloseTo(p.seconds, 2);
        expect(g.samples.every(Number.isFinite), p.id).toBe(true);
      }
    }
  });
  it('is deterministic: the same seed gives identical samples, another seed differs', () => {
    expect(hash(generate('sfx', 'notification', { seed: 7 }).samples)).toBe(hash(generate('sfx', 'notification', { seed: 7 }).samples));
    expect(hash(generate('music', 'bed', { seed: 7 }).samples)).toBe(hash(generate('music', 'bed', { seed: 7 }).samples));
    expect(hash(generate('sfx', 'digital', { seed: 1 }).samples)).not.toBe(hash(generate('sfx', 'digital', { seed: 2 }).samples));
    expect(rngFrom(5)()).toBe(rngFrom(5)());
  });
  it('is pinned: known seeds give the recorded samples (a change to a sound is a visible change to this file)', () => {
    // Recorded from this generator; a deliberate change to a preset means re-recording these, in review. They guard against a "wrong but still audible" sound.
    const pins = [['sfx', 'notification', 7, 3809412207, 39690, 0.85], ['music', 'bed', 7, 3670555241, 423360, 0.8], ['sfx', 'pop', 1, 310487868, 7938, 0.7996]];
    for (const [kind, id, seed, sum, length, peak] of pins) {
      const g = generate(kind, id, { seed });
      expect(g.samples.length, `${kind}/${id} length`).toBe(length);
      expect(hash(g.samples), `${kind}/${id} checksum`).toBe(sum);
      expect(stats(g.samples).peak, `${kind}/${id} peak`).toBeCloseTo(peak, 3);
    }
  });
  it('does not click at the ends of one-shot sounds', () => {
    for (const p of [...SFX_PRESETS.map((x) => ['sfx', x]), ...MUSIC_PRESETS.filter((x) => !x.loop).map((x) => ['music', x])]) {
      const s = generate(p[0], p[1].id).samples;
      expect(Math.abs(s[0])).toBeLessThan(0.01); expect(Math.abs(s[s.length - 1])).toBeLessThan(0.01);
    }
  });
  it('makes loops that join: the step from the last sample to the first is no bigger than the loop\'s own steepest step', () => {
    for (const p of MUSIC_PRESETS.filter((x) => x.loop)) {
      const s = generate('music', p.id).samples;
      let steepest = 0;
      for (let i = 1; i < s.length; i += 1) steepest = Math.max(steepest, Math.abs(s[i] - s[i - 1]));
      const seamStep = Math.abs(s[0] - s[s.length - 1]); // what a looping player does at the join
      expect(steepest, p.id).toBeGreaterThan(0);
      expect(seamStep, p.id).toBeLessThanOrEqual(steepest);
    }
  });
  it('rejects an unknown preset', () => {
    expect(() => generate('sfx', 'nope')).toThrow(/Unknown sfx preset/);
    expect(() => generate('video', 'pop')).toThrow();
  });
  it('wraps a sound as a WAV file the editor can upload, and says it is original', async () => {
    const out = await generatedFile('sfx', 'pop', { seed: 3 });
    expect(out.file.name).toBe('sfx-pop-3.wav'); expect(out.file.type).toBe('audio/wav');
    const head = new Uint8Array(await out.file.arrayBuffer()).slice(0, 12);
    expect(String.fromCharCode(...head.slice(0, 4))).toBe('RIFF'); expect(String.fromCharCode(...head.slice(8, 12))).toBe('WAVE');
    // The sizes come from the header the file really carries, not from rounding the duration again.
    const view = new DataView(await out.file.arrayBuffer());
    const dataBytes = view.getUint32(40, true);
    expect(view.getUint32(4, true)).toBe(out.file.size - 8);
    expect(dataBytes).toBe(out.file.size - 44);
    expect(dataBytes % 2).toBe(0); // 16-bit mono
    expect(Math.abs(dataBytes / 2 - out.duration * SAMPLE_RATE)).toBeLessThanOrEqual(SAMPLE_RATE / 1000); // within the millisecond the duration is given in
    expect(generatedLicense(out)).toMatchObject({ kind: 'generated', attributionRequired: false, attribution: '' });
  });
});
