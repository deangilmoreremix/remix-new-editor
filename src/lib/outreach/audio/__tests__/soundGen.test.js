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
  it('does not click at the ends of one-shot sounds', () => {
    for (const p of [...SFX_PRESETS.map((x) => ['sfx', x]), ...MUSIC_PRESETS.filter((x) => !x.loop).map((x) => ['music', x])]) {
      const s = generate(p[0], p[1].id).samples;
      expect(Math.abs(s[0])).toBeLessThan(0.01); expect(Math.abs(s[s.length - 1])).toBeLessThan(0.01);
    }
  });
  it('makes loops that join: the last sample is next to the first, and the seam is no louder than the rest', () => {
    for (const p of MUSIC_PRESETS.filter((x) => x.loop)) {
      const s = generate('music', p.id).samples;
      const { peak } = stats(s);
      const jump = Math.abs(s[0] - s[s.length - 1]);
      expect(jump, p.id).toBeLessThan(peak * 0.25);
      const seam = stats(Float32Array.from([...s.slice(-2205), ...s.slice(0, 2205)])).rms;
      expect(seam, p.id).toBeGreaterThan(stats(s).rms * 0.3);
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
    expect(out.file.size).toBe(44 + Math.round(out.duration * SAMPLE_RATE) * 2);
    expect(generatedLicense(out)).toMatchObject({ kind: 'generated', attributionRequired: false, attribution: '' });
  });
});
