// src/lib/outreach/audioInserts.js
//
// Voiceover insertion for the Video Outreach editor: recorded, uploaded or locally generated (Kokoro) speech placed on the timeline
// at a chosen time, mixed over the recording. They are audio tracks of the editor's own timeline project, so the preview and the
// rendered video play the same mix. Background music is the existing audio.music; this is the second, positioned kind.

export const MAX_VOICEOVERS = 8;
const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const r3 = (n) => Math.round(n * 1000) / 1000;
const okUrl = (u) => typeof u === 'string' && /^(https:\/\/|blob:|data:audio\/|\/)/.test(u); // the same rule as background music: no plain http, no script URLs

/** Clean a saved list of voiceovers: { id, src, name, at (s on the finished timeline), duration (s), volume 0..1 }. */
export function normalizeVoiceovers(list) {
  return (Array.isArray(list) ? list : [])
    .filter((v) => v && okUrl(v.src))
    .map((v, i) => ({
      id: String(v.id || `vo-${i + 1}`).slice(0, 40),
      src: v.src,
      name: String(v.name || 'Voiceover').slice(0, 80),
      at: r3(clamp(v.at, 0, 36000, 0)),
      duration: r3(clamp(v.duration, 0, 3600, 0)),
      volume: r3(clamp(v.volume, 0, 1, 1)),
    }))
    .slice(0, MAX_VOICEOVERS);
}

export function newVoiceover({ src, name = 'Voiceover', at = 0, duration = 0, volume = 1 }) {
  return { id: `vo-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, src, name, at, duration, volume };
}

/** The editor-timeline audio track for the voiceovers (empty when none start before the video ends). `seconds` = finished length. */
export function voiceoverTracks(edit, seconds) {
  const list = normalizeVoiceovers(edit?.audio?.voiceovers).filter((v) => v.at < seconds - 0.05);
  if (!list.length) return [];
  return [{
    id: 'track-voiceover', type: 'audio', name: 'Voiceover', muted: false, solo: false,
    items: list.map((v) => ({ id: v.id, type: 'audio', src: v.src, start: v.at, end: r3(v.duration > 0 ? Math.min(seconds, v.at + v.duration) : seconds), volume: v.volume })),
  }];
}
