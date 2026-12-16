// src/lib/outreach/finishFilters.js
//
// The "finishing" settings for the sound and picture of an edited video, turned into FFmpeg filters. They run in the browser, in the
// FFmpeg that Video Outreach already loads for "Make it louder" and the quality presets (nothing new is installed or uploaded).
// Nothing here is a model: noise removal is FFmpeg's FFT denoiser, "voice clarity" is a fixed equaliser curve, sharpening is an
// unsharp mask. They are honest signal filters, not AI.
//
// Times for muted sections are on the FINISHED video's timeline (after cuts), in seconds.

export const FINISH = Object.freeze({
  noise: false,       // reduce steady background noise (hiss, fans, hum)
  voice: false,       // voice clarity: thin out low rumble and mud, lift the presence of speech
  compress: false,    // even out loud and quiet words
  fadeIn: 0,          // seconds of sound fading up at the start
  fadeOut: 0,         // seconds of sound fading down at the end
  mute: [],           // [[from, to], ...] sections with the sound turned off
  sharpen: 0,         // 0..1
  smooth: false,      // reduce picture grain
  autoLight: false,   // even out the exposure
  shadows: 0,         // -1..1 darken / lift the dark parts
  highlights: 0,      // -1..1 darken / lift the bright parts
  steady: false,      // reduce hand-held shake
  speed: 1,           // playback speed of the whole video, 0.5 (half) to 2 (double); sound and picture stay in step
  bass: 0,            // -1..1 less / more low end (about +-8 dB)
  treble: 0,          // -1..1 less / more high end (about +-8 dB)
});

const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const r2 = (n) => Math.round(n * 100) / 100;
export const MAX_FADE = 10;
export const MAX_MUTES = 12;
export const SPEED_RANGE = Object.freeze([0.5, 2]);
const EQ_DB = 8;

/** Clean any saved value into a valid finishing recipe. */
export function normalizeFinish(f) {
  const x = f && typeof f === 'object' ? f : {};
  const mute = (Array.isArray(x.mute) ? x.mute : [])
    .map((m) => (Array.isArray(m) ? [r2(clamp(m[0], 0, 36000, NaN)), r2(clamp(m[1], 0, 36000, NaN))] : null))
    .filter((m) => m && Number.isFinite(m[0]) && Number.isFinite(m[1]) && m[1] - m[0] >= 0.1)
    .sort((a, b) => a[0] - b[0])
    .slice(0, MAX_MUTES);
  return {
    noise: !!x.noise, voice: !!x.voice, compress: !!x.compress,
    fadeIn: r2(clamp(x.fadeIn, 0, MAX_FADE, 0)), fadeOut: r2(clamp(x.fadeOut, 0, MAX_FADE, 0)),
    mute,
    sharpen: r2(clamp(x.sharpen, 0, 1, 0)), smooth: !!x.smooth, autoLight: !!x.autoLight,
    shadows: r2(clamp(x.shadows, -1, 1, 0)), highlights: r2(clamp(x.highlights, -1, 1, 0)),
    steady: !!x.steady,
    speed: r2(clamp(x.speed, SPEED_RANGE[0], SPEED_RANGE[1], 1)),
    bass: r2(clamp(x.bass, -1, 1, 0)), treble: r2(clamp(x.treble, -1, 1, 0)),
  };
}

export const audioWanted = (f) => { const n = normalizeFinish(f); return n.noise || n.voice || n.compress || n.fadeIn > 0 || n.fadeOut > 0 || n.mute.length > 0 || n.speed !== 1 || n.bass !== 0 || n.treble !== 0; };
export const pictureWanted = (f) => { const n = normalizeFinish(f); return n.sharpen > 0 || n.smooth || n.autoLight || n.shadows !== 0 || n.highlights !== 0 || n.steady || n.speed !== 1; };
export const finishWanted = (f) => audioWanted(f) || pictureWanted(f);

/**
 * @param {object} finish
 * @param {{ duration?: number }} [o]  length of the finished video in seconds (needed for a fade out)
 * @returns {{ af: string[], vf: string[] }} filter lists in the order they should run. Loudness (louder) is added by the caller, last.
 */
export function finishFilters(finish, { duration = 0 } = {}) {
  const f = normalizeFinish(finish);
  const af = [];
  // Speed first, so every time below (mutes, the fade out) is on the finished video's own timeline.
  if (f.speed !== 1) af.push(`atempo=${f.speed}`);
  if (f.voice) af.push('highpass=f=80');
  if (f.noise) af.push('afftdn=nr=14:nf=-40:tn=1');
  if (f.voice) af.push('equalizer=f=250:t=q:w=1:g=-3', 'equalizer=f=3000:t=q:w=1:g=3', 'equalizer=f=9000:t=q:w=1:g=1.5');
  if (f.bass !== 0) af.push(`bass=g=${r2(f.bass * EQ_DB)}:f=120`);
  if (f.treble !== 0) af.push(`treble=g=${r2(f.treble * EQ_DB)}:f=5000`);
  if (f.compress) af.push('acompressor=threshold=-21dB:ratio=3:attack=10:release=200:makeup=3');
  // volume's 'enable' keeps the section's timing; the sound is off, the picture is untouched.
  for (const [a, b] of f.mute) af.push(`volume=enable='between(t,${a},${b})':volume=0`);
  if (f.fadeIn > 0) af.push(`afade=t=in:st=0:d=${f.fadeIn}`);
  // `duration` is the length before the speed change; the fade has to start from the finished video's end.
  const finished = duration > 0 ? duration / f.speed : 0;
  if (f.fadeOut > 0 && finished > 0) {
    const d = Math.min(f.fadeOut, finished);
    af.push(`afade=t=out:st=${r2(Math.max(0, finished - d))}:d=${r2(d)}`);
  }

  const vf = [];
  if (f.speed !== 1) vf.push(`setpts=PTS/${f.speed}`);
  if (f.steady) vf.push('deshake');
  if (f.smooth) vf.push('hqdn3d=3:2:4:3');
  if (f.autoLight) vf.push('normalize=strength=0.6:smoothing=24');
  if (f.shadows !== 0 || f.highlights !== 0) {
    const lo = r2(Math.min(0.5, Math.max(0, 0.25 + 0.12 * f.shadows)));
    const hi = r2(Math.min(1, Math.max(0.5, 0.75 + 0.12 * f.highlights)));
    vf.push(`curves=all='0/0 0.25/${lo} 0.75/${hi} 1/1'`);
  }
  if (f.sharpen > 0) vf.push(`unsharp=5:5:${r2(0.2 + f.sharpen * 1.3)}:5:5:0`);
  return { af, vf };
}
