import { describe, it, expect } from 'vitest';
import { analyzeAudio, soundCheckFor } from '../audioQuality.js';

const RATE = 16000;
// A "voice": a 220 Hz tone in bursts (speech) with pauses, over steady low noise.
function take({ seconds = 6, speech = 0.2, noise = 0.002, clipEvery = 0 } = {}) {
  const out = new Float32Array(seconds * RATE);
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  for (let i = 0; i < out.length; i += 1) {
    const t = i / RATE;
    const talking = Math.floor(t * 2) % 2 === 0; // half a second on, half a second off
    out[i] = (talking ? speech * Math.sin(2 * Math.PI * 220 * t) : 0) + noise * 2 * rnd();
    if (clipEvery && i % clipEvery === 0) out[i] = 1;
  }
  return out;
}

describe('audio quality check', () => {
  it('says a clean, well-leveled take is good, with a plain note', () => {
    const r = analyzeAudio(take(), RATE);
    expect(r.level).toBe('good');
    expect(r.score).toBeGreaterThanOrEqual(80);
    expect(r.clippedPercent).toBe(0);
    expect(r.snrDb).toBeGreaterThan(25);
    expect(r.notes).toEqual(['The sound looks good: clear, not distorted, and quiet in the background.']);
    expect(r.seconds).toBe(6);
  });
  it('flags a very quiet voice', () => {
    const r = analyzeAudio(take({ speech: 0.004, noise: 0.00005 }), RATE);
    expect(r.loudnessDb).toBeLessThan(-35);
    expect(r.notes.join(' ')).toMatch(/Very quiet/);
    expect(r.score).toBeLessThan(80);
  });
  it('flags distortion', () => {
    const r = analyzeAudio(take({ clipEvery: 50 }), RATE);
    expect(r.clippedPercent).toBeGreaterThan(1);
    expect(r.notes.join(' ')).toMatch(/distorted/);
    expect(r.level).not.toBe('good');
  });
  it('flags background noise close to the voice', () => {
    const r = analyzeAudio(take({ speech: 0.05, noise: 0.03 }), RATE);
    expect(r.snrDb).toBeLessThan(20);
    expect(r.notes.join(' ')).toMatch(/noise/i);
  });
  it('flags a take that is too loud', () => {
    const r = analyzeAudio(take({ speech: 0.9, noise: 0.002 }), RATE);
    expect(r.notes.join(' ')).toMatch(/Very loud/);
  });
  it('measures nothing for empty or silent input, without crashing', () => {
    expect(analyzeAudio(new Float32Array(0), RATE)).toBeNull();
    expect(analyzeAudio(null)).toBeNull();
    expect(analyzeAudio([0.1], 0)).toBeNull();
    const silent = analyzeAudio(new Float32Array(RATE), RATE);
    expect(silent.loudnessDb).toBe(-90);
    expect(silent.level).not.toBe('good');
  });
  it('keeps the score between 0 and 100', () => {
    const r = analyzeAudio(take({ speech: 0.9, noise: 0.4, clipEvery: 10 }), RATE);
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThanOrEqual(100);
  });
});

describe('which recording a sound check belongs to', () => {
  const check = { state: 'done', url: 'https://cdn.x/a.webm', result: { score: 90 } };
  it('shows the result only for the recording it was measured on', () => {
    expect(soundCheckFor(check, 'https://cdn.x/a.webm')).toBe(check);
    expect(soundCheckFor(check, 'https://cdn.x/b.webm')).toBeNull(); // a replacement recording starts clean
    expect(soundCheckFor(check, '')).toBeNull();
    expect(soundCheckFor(null, 'https://cdn.x/a.webm')).toBeNull();
    expect(soundCheckFor({ state: 'done', result: {} }, 'https://cdn.x/a.webm')).toBeNull(); // no recording recorded with it
  });
});

import { volumeConsistency, encodeWav } from '../audioQuality.js';

describe('volumeConsistency and encodeWav', () => {
  const tone = (sec, amp, sr = 16000) => Float32Array.from({ length: sec * sr }, (_, i) => amp * Math.sin((2 * Math.PI * 220 * i) / sr));
  const join = (...parts) => { const out = new Float32Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; parts.forEach((p) => { out.set(p, o); o += p.length; }); return out; };

  it('calls a steady voice even', () => {
    const r = volumeConsistency(tone(6, 0.3), 16000);
    expect(r.level).toBe('even');
    expect(r.quietParts).toEqual([]);
  });
  it('finds a much quieter stretch of speech', () => {
    const r = volumeConsistency(join(tone(3, 0.3), tone(3, 0.03), tone(3, 0.3)), 16000);
    expect(r.level).not.toBe('even');
    expect(r.quietParts).toHaveLength(1);
    expect(r.quietParts[0][0]).toBeGreaterThan(2.5);
    expect(r.quietParts[0][1]).toBeLessThan(6.5);
  });
  it('does not count silence against the voice, and returns null for too little speech', () => {
    expect(volumeConsistency(join(tone(3, 0.3), new Float32Array(48000), tone(3, 0.3)), 16000).level).toBe('even');
    expect(volumeConsistency(tone(1, 0.3), 16000)).toBeNull();
    expect(volumeConsistency(new Float32Array(0))).toBeNull();
  });
  it('writes a valid 16-bit mono WAV header and clamps samples', () => {
    const w = encodeWav([0, 1, -1, 2, -2], 16000);
    const dv = new DataView(w.buffer);
    expect(String.fromCharCode(...w.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...w.slice(8, 12))).toBe('WAVE');
    expect(dv.getUint32(24, true)).toBe(16000);
    expect(dv.getUint32(40, true)).toBe(10);
    expect(dv.getInt16(46, true)).toBe(32767);
    expect(dv.getInt16(48, true)).toBe(-32768);
    expect(dv.getInt16(50, true)).toBe(32767); // 2 clamps to 1
    expect(w.length).toBe(54);
  });
});
