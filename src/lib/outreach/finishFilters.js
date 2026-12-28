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
  rnnoise: 0,         // 0..1: remove background noise with the RNNoise model (0 = off). Runs before the filters below, in mediaTools.finishVideo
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
  segments: [],       // [[from, to], ...] the parts of the video to keep, IN THIS ORDER (split + reorder), seconds of the video before finishing; [] = all of it
  freeze: null,       // { at, hold }: hold the picture at `at` (seconds of the video before finishing) for `hold` seconds, the sound is silent meanwhile
});

const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const r2 = (n) => Math.round(n * 100) / 100;
export const MAX_FADE = 10;
export const MAX_MUTES = 12;
export const SPEED_RANGE = Object.freeze([0.5, 2]);
export const MAX_SEGMENTS = 12;
export const FREEZE_RANGE = Object.freeze([0.5, 5]);
export const MIN_PART = 0.1;
export const DEFAULT_FPS = 30;
const EQ_DB = 8;

/** Clean any saved value into a valid finishing recipe. */
export function normalizeFinish(f) {
  const x = f && typeof f === 'object' ? f : {};
  const mute = (Array.isArray(x.mute) ? x.mute : [])
    .map((m) => (Array.isArray(m) ? [r2(clamp(m[0], 0, 36000, NaN)), r2(clamp(m[1], 0, 36000, NaN))] : null))
    .filter((m) => m && Number.isFinite(m[0]) && Number.isFinite(m[1]) && m[1] - m[0] >= 0.1)
    .sort((a, b) => a[0] - b[0])
    .slice(0, MAX_MUTES);
  const segments = (Array.isArray(x.segments) ? x.segments : [])
    .map((m) => (Array.isArray(m) ? [r2(clamp(m[0], 0, 36000, NaN)), r2(clamp(m[1], 0, 36000, NaN))] : null))
    .filter((m) => m && Number.isFinite(m[0]) && Number.isFinite(m[1]) && m[1] - m[0] >= MIN_PART)
    .slice(0, MAX_SEGMENTS); // the ORDER is the point: not sorted
  const fz = x.freeze && typeof x.freeze === 'object' ? x.freeze : null;
  const freeze = fz && Number.isFinite(Number(fz.at)) && fz.at !== null && fz.at !== '' && Number(fz.at) >= 0
    ? { at: r2(clamp(fz.at, 0, 36000, 0)), hold: r2(clamp(fz.hold, FREEZE_RANGE[0], FREEZE_RANGE[1], 1)) } : null;
  return {
    noise: !!x.noise, rnnoise: r2(clamp(x.rnnoise, 0, 1, 0)), voice: !!x.voice, compress: !!x.compress,
    fadeIn: r2(clamp(x.fadeIn, 0, MAX_FADE, 0)), fadeOut: r2(clamp(x.fadeOut, 0, MAX_FADE, 0)),
    mute,
    sharpen: r2(clamp(x.sharpen, 0, 1, 0)), smooth: !!x.smooth, autoLight: !!x.autoLight,
    shadows: r2(clamp(x.shadows, -1, 1, 0)), highlights: r2(clamp(x.highlights, -1, 1, 0)),
    steady: !!x.steady,
    speed: r2(clamp(x.speed, SPEED_RANGE[0], SPEED_RANGE[1], 1)),
    bass: r2(clamp(x.bass, -1, 1, 0)), treble: r2(clamp(x.treble, -1, 1, 0)),
    segments, freeze,
  };
}

export const arrangeWanted = (f) => { const n = normalizeFinish(f); return n.segments.length > 0 || !!n.freeze; };

/**
 * The finished video as an ordered list of pieces, on the timeline of the video BEFORE finishing:
 *   { kind: 'clip', from, to }  (to = null: until the end, when the length is unknown)
 *   { kind: 'freeze', at, hold, atEnd }
 * Empty when nothing is rearranged. `duration` (seconds of the video before finishing) caps the parts; 0 = unknown.
 */
export function arrangement(finish, duration = 0) {
  const f = normalizeFinish(finish);
  if (!arrangeWanted(f)) return [];
  const cap = duration > 0 ? duration : null;
  const parts = (f.segments.length ? f.segments : [[0, cap]])
    .map(([a, b]) => ({ from: a, to: cap != null && b != null ? Math.min(b, cap) : b }))
    .filter((p) => p.to == null || p.to - p.from >= 0.04);
  const out = []; let placed = !f.freeze;
  const clip = (from, to) => { if (to == null || to - from >= 0.02) out.push({ kind: 'clip', from, to }); };
  for (const p of parts) {
    const z = f.freeze;
    if (!placed && z.at >= p.from && (p.to == null || z.at <= p.to)) {
      clip(p.from, z.at);
      const tail = p.to == null || z.at < p.to - 0.04;
      out.push({ kind: 'freeze', at: z.at, hold: z.hold, atEnd: !tail });
      if (tail) clip(z.at, p.to);
      placed = true;
    } else clip(p.from, p.to);
  }
  return out;
}

/**
 * THE one place the finished video's length is worked out. `duration` is the length of the video before finishing (seconds).
 * Parts that are kept and re-ordered, a freeze frame that is added, and the playback speed are all counted. 0 when it cannot be known.
 */
export function finishedDuration(finish, duration = 0) {
  const f = normalizeFinish(finish);
  const pieces = arrangement(f, duration);
  let len = duration > 0 ? duration : 0;
  if (pieces.length) {
    if (pieces.some((p) => p.kind === 'clip' && p.to == null)) return 0;
    len = pieces.reduce((n, p) => n + (p.kind === 'freeze' ? p.hold : p.to - p.from), 0);
  }
  return len > 0 ? r2(len / f.speed) : 0;
}

/**
 * Where moments of the video before finishing land in the finished video: maps the edit's segments ({ src, from, to }, back to back)
 * through the kept parts, the freeze and the speed, so captions and chapters stay on the finished timeline.
 * Segments come back with an optional `rate` (speed) that toOutputTime understands; a freeze is a { src: 'freeze' } segment.
 */
export function finishSegments(segs, finish, duration = 0) {
  const f = normalizeFinish(finish);
  if (!Array.isArray(segs)) return segs;
  const pieces = arrangement(f, duration);
  if (!pieces.length && f.speed === 1) return segs;
  const rate = f.speed !== 1 ? { rate: f.speed } : {};
  const placed = []; let at = 0;
  for (const s of segs) { placed.push({ ...s, at, len: s.to - s.from }); at += s.to - s.from; }
  const whole = pieces.length ? pieces : [{ kind: 'clip', from: 0, to: at }];
  const out = [];
  for (const p of whole) {
    if (p.kind === 'freeze') { out.push({ src: 'freeze', from: 0, to: p.hold, ...rate }); continue; }
    const to = p.to == null ? at : p.to;
    for (const s of placed) {
      const a = Math.max(p.from, s.at); const b = Math.min(to, s.at + s.len);
      if (b - a > 0.001) out.push({ ...s, from: s.from + (a - s.at), to: s.from + (b - s.at), ...rate });
    }
  }
  return out.map(({ at: _a, len: _l, ...x }) => x);
}

/**
 * The reverse of finishSegments for time ranges: ranges on the FINISHED video ([[from, to]] seconds) → the matching ranges on the video
 * BEFORE finishing (after the parts are re-ordered, a freeze frame is added and the speed is changed). A range that crosses parts comes back in
 * pieces; a freeze frame has no counterpart before finishing. Used to place ducking under sound that is mixed in after the finishing pass.
 */
export function finishedToSource(ranges, finish, duration = 0) {
  const f = normalizeFinish(finish);
  const speed = f.speed > 0 ? f.speed : 1;
  const pieces = arrangement(f, duration);
  const r3 = (n) => Math.round(n * 1000) / 1000;
  const whole = pieces.length ? pieces : [{ kind: 'clip', from: 0, to: duration > 0 ? duration : null }];
  const out = [];
  for (const [a, b] of ranges || []) {
    let at = 0;
    for (const p of whole) {
      if (p.kind === 'freeze') { at += p.hold / speed; continue; }
      const to = p.to == null ? (duration > 0 ? duration : Infinity) : p.to;
      const len = (to - p.from) / speed;
      const x = Math.max(a, at); const y = Math.min(b, at + len);
      if (y - x > 0.001) out.push([r3(p.from + (x - at) * speed), r3(p.from + (y - at) * speed)]);
      at += len;
    }
  }
  return out;
}

/** Frame stepping: the frame rate to use (the clip's own when known and sensible, else 30). */
export const cleanFps = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 5 && n <= 120 ? n : DEFAULT_FPS; };
/** The time one frame before (dir -1) or after (dir +1) `t`, kept inside the video. */
export function stepTime(t, dir, { fps = DEFAULT_FPS, duration = 0 } = {}) {
  const r = cleanFps(fps);
  const last = duration > 0 ? Math.max(0, duration - 1 / r) : Infinity;
  const frame = Math.round((Number(t) || 0) * r) + (dir < 0 ? -1 : 1);
  return Math.round(Math.min(last, Math.max(0, frame / r)) * 1000) / 1000;
}
export const frameReadout = (t, fps = DEFAULT_FPS) => `frame ${Math.round((Number(t) || 0) * cleanFps(fps))} \u00b7 ${(Number(t) || 0).toFixed(2)} s`;

export const audioWanted = (f) => { const n = normalizeFinish(f); return n.noise || n.rnnoise > 0 || n.voice || n.compress || n.fadeIn > 0 || n.fadeOut > 0 || n.mute.length > 0 || n.speed !== 1 || n.bass !== 0 || n.treble !== 0 || arrangeWanted(n); };
export const pictureWanted = (f) => { const n = normalizeFinish(f); return n.sharpen > 0 || n.smooth || n.autoLight || n.shadows !== 0 || n.highlights !== 0 || n.steady || n.speed !== 1 || arrangeWanted(n); };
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
  // `duration` is the length before finishing; the fade has to start from the finished video's end (parts, freeze and speed counted).
  const finished = finishedDuration(f, duration);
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

const t3 = (n) => String(Math.round(n * 1000) / 1000);

/**
 * The filter graph that keeps the chosen parts in order and adds the freeze frame (trim / setpts / tpad / concat for the picture,
 * atrim / asetpts / apad / concat for the sound), ending in the labels [vc] and [ac] that the rest of the filters continue from.
 * null when nothing is rearranged. `hasAudio: false` leaves the sound out.
 */
export function arrangementGraph(finish, { duration = 0, hasAudio = true } = {}) {
  const pieces = arrangement(finish, duration);
  if (!pieces.length) return null;
  const lines = []; const labels = [];
  const AUDIO_IN = '[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo';
  pieces.forEach((p, i) => {
    if (p.kind === 'freeze') {
      const src = p.atEnd ? Math.max(0, p.at - 0.04) : p.at;
      lines.push(`[0:v]trim=start=${t3(src)},setpts=PTS-STARTPTS,trim=end_frame=1,tpad=stop_mode=clone:stop_duration=${t3(p.hold)},trim=duration=${t3(p.hold)},setpts=PTS-STARTPTS[v${i}]`);
      if (hasAudio) lines.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${t3(p.hold)},asetpts=PTS-STARTPTS[a${i}]`);
    } else {
      const range = p.to == null ? `start=${t3(p.from)}` : `start=${t3(p.from)}:end=${t3(p.to)}`;
      lines.push(`[0:v]trim=${range},setpts=PTS-STARTPTS[v${i}]`);
      // apad + atrim keep each piece of sound exactly as long as its picture, so the parts never drift apart.
      if (hasAudio) lines.push(`${AUDIO_IN},atrim=${range},asetpts=PTS-STARTPTS${p.to == null ? '' : `,apad=whole_dur=${t3(p.to - p.from)},atrim=duration=${t3(p.to - p.from)}`}[a${i}]`);
    }
    labels.push(hasAudio ? `[v${i}][a${i}]` : `[v${i}]`);
  });
  lines.push(`${labels.join('')}concat=n=${pieces.length}:v=1:a=${hasAudio ? 1 : 0}${hasAudio ? '[vc][ac]' : '[vc]'}`);
  return { graph: lines.join(';'), hasAudio };
}
