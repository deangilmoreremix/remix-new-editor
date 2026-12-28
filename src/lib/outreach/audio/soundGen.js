// src/lib/outreach/audio/soundGen.js
//
// Original sound effects and short musical pieces made in the browser from plain maths (oscillators, envelopes, filtered noise).
// Nothing is downloaded, nothing is licensed from anyone, no AI model or credit is used, and the same seed always gives the same samples,
// so a test can assert on them. The result is a mono Float32Array; `generatedFile` wraps it as a WAV the editor inserts like any
// uploaded file. This is not a music studio: a fixed set of presets, each with a seed for variety.
//
// Why not ZzFX or Tone.js? See docs/video-outreach/IMPLEMENTATION.md (VO-07): the presets here cover the gap, are deterministic and need no
// dependency; Tone.js (a real-time synth/transport framework) is far larger than this whole feature.

export const SAMPLE_RATE = 44100;
const TAU = Math.PI * 2;

/** A small seeded random generator (mulberry32): the same seed → the same sequence. */
export function rngFrom(seed = 1) {
  let a = (Number(seed) >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

function wave(type, ph) {
  if (type === 'square') return Math.tanh(3 * Math.sin(ph)) * 0.8; // softened, so it is not harsh
  if (type === 'tri') return (2 / Math.PI) * Math.asin(Math.sin(ph));
  return Math.sin(ph);
}

/** Add a pitched voice. `wrap` lets a tail run past the end back to the start (for loops that must join seamlessly). */
function tone(buf, t0, dur, f0, { f1 = f0, type = 'sine', gain = 1, attack = 0.004, decay = dur / 3, harm = 0, wrap = false, release = 0.004 } = {}) {
  const n0 = Math.round(t0 * SAMPLE_RATE); const n = Math.max(1, Math.round(dur * SAMPLE_RATE));
  let ph = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / SAMPLE_RATE;
    ph += (TAU * (f0 + (f1 - f0) * (i / n))) / SAMPLE_RATE;
    let s = wave(type, ph);
    if (harm) s += harm * Math.sin(2 * ph) + harm * 0.5 * Math.sin(3 * ph);
    const e = (attack > 0 && t < attack ? t / attack : Math.exp(-(t - attack) / decay)) * Math.min(1, (dur - t) / release);
    let idx = n0 + i;
    if (idx >= buf.length) { if (!wrap) break; idx %= buf.length; }
    buf[idx] += s * e * gain;
  }
}

/** Add filtered noise: a low-pass whose cut-off sweeps lp0 → lp1, minus a slower one (a band that moves). */
function noise(buf, rng, t0, dur, { gain = 1, attack = 0.005, decay = dur / 3, lp0 = 4000, lp1 = lp0, low = 0, wrap = false } = {}) {
  const n0 = Math.round(t0 * SAMPLE_RATE); const n = Math.max(1, Math.round(dur * SAMPLE_RATE));
  let y = 0; let z = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / SAMPLE_RATE;
    const fc = lp0 + (lp1 - lp0) * (i / n);
    const a = 1 - Math.exp((-TAU * fc) / SAMPLE_RATE);
    y += a * ((rng() * 2 - 1) - y);
    let s = y;
    if (low) { z += (1 - Math.exp((-TAU * low) / SAMPLE_RATE)) * (y - z); s = y - z; }
    const e = (t < attack ? t / attack : Math.exp(-(t - attack) / decay)) * Math.min(1, (dur - t) / 0.004);
    let idx = n0 + i;
    if (idx >= buf.length) { if (!wrap) break; idx %= buf.length; }
    buf[idx] += s * e * gain;
  }
}

/** Scale to a safe peak; fade the very ends so a cut never clicks (not for loops, which already join). */
function finish(buf, { peak = 0.85, loop = false } = {}) {
  let max = 0;
  for (let i = 0; i < buf.length; i += 1) { const a = Math.abs(buf[i]); if (a > max) max = a; }
  const k = max > 1e-9 ? peak / max : 0;
  const fade = loop ? 0 : Math.min(Math.round(0.006 * SAMPLE_RATE), buf.length >> 1);
  for (let i = 0; i < buf.length; i += 1) {
    let g = k;
    if (fade && i < fade) g *= i / fade;
    if (fade && i >= buf.length - fade) g *= (buf.length - 1 - i) / fade;
    buf[i] *= g;
  }
  return buf;
}

const alloc = (seconds) => new Float32Array(Math.round(seconds * SAMPLE_RATE));
const pick = (rng, list) => list[Math.floor(rng() * list.length) % list.length];

// ---------------------------------------------------------------- sound effects

export const SFX_PRESETS = [
  { id: 'notification', label: 'Notification chime', category: 'notifications' },
  { id: 'button', label: 'Button click', category: 'notifications' },
  { id: 'success', label: 'Success', category: 'notifications' },
  { id: 'transition', label: 'Transition whoosh', category: 'transitions' },
  { id: 'reveal', label: 'Reveal', category: 'impacts' },
  { id: 'pop', label: 'Pop', category: 'notifications' },
  { id: 'impact', label: 'Impact', category: 'impacts' },
  { id: 'digital', label: 'Short digital blip', category: 'technology' },
];

const SFX = {
  notification(rng) {
    const b = alloc(0.9); const root = pick(rng, [76, 79, 81]);
    tone(b, 0, 0.5, hz(root), { decay: 0.14, harm: 0.25, gain: 0.8 });
    tone(b, 0.13, 0.7, hz(root + 5), { decay: 0.2, harm: 0.25 });
    return finish(b);
  },
  button(rng) {
    const b = alloc(0.12); const f = 1100 + rng() * 300;
    tone(b, 0, 0.06, f, { f1: f * 0.6, decay: 0.012, gain: 0.7 });
    noise(b, rng, 0, 0.03, { decay: 0.006, lp0: 6000, gain: 0.35 });
    return finish(b);
  },
  success(rng) {
    const b = alloc(1.3); const root = pick(rng, [72, 74, 71]);
    [0, 4, 7, 12].forEach((iv, i) => tone(b, i * 0.09, 0.9, hz(root + iv), { decay: 0.22, harm: 0.3, gain: 0.7 }));
    return finish(b);
  },
  transition(rng) {
    const b = alloc(0.8);
    noise(b, rng, 0, 0.8, { attack: 0.28, decay: 0.16, lp0: 400, lp1: 7000, low: 250, gain: 1 });
    return finish(b);
  },
  reveal(rng) {
    const b = alloc(1.6);
    noise(b, rng, 0, 0.7, { attack: 0.55, decay: 0.05, lp0: 500, lp1: 8000, low: 300, gain: 0.7 });
    tone(b, 0, 0.7, 220, { f1: 880, attack: 0.5, decay: 0.2, gain: 0.35 });
    [0, 4, 7, 12].forEach((iv) => tone(b, 0.7, 0.9, hz(72 + iv), { decay: 0.3, harm: 0.3, gain: 0.5 }));
    tone(b, 0.7, 0.8, 55, { f1: 40, decay: 0.3, gain: 0.7 });
    return finish(b);
  },
  pop(rng) {
    const b = alloc(0.18); const f = 700 + rng() * 300;
    tone(b, 0, 0.14, f, { f1: f * 0.25, decay: 0.03, gain: 1 });
    return finish(b);
  },
  impact(rng) {
    const b = alloc(1.4);
    tone(b, 0, 1.2, 90, { f1: 38, decay: 0.28, gain: 1 });
    noise(b, rng, 0, 0.5, { decay: 0.07, lp0: 3000, lp1: 300, gain: 0.7 });
    return finish(b);
  },
  digital(rng) {
    const b = alloc(0.45); const steps = [0, 3, 7, 10, 12, 15];
    for (let i = 0; i < 4; i += 1) tone(b, i * 0.07, 0.06, hz(84 + pick(rng, steps)), { type: 'square', decay: 0.03, attack: 0.002, gain: 0.5 });
    return finish(b);
  },
};

// ---------------------------------------------------------------- music

export const MUSIC_PRESETS = [
  { id: 'stinger', label: 'Logo stinger', category: 'cinematic', seconds: 2, loop: false },
  { id: 'intro', label: 'Bright intro', category: 'upbeat', seconds: 6, loop: false },
  { id: 'outro', label: 'Warm outro', category: 'calm', seconds: 6, loop: false },
  { id: 'ambient', label: 'Ambient tone (loops)', category: 'ambient', seconds: 12, loop: true },
  { id: 'bed', label: 'Rhythmic bed (loops)', category: 'corporate', seconds: 9.6, loop: true },
];

const PENTA = [0, 2, 4, 7, 9];
const arpeggio = (b, rng, t0, step, count, root, { up = true, decay = 0.35, gain = 0.45, wrap = false } = {}) => {
  for (let i = 0; i < count; i += 1) {
    const idx = up ? i : count - 1 - i;
    const n = root + PENTA[(idx + Math.floor(rng() * 2)) % 5] + 12 * Math.floor(idx / 5);
    tone(b, t0 + i * step, step * 3, hz(n), { decay, harm: 0.2, gain, wrap });
  }
};

const MUSIC = {
  stinger(rng) {
    const b = alloc(2);
    const root = pick(rng, [60, 62, 65]);
    [0, 4, 7, 12, 16].forEach((iv, i) => tone(b, i * 0.05, 1.6, hz(root + iv), { attack: 0.01, decay: 0.55, harm: 0.3, gain: 0.55 }));
    tone(b, 0, 1.4, hz(root - 24), { decay: 0.4, gain: 0.8 });
    noise(b, rng, 0, 0.25, { decay: 0.04, lp0: 5000, lp1: 800, gain: 0.25 });
    return finish(b);
  },
  intro(rng) {
    const b = alloc(6); const root = pick(rng, [60, 62, 67]);
    [0, 4, 7, 11].forEach((iv) => tone(b, 0, 5.8, hz(root - 12 + iv), { type: 'tri', attack: 0.9, decay: 3.2, gain: 0.22 }));
    arpeggio(b, rng, 0.2, 0.18, 10, root + 12, { gain: 0.32 });
    [0, 4, 7, 12].forEach((iv) => tone(b, 3.6, 2.4, hz(root + iv), { attack: 0.02, decay: 0.9, harm: 0.3, gain: 0.5 }));
    tone(b, 3.6, 2.2, hz(root - 24), { decay: 0.7, gain: 0.7 });
    return finish(b);
  },
  outro(rng) {
    const b = alloc(6); const root = pick(rng, [60, 65, 67]);
    arpeggio(b, rng, 0, 0.3, 8, root + 12, { up: false, decay: 0.5, gain: 0.35 });
    [0, 4, 7, 14].forEach((iv) => tone(b, 2.4, 3.4, hz(root + iv), { attack: 0.05, decay: 1.2, harm: 0.25, gain: 0.45 }));
    tone(b, 2.4, 3.4, hz(root - 24), { decay: 1.1, gain: 0.6 });
    return finish(b);
  },
  ambient(rng) {
    // Every frequency below is a whole number of cycles over the 12 s, so the end joins the start with no click and no fade.
    const L = 12; const b = alloc(L);
    const cyc = (f) => Math.round(f * L) / L;
    const base = pick(rng, [110, 98, 123.47]);
    [1, 1.5, 2, 3, 4.5].forEach((m, i) => {
      const f = cyc(base * m);
      const n = b.length;
      const lfo = cyc(0.1 + i * 0.05); const lfoPh = rng() * TAU;
      for (let k = 0; k < n; k += 1) {
        const t = k / SAMPLE_RATE;
        b[k] += Math.sin(TAU * f * t + i) * (0.5 + 0.5 * Math.sin(TAU * lfo * t + lfoPh)) * (0.34 / (1 + i * 0.5));
      }
    });
    return finish(b, { loop: true, peak: 0.6 });
  },
  bed(rng) {
    const bpm = 100; const beat = 60 / bpm; const bars = 4; const L = bars * 4 * beat; const b = alloc(L);
    const roots = pick(rng, [[48, 45, 41, 43], [48, 43, 45, 41]]);
    for (let bar = 0; bar < bars; bar += 1) {
      const t0 = bar * 4 * beat; const r = roots[bar];
      [0, 2].forEach((q) => tone(b, t0 + q * beat, 0.35, 120, { f1: 45, decay: 0.09, gain: 0.9, wrap: true }));
      for (let e = 0; e < 8; e += 1) noise(b, rng, t0 + (e * beat) / 2, 0.05, { decay: 0.012, lp0: 9000, low: 6000, gain: e % 2 ? 0.28 : 0.14, wrap: true });
      tone(b, t0 + beat, 0.2, 200, { f1: 150, decay: 0.05, gain: 0.35, wrap: true }); tone(b, t0 + 3 * beat, 0.2, 200, { f1: 150, decay: 0.05, gain: 0.35, wrap: true });
      for (let s = 0; s < 4; s += 1) tone(b, t0 + s * beat, beat * 0.95, hz(r), { type: 'tri', decay: 0.25, gain: 0.5, wrap: true });
      for (let s = 0; s < 8; s += 1) tone(b, t0 + (s * beat) / 2, beat, hz(r + 24 + pick(rng, [0, 3, 7, 10])), { decay: 0.12, harm: 0.15, gain: 0.2, wrap: true });
      [0, 7, 12].forEach((iv) => tone(b, t0, 4 * beat, hz(r + 12 + iv), { type: 'tri', attack: 0.15, decay: 1.4, gain: 0.12, wrap: true }));
    }
    return finish(b, { loop: true, peak: 0.8 });
  },
};

/**
 * Make one sound. kind 'sfx' | 'music'; id is a preset id; seed varies the notes slightly (same seed → identical samples).
 * Returns { samples, sampleRate, duration, loop, name, id, kind, seed } or throws for an unknown preset.
 */
export function generate(kind, id, { seed = 1 } = {}) {
  const table = kind === 'music' ? MUSIC : kind === 'sfx' ? SFX : null;
  const make = table?.[id];
  if (!make) throw new Error(`Unknown ${kind} preset: ${id}`);
  const samples = make(rngFrom(seed));
  const preset = (kind === 'music' ? MUSIC_PRESETS : SFX_PRESETS).find((p) => p.id === id);
  return { samples, sampleRate: SAMPLE_RATE, duration: Math.round((samples.length / SAMPLE_RATE) * 1000) / 1000, loop: !!preset.loop, name: preset.label, id, kind, seed, category: preset.category };
}

/** The sound as a WAV File (16-bit mono) ready for the editor's upload step. */
export async function generatedFile(kind, id, opts = {}) {
  const [{ encodeWav }] = await Promise.all([import('../../../cinegen/lib/local-ai/wav')]);
  const g = generate(kind, id, opts);
  const blob = encodeWav(g.samples, g.sampleRate);
  return { file: new File([blob], `${kind}-${id}-${g.seed}.wav`, { type: 'audio/wav' }), ...g, samples: undefined };
}

/** The licence record for something made here: original, no credit needed. */
export const generatedLicense = (g) => ({
  kind: 'generated', code: 'generated', label: 'Generated in your browser (original)', url: '', provider: 'SmartVideo generator',
  title: g.name, creator: 'SmartVideo', sourceUrl: '', attributionRequired: false, attribution: '',
});
