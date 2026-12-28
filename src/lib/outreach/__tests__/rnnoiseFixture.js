// Test fixture: a repeatable speech-LIKE clip (no real recording is bundled). Voiced syllables are a pitch-glide pulse train through
// formant resonators, with a little breath noise, separated by pauses; room noise is added at a known level. It is not real speech,
// so the numbers it gives are a sanity check of the denoiser, not a claim about how it sounds on a person.
export const RATE = 48000;

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const gauss = (r) => { let u = 0; for (let i = 0; i < 6; i += 1) u += r(); return (u - 3) / 0.7071; };

function resonator(f, bw, rate = RATE) {
  const r = Math.exp(-Math.PI * bw / rate); const c1 = 2 * r * Math.cos(2 * Math.PI * f / rate); const c2 = -r * r; const g = 1 - c1 - c2;
  let y1 = 0; let y2 = 0;
  return (x) => { const y = g * x + c1 * y1 + c2 * y2; y2 = y1; y1 = y; return y; };
}

/**
 * @returns {{ speech: Float32Array, noise: Float32Array, mix: Float32Array, spans: {speech:[number,number][], pause:[number,number][]} }}
 * Speech peaks near 0.3; noise is fan-like (low-passed random noise) plus a 120 Hz hum and some hiss, about 0.02 RMS.
 */
export function noisyClip({ seconds = 8, seed = 7, noiseRms = 0.02 } = {}) {
  const n = Math.round(seconds * RATE); const r = rng(seed);
  const speech = new Float32Array(n); const spans = { speech: [], pause: [] };
  const vowels = [[700, 1200, 2500], [400, 2000, 2700], [300, 800, 2400], [500, 1500, 2500]];
  let t = 0.4; let k = 0;
  while (t < seconds - 0.8) {
    const len = 0.22 + r() * 0.12; const a = Math.round(t * RATE); const b = Math.min(n, Math.round((t + len) * RATE));
    const v = vowels[k % vowels.length]; k += 1;
    const res = v.map((f) => resonator(f, 90 + f * 0.08));
    let phase = 0; const f0 = 105 + r() * 40;
    for (let i = a; i < b; i += 1) {
      const u = (i - a) / (b - a); const env = Math.sin(Math.PI * u) ** 1.5;
      const f = f0 * (1 + 0.12 * Math.sin(2 * Math.PI * 5 * (i / RATE)) + 0.1 * (u - 0.5));
      phase += f / RATE; if (phase >= 1) phase -= 1;
      const pulse = (1 - phase) ** 3 * 2 - 0.5 + 0.05 * gauss(r); // sawtooth-like glottal source
      const y = res[0](pulse) * 1 + res[1](pulse) * 0.5 + res[2](pulse) * 0.25 + 0.01 * gauss(r);
      speech[i] = env * y * 0.9;
    }
    spans.speech.push([a, b]);
    t += len + (k % 4 === 0 ? 0.55 : 0.08 + r() * 0.1);
  }
  let peak = 0; for (let i = 0; i < n; i += 1) peak = Math.max(peak, Math.abs(speech[i]));
  for (let i = 0; i < n; i += 1) speech[i] = speech[i] / peak * 0.3;
  // Pauses: stretches longer than 0.3 s with no syllable, trimmed in by 0.1 s each side.
  let prev = 0;
  for (const [a, b] of [...spans.speech, [n, n]]) { if (a - prev > 0.5 * RATE) spans.pause.push([prev + 0.15 * RATE, a - 0.15 * RATE]); prev = b; }
  const noise = new Float32Array(n); let lp = 0; let lp2 = 0;
  for (let i = 0; i < n; i += 1) {
    lp += 0.04 * (gauss(r) - lp); lp2 += 0.2 * (gauss(r) - lp2);
    noise[i] = lp * 3 + lp2 * 0.5 + 0.35 * gauss(r) + 0.5 * Math.sin(2 * Math.PI * 120 * i / RATE);
  }
  let e = 0; for (let i = 0; i < n; i += 1) e += noise[i] * noise[i];
  const g = noiseRms / Math.sqrt(e / n); for (let i = 0; i < n; i += 1) noise[i] *= g;
  const mix = new Float32Array(n); for (let i = 0; i < n; i += 1) mix[i] = speech[i] + noise[i];
  return { speech, noise, mix, spans };
}

export function rmsOver(x, spans) {
  let s = 0; let c = 0;
  for (const [a, b] of spans) for (let i = a; i < b; i += 1) { s += x[i] * x[i]; c += 1; }
  return c ? Math.sqrt(s / c) : 0;
}
export const db = (v) => 20 * Math.log10(Math.max(v, 1e-9));
