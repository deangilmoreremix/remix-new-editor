// Free, keyless ways to give the video report a voice, built from the same script the video shows. Pure text functions: no browser, no network.
//
// What can and cannot be done (checked, not assumed): a browser's built-in speech (the Web Speech API, speechSynthesis) plays through the device's speakers.
// It gives a page no audio stream, and a page cannot record it with MediaRecorder or mix it into a file. Capturing it would mean recording the whole
// tab or the system audio, which the person must start by hand and which most browsers do not offer for system sound. So the downloaded video file is never
// given a Web Speech voice. What this module supports instead is a narrated PREVIEW (the browser speaks each scene as the video plays), the script as a
// text file, and captions (SRT and WebVTT) that line up with the silent video, which any editor can voice, caption or burn in.

const clean = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

/** Start and end, in seconds, of each scene: from the frame counts the video uses (planFrames) at its frame rate. */
export function sceneTimes(frames, fps = 30) {
  const out = []; let t = 0;
  for (const f of Array.isArray(frames) ? frames : []) {
    const len = Number.isFinite(f) && f > 0 ? f / fps : 0;
    out.push({ start: round(t), end: round(t + len) }); t += len;
  }
  return out;
}
const round = (n) => Math.round(n * 1000) / 1000;

/** Which scene is on screen at a time in seconds (the last scene once the video is past its end), or -1 for no scenes. */
export function sceneAt(times, seconds) {
  if (!times.length) return -1;
  const t = Number(seconds);
  if (!Number.isFinite(t) || t < 0) return 0;
  for (let i = 0; i < times.length; i++) if (t < times[i].end) return i;
  return times.length - 1;
}

/** How fast to speak a scene's narration so it ends about when the scene does (1 is normal speed; kept within a range that stays understandable). */
export function speechRate(narration, sceneSeconds) {
  const words = (clean(narration).match(/\S+/g) || []).length;
  const room = Number(sceneSeconds) - 0.6;
  if (!words || !(room > 0)) return 1;
  const want = (words / 2.4) / room; // an ordinary reading voice speaks about 2.4 words a second
  return Math.round(Math.min(1.3, Math.max(0.9, want)) * 100) / 100;
}

/** A scene's narration cut into short caption lines, at sentence ends, then at about 80 characters, so a caption fits two lines on screen. */
function cues(text) {
  const parts = clean(text).split(/(?<=[.!?…])\s+/).filter(Boolean);
  const out = [];
  for (const p of parts) {
    if (p.length <= 84) { out.push(p); continue; }
    let cur = '';
    for (const w of p.split(' ')) { if (cur && (cur + ' ' + w).length > 80) { out.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w; }
    if (cur) out.push(cur);
  }
  return out;
}

/** Caption cues for the whole video: each scene's narration spread over that scene's time by word count. Only text taken from the script. */
export function captionCues(scenes, times) {
  const out = [];
  (Array.isArray(scenes) ? scenes : []).forEach((s, i) => {
    const t = times[i]; if (!t || !(t.end > t.start)) return;
    const lines = cues(s && s.narration); if (!lines.length) return;
    const words = lines.map((l) => (l.match(/\S+/g) || []).length || 1);
    const total = words.reduce((a, b) => a + b, 0);
    const span = Math.max(0.2, t.end - t.start - 0.3); // leave a short pause at the end of the scene
    let at = t.start + 0.1;
    lines.forEach((text, k) => { const len = span * words[k] / total; out.push({ start: round(at), end: round(at + len), text }); at += len; });
  });
  return out;
}

const pad = (n, w = 2) => String(Math.floor(n)).padStart(w, '0');
function stamp(sec, comma) {
  const ms = Math.round(sec * 1000); const h = Math.floor(ms / 3_600_000); const m = Math.floor((ms % 3_600_000) / 60_000); const s = Math.floor((ms % 60_000) / 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)}${comma ? ',' : '.'}${pad(ms % 1000, 3)}`;
}
/** SubRip captions (.srt). */
export function toSrt(list) { return list.map((c, i) => `${i + 1}\n${stamp(c.start, true)} --> ${stamp(c.end, true)}\n${c.text}\n`).join('\n'); }
/** WebVTT captions (.vtt). */
export function toVtt(list) { return `WEBVTT\n\n${list.map((c) => `${stamp(c.start, false)} --> ${stamp(c.end, false)}\n${c.text}\n`).join('\n')}`; }

/** The script as plain text for a person or another tool to voice: one block per scene, with its time range. */
export function toScriptText(script, times) {
  const lines = [`Video report script: ${clean(script && script.host)}`, 'Made by SmartReports from a finished audit. Times match the silent video.', ''];
  ((script && script.scenes) || []).forEach((s, i) => {
    const t = times[i];
    lines.push(`Scene ${i + 1}: ${clean(s.heading)}${t ? ` (${stamp(t.start, false).slice(3, 8)} to ${stamp(t.end, false).slice(3, 8)})` : ''}`, clean(s.narration), '');
  });
  return lines.join('\n');
}

/** The voices a browser offers, in a stable order, keeping the person's own language first. Each: { name, lang, local }. A voice of another kind is dropped. */
export function pickVoices(voices, lang = 'en') {
  const list = (Array.isArray(voices) ? voices : []).filter((v) => v && typeof v.name === 'string' && typeof v.lang === 'string').map((v) => ({ name: clean(v.name).slice(0, 80), lang: clean(v.lang).slice(0, 20), local: v.localService !== false }));
  const mine = String(lang || 'en').toLowerCase().split('-')[0];
  const rank = (v) => (v.lang.toLowerCase().startsWith(mine) ? 0 : 1) * 2 + (v.local ? 0 : 1);
  return list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
