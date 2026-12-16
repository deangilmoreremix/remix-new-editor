/**
 * Listening presets built from standard Web Audio nodes (filters, compressor, gain, panner).
 * No AI, no models. Pure parameter maths so it can be tested without an AudioContext.
 */
import { clamp } from './playbackCore.js';

export const AUDIO_PRESETS = {
  off: { label: 'Off', lowShelf: 0, mid: 0, highShelf: 0, highpass: false, compressor: false, gain: 1 },
  voice: { label: 'Voice clarity', lowShelf: -3, mid: 4, highShelf: 2, highpass: true, compressor: true, gain: 1.05 },
  bass: { label: 'Bass boost', lowShelf: 8, mid: 0, highShelf: 0, highpass: false, compressor: false, gain: 0.95 },
  treble: { label: 'Treble boost', lowShelf: 0, mid: 0, highShelf: 6, highpass: false, compressor: false, gain: 1 },
  night: { label: 'Night (even loudness)', lowShelf: 0, mid: 1, highShelf: 0, highpass: false, compressor: true, gain: 1.25 },
};

export const VOLUME_PRESETS = [0, 25, 50, 75, 100];

export function resolveAudio(presetId, { balance = 0, loudness = 1 } = {}) {
  const p = AUDIO_PRESETS[presetId] || AUDIO_PRESETS.off;
  return {
    lowShelf: clamp(p.lowShelf, -12, 12),
    mid: clamp(p.mid, -12, 12),
    highShelf: clamp(p.highShelf, -12, 12),
    highpass: p.highpass,
    compressor: p.compressor,
    gain: clamp(p.gain * clamp(loudness, 0.5, 1.5), 0.25, 2),
    pan: clamp(balance, -1, 1),
  };
}

/** True when it is safe to route this media through Web Audio. A cross-origin file without CORS would go silent. */
export function canProcessAudio(src, crossOriginAttr, pageOrigin = globalThis.location?.origin, base = globalThis.location?.href) {
  try {
    const u = new URL(src, base);
    if (u.protocol === 'blob:' || u.protocol === 'data:') return true;
    if (u.origin === pageOrigin) return true;
    return crossOriginAttr === 'anonymous' || crossOriginAttr === 'use-credentials';
  } catch { return false; }
}

/** Map an analyser's time-domain bytes (0..255, 128 = silence) to a 0..1 level. */
export function levelFromSamples(samples) {
  if (!samples || !samples.length) return 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) peak = Math.max(peak, Math.abs(samples[i] - 128));
  return clamp(peak / 128, 0, 1);
}
