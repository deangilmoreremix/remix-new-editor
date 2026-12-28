/**
 * Pitch-preserving time stretch (SoundTouch WSOLA, `soundtouchjs`, LGPL-2.1: see THIRD_PARTY_NOTICES.md and the credits in the app).
 *
 * `rate` 1.25 plays the same words 1.25 times faster and 20% shorter, at the same pitch. This is what the Smart Speech fit chain uses
 * AFTER the voice has been asked to speak faster (and when the voice has no speed control). The library is loaded on first use as its own
 * chunk (a dynamic import), so it is not in the main bundle and can be swapped for another stretcher by replacing this one file.
 * The function that stretches is this one for the preview and the export alike: the stretched WAV is what is put on the timeline.
 */
import { decodeToMono, encodeWav16 } from './pcm.js';

export const MIN_STRETCH = 0.5;
export const MAX_STRETCH = 4;
// SoundTouch only processes whole 16384-frame blocks; zeros after the end flush the last of the speech through it.
const FLUSH_FRAMES = 16384 * 3;

/**
 * @param {Float32Array} samples mono
 * @param {number} rate speed factor: output length is about samples.length / rate
 * @param {{ sampleRate?: number, sequenceMs?: number, seekMs?: number, overlapMs?: number }} [opts] sample rate of `samples` and the WSOLA window (ms)
 * @returns {Promise<Float32Array>}
 */
export async function stretchMono(samples, rate, { sampleRate = 48000, sequenceMs = 40, seekMs = 15, overlapMs = 8 } = {}) {
  if (!(rate >= MIN_STRETCH && rate <= MAX_STRETCH)) throw new RangeError(`Stretch rate must be ${MIN_STRETCH}..${MAX_STRETCH}, got ${rate}`);
  if (Math.abs(rate - 1) < 1e-3 || samples.length === 0) return Float32Array.from(samples);
  const { SoundTouch, SimpleFilter } = await import('soundtouchjs');
  const st = new SoundTouch();
  st.stretch.setParameters(sampleRate, sequenceMs, seekMs, overlapMs); // fixed 40 ms window for speech: the automatic window (tempo-based, ~100 ms) made Whisper mishear "Acme"/"Schedule" at 1.25x and 1.4x; 40/15 ms heard every word at both
  st.tempo = rate;
  const total = samples.length;
  const source = {
    extract(target, numFrames, position) {
      const give = Math.max(0, Math.min(numFrames, total + FLUSH_FRAMES - position));
      for (let i = 0; i < give; i++) { const v = position + i < total ? samples[position + i] : 0; target[2 * i] = v; target[2 * i + 1] = v; }
      return give;
    },
  };
  const filter = new SimpleFilter(source, st);
  const want = Math.round(total / rate);
  const out = new Float32Array(want);
  const block = new Float32Array(4096 * 2);
  let done = 0;
  while (done < want) {
    const got = filter.extract(block, Math.min(4096, want - done));
    if (!got) break;
    for (let i = 0; i < got; i++) out[done + i] = block[2 * i];
    done += got;
  }
  return done === want ? out : out.subarray(0, done);
}

/**
 * Stretches (and optionally cuts to a window of) an audio file. `startSec`/`lengthSec` are in the SOURCE file, so a fit that trims
 * silence and stretches is baked into one file. Returns a WAV and its length.
 * @returns {Promise<{ blob: Blob, durationSec: number, sampleRate: number }>}
 */
export async function stretchAudio(source, rate, { startSec = 0, lengthSec = null, sampleRate = 48000 } = {}) {
  const { samples, sampleRate: sr } = await decodeToMono(source, sampleRate);
  const from = Math.max(0, Math.min(samples.length, Math.round(startSec * sr)));
  const to = lengthSec ? Math.min(samples.length, from + Math.round(lengthSec * sr)) : samples.length;
  const out = await stretchMono(samples.subarray(from, to), rate, { sampleRate: sr });
  return { blob: encodeWav16(out, sr), durationSec: out.length / sr, sampleRate: sr };
}
