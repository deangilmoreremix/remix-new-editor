// src/lib/outreach/audio/audioMix.js
//
// The audio part of the edit recipe, as data: background music (position, trim, fades, loop, mute, level), sound effects at times, and
// ducking (the music dips under speech). Pure functions; the timeline renderer (the same one the preview and the export use) does the
// playing. Music and effects are ordinary audio clips of the editor's own timeline project, so what you hear in the preview is what is
// exported. Ducking is a volume curve on the music clip (the existing duckingKeyframes), driven by where speech is.
import { duckingKeyframes } from '../../editor/agent/audioGen.js';
import { normalizeLicense, modificationNote } from './audioLicense.js';

export const MAX_SFX = 24;
export const MAX_LOOP_CLIPS = 1000; // a one-second track still fills a 15-minute video
/** An effect whose length is not known plays at most this long (the studio reads the length when it adds a file, so this is a safety net, never a bed to the end of the video). */
export const SFX_UNKNOWN_MAX = 30;
const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const r3 = (n) => Math.round(n * 1000) / 1000;
const okUrl = (u) => typeof u === 'string' && /^(https:\/\/|blob:|data:audio\/|\/)/.test(u);

export const DUCK_DEFAULT = Object.freeze({ on: false, amount: 0.35 });
/** A new project ducks by default; a project saved before ducking existed (no `duck` field) keeps its music exactly as it was. */
export const DUCK_NEW = Object.freeze({ on: true, amount: 0.35 });

export function normalizeDuck(d) {
  if (!d || typeof d !== 'object') return { ...DUCK_DEFAULT };
  return { on: !!d.on, amount: r3(clamp(d.amount, 0.05, 1, 0.35)) };
}

/** Background music. `at` = where it starts on the finished timeline, `trimIn` = seconds skipped at the start of the file. */
export function normalizeMusic(m) {
  if (!m || !okUrl(m.src)) return null;
  const duration = r3(clamp(m.duration, 0, 1e5, 0));
  const music = {
    src: m.src, name: String(m.name || 'Music').slice(0, 80),
    volume: r3(clamp(m.volume, 0, 1, 0.15)), duration,
    at: r3(clamp(m.at, 0, 36000, 0)), trimIn: r3(clamp(m.trimIn, 0, duration > 0 ? duration : 1e5, 0)), // never past the end of a file of known length
    fadeIn: r3(clamp(m.fadeIn, 0, 30, 0)), fadeOut: r3(clamp(m.fadeOut, 0, 30, 0)),
    loop: !!m.loop, muted: !!m.muted,
  };
  const license = normalizeLicense(m.license);
  if (license) music.license = { ...license, modification: modificationNote(music) };
  return music;
}

export function normalizeSfx(list) {
  return (Array.isArray(list) ? list : []).filter((s) => s && okUrl(s.src)).map((s, i) => {
    const duration = r3(clamp(s.duration, 0, 600, 0));
    const fx = {
      id: String(s.id || `sfx-${i + 1}`).slice(0, 40), src: s.src, name: String(s.name || 'Sound effect').slice(0, 80),
      at: r3(clamp(s.at, 0, 36000, 0)), duration, trimIn: r3(clamp(s.trimIn, 0, duration > 0 ? duration : 600, 0)),
      volume: r3(clamp(s.volume, 0, 1, 0.8)), fadeIn: r3(clamp(s.fadeIn, 0, 10, 0)), fadeOut: r3(clamp(s.fadeOut, 0, 10, 0)), muted: !!s.muted,
    };
    const license = normalizeLicense(s.license);
    if (license) fx.license = { ...license, modification: modificationNote(fx) };
    return fx;
  }).slice(0, MAX_SFX);
}

export const newSfx = ({ src, name = 'Sound effect', at = 0, duration = 0, volume = 0.8, license = null }) =>
  ({ id: `sfx-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, src, name, at, duration, trimIn: 0, volume, fadeIn: 0, fadeOut: 0, muted: false, ...(license ? { license } : {}) });

/**
 * Where there is speech on the FINISHED timeline: [[start, end]] seconds, merged. `speech` = the recording's spoken lines already mapped to
 * the finished timeline ({ startMs, endMs }); voiceovers are { at, duration } (duration 0 = until the end).
 */
export function speechRanges({ speech = [], voiceovers = [], seconds }) {
  const raw = [
    ...speech.map((l) => [Number(l.startMs) / 1000, Number(l.endMs) / 1000]),
    ...voiceovers.map((v) => [v.at, v.duration > 0 ? v.at + v.duration : seconds]),
  ].filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s).map(([s, e]) => [Math.max(0, s), Math.min(seconds, e)]).filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
  return raw.reduce((acc, r) => { const last = acc[acc.length - 1]; if (last && r[0] <= last[1] + 0.05) last[1] = Math.max(last[1], r[1]); else acc.push([...r]); return acc; }, []);
}

/** Speech ranges from silences: whatever is not silent, as { startMs, endMs } (so it can go through the same mapping as caption lines). */
export function speechFromSilences(silences, duration, { pad = 0.05 } = {}) {
  const out = []; let at = 0;
  const sil = [...(silences || [])].filter((s) => s.end > s.start).sort((a, b) => a.start - b.start);
  for (const s of sil) { if (s.start - at > 0.15) out.push({ startMs: Math.round(at * 1000), endMs: Math.round((s.start + pad) * 1000) }); at = Math.max(at, s.end - pad); }
  if (duration - at > 0.15) out.push({ startMs: Math.round(at * 1000), endMs: Math.round(duration * 1000) });
  return out;
}

/**
 * The music clip(s) for the timeline. One clip normally; a looping track is repeated end to end until the video ends (each repeat is a
 * clip of its own, so preview and export play it the same way). Fades are on the first and last clip only; ducking is the volume curve.
 * `ranges` = speech ranges on the finished timeline.
 */
export function musicClips(musicIn, { seconds, ranges = [], duck = DUCK_DEFAULT }) {
  const m = normalizeMusic(musicIn);
  if (!m || m.muted || m.at >= seconds - 0.05) return [];
  const known = m.duration > 0;
  const playable = known ? m.duration - m.trimIn : 0; // seconds of the file we may play; 0 = unknown length
  if (known && !(playable > 0.05)) return []; // trimmed to (or past) the end of the file: nothing is left to play
  const pieces = [];
  if (!known) {
    pieces.push({ start: m.at, end: seconds, trimIn: m.trimIn });
  } else if (!m.loop) {
    pieces.push({ start: m.at, end: Math.min(seconds, m.at + playable), trimIn: m.trimIn });
  } else {
    for (let s = m.at; s < seconds - 0.05 && pieces.length < MAX_LOOP_CLIPS; s += playable) pieces.push({ start: s, end: Math.min(seconds, s + playable), trimIn: m.trimIn });
  }
  const dur = pieces.length ? pieces[pieces.length - 1].end - m.at : 0;
  return pieces.map((p, i) => {
    const first = i === 0; const last = i === pieces.length - 1;
    const fadeIn = first ? Math.min(m.fadeIn, dur / 2) : 0; const fadeOut = last ? Math.min(m.fadeOut, dur / 2) : 0;
    const kf = duck.on && ranges.length ? duckingKeyframes(p.start, p.end, ranges, { duck: duck.amount, ramp: 0.3, fadeIn: 0, fadeOut: 0, startLevel: 'speech', endLevel: 'speech' }) : null;
    return {
      id: i === 0 ? 'music' : `music-${i + 1}`, type: 'audio', src: m.src, start: r3(p.start), end: r3(p.end), trimIn: p.trimIn || undefined, volume: m.volume,
      ...(fadeIn > 0 ? { fadeIn } : {}), ...(fadeOut > 0 ? { fadeOut } : {}), ...(kf && kf.some((k) => k.v < 1) ? { keyframes: { volume: kf } } : {}),
    };
  });
}

/** Seconds of an effect that play: what is left of the file after the trim, or SFX_UNKNOWN_MAX when its length is not known. */
export const sfxPlayLength = (s) => (s.duration > 0 ? Math.max(0, s.duration - s.trimIn) : SFX_UNKNOWN_MAX);

/** The timeline track for the sound effects (nothing that starts after the video ends). */
export function sfxTracks(sfxIn, seconds) {
  const list = normalizeSfx(sfxIn).filter((s) => !s.muted && s.at < seconds - 0.05 && !(s.duration > 0 && s.duration - s.trimIn <= 0.05));
  if (!list.length) return [];
  return [{
    id: 'track-sfx', type: 'audio', name: 'Sound effects', muted: false, solo: false,
    items: list.map((s) => ({ id: s.id, type: 'audio', src: s.src, start: s.at, end: r3(Math.min(seconds, s.at + sfxPlayLength(s))), trimIn: s.trimIn || undefined, volume: s.volume, ...(s.fadeIn > 0 ? { fadeIn: s.fadeIn } : {}), ...(s.fadeOut > 0 ? { fadeOut: s.fadeOut } : {}) })),
  }];
}

/** All sound the edit adds: the music clips as a track (or none), and the effects track. */
export function audioTracks(edit, { seconds, speech = [], voiceovers = null }) {
  const a = edit.audio;
  const ranges = a.duck?.on && a.music ? speechRanges({ speech, voiceovers: voiceovers || a.voiceovers || [], seconds }) : [];
  const tracks = [];
  const clips = musicClips(a.music, { seconds, ranges, duck: normalizeDuck(a.duck) });
  if (clips.length) tracks.push({ id: 'track-music', type: 'audio', name: 'Music', muted: false, solo: false, items: clips });
  tracks.push(...sfxTracks(a.sfx, seconds));
  return tracks;
}

/**
 * The spoken parts of the recording, for ducking. The caption lines when there are some (they are what was said and when); otherwise the
 * stretches that are not silent, found with the browser's Web Audio (`detect(src)` → [{ start, end }] of silences). Throws when it cannot tell.
 */
export async function speechForDucking({ lines = [], wantDuck, src, duration, detect }) {
  if (!wantDuck) return lines;
  if (lines.length) return lines;
  return speechFromSilences(await detect(src), duration); // a failure is the caller's to handle (it must not be remembered as "no speech")
}

/**
 * The silence scan for ducking, shared by the preview and the export. A success is remembered per recording; a failure never is (it would
 * switch ducking off for good), and one caller giving up never cancels the scan for the next. `detect(src)` → [{ start, end }] of silences.
 * get() resolves { speech, failed, aborted }: `failed` lets the caller say that ducking is unavailable instead of silently dropping it.
 */
export function createSpeechScan({ detect }) {
  const done = new Map();
  return {
    async get({ src, duration, lines = [], wantDuck, signal }) {
      if (!wantDuck || lines.length) return { speech: lines, failed: false, aborted: false };
      if (signal?.aborted) return { speech: [], failed: false, aborted: true };
      if (!done.has(src)) {
        const p = speechForDucking({ lines, wantDuck, src, duration, detect }).then((speech) => ({ speech }), () => { if (done.get(src) === p) done.delete(src); return null; });
        done.set(src, p);
      }
      const p = done.get(src);
      const aborted = signal ? new Promise((res) => signal.addEventListener('abort', () => res('aborted'), { once: true })) : null;
      const out = await (aborted ? Promise.race([p, aborted]) : p);
      if (out === 'aborted') return { speech: [], failed: false, aborted: true };
      return out ? { speech: out.speech, failed: false, aborted: false } : { speech: [], failed: true, aborted: false };
    },
    forget() { done.clear(); },
  };
}
