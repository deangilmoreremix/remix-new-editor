// src/lib/recorder/teleprompter.js
//
// Teleprompter (Sendspark "Scripts & Teleprompter"): the script near the camera, scrolling at a
// reading speed, with the current line highlighted, so you keep eye contact. Pure helpers here;
// the overlay is drawn by RecorderModal and the full Recorder's webcam view (DOM over the
// preview, so it is never recorded).

export const TELEPROMPTER_KEY = 'recorder-teleprompter';
export const DEFAULTS = { on: false, script: '', wpm: 140, fontSize: 24, follow: false, position: 'top', width: 'full' };

// Where the script sits over the preview. The camera is usually at the top of the screen, so 'top' keeps your eyes near it.
export const PROMPTER_POSITIONS = [
  { id: 'top', label: 'Top (near the camera)' },
  { id: 'middle', label: 'Middle' },
  { id: 'bottom', label: 'Bottom' },
];
export const prompterPosition = (p) => (PROMPTER_POSITIONS.some((x) => x.id === p) ? p : DEFAULTS.position);

// How wide the script is. A narrower column means the eyes sweep less from side to side, so it looks less like reading.
export const PROMPTER_WIDTHS = [
  { id: 'full', label: 'Full width', margin: 0 },
  { id: 'medium', label: 'Medium', margin: 15 },
  { id: 'narrow', label: 'Narrow (nearer the lens)', margin: 28 },
];
export const prompterWidth = (w) => (PROMPTER_WIDTHS.some((x) => x.id === w) ? w : DEFAULTS.width);

/** CSS for the overlay box at a position (a band 42% of the preview high) and width (centred). */
export function prompterBoxStyle(position, width = DEFAULTS.width) {
  const top = { top: '0', middle: '29%', bottom: '58%' }[prompterPosition(position)];
  const m = PROMPTER_WIDTHS.find((x) => x.id === prompterWidth(width)).margin;
  return `inset:auto;top:${top};left:${m}%;right:${m}%;height:42%;`;
}

const TOKEN_RE = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

/**
 * Fill {{firstname}}, {{company}} and the other prospect variables in a script from one contact (then the fallbacks).
 * Line breaks are kept. A variable with no value is left out, and the gap it leaves is closed.
 */
export function personalizeScript(script, contact = {}, fallbacks = {}) {
  const values = {};
  for (const [k, v] of Object.entries(contact || {})) values[k.toLowerCase()] = v;
  const fb = {};
  for (const [k, v] of Object.entries(fallbacks || {})) fb[k.toLowerCase()] = v;
  return String(script || '').split(/\r?\n/).map((line) => line.replace(TOKEN_RE, (_, key) => {
    const k = key.toLowerCase();
    return String(values[k] ?? '').trim() || String(fb[k] ?? '').trim();
  }).replace(/[ \t]{2,}/g, ' ').replace(/\s+([,.!?;:])/g, '$1').trim()).join('\n');
}

/** Which {{variables}} the script uses (lower case), so the panel can say which prospect values it needs. */
export const scriptVariables = (script) => [...new Set([...String(script || '').matchAll(TOKEN_RE)].map((m) => m[1].toLowerCase()))];

export function teleprompterSettings(t = {}) {
  return {
    on: !!t.on,
    script: String(t.script ?? '').slice(0, 6000),
    wpm: Math.max(60, Math.min(260, Math.round(Number(t.wpm) || DEFAULTS.wpm))),
    fontSize: Math.max(14, Math.min(48, Math.round(Number(t.fontSize) || DEFAULTS.fontSize))),
    // Scroll to where you are as you speak (src/lib/recorder/voiceFollow.js) instead of at `wpm`.
    follow: !!t.follow,
    position: prompterPosition(t.position),
    width: prompterWidth(t.width),
  };
}

export function loadTeleprompter(storage = globalThis.localStorage) {
  try { return teleprompterSettings(JSON.parse(storage?.getItem(TELEPROMPTER_KEY) || '{}')); } catch { return teleprompterSettings(); }
}

export function saveTeleprompter(t, storage = globalThis.localStorage) {
  try { storage?.setItem(TELEPROMPTER_KEY, JSON.stringify(teleprompterSettings(t))); } catch { /* blocked */ }
}

/** Script → lines to show: one per line of the script; long lines split at ~maxChars. */
export function scriptLines(script, maxChars = 48) {
  const out = [];
  for (const raw of String(script || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let cur = '';
    for (const w of line.split(/\s+/)) {
      if (cur && (cur + ' ' + w).length > maxChars) { out.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
    }
    if (cur) out.push(cur);
  }
  return out;
}

const wordsIn = (line) => (/^\[pause\]$/i.test(line) ? 4 : line.split(/\s+/).filter(Boolean).length); // a pause ≈ 2 s

/**
 * Where the reading is after `elapsedMs` at `wpm`: { index, progress } — the current line and how
 * far into it (0..1). Past the end: index = lines.length.
 */
export function readingPosition(lines, elapsedMs, wpm) {
  const msPerWord = 60000 / Math.max(1, wpm);
  let t = Math.max(0, elapsedMs);
  for (let i = 0; i < lines.length; i += 1) {
    const d = Math.max(1, wordsIn(lines[i])) * msPerWord;
    if (t < d) return { index: i, progress: t / d };
    t -= d;
  }
  return { index: lines.length, progress: 0 };
}

/** Where line `index` starts, in ms of reading time at `wpm` (the end of the script for an index past the last line). */
export function lineStartMs(lines, index, wpm) {
  const msPerWord = 60000 / Math.max(1, wpm);
  let t = 0;
  for (let i = 0; i < Math.min(index, lines.length); i += 1) t += Math.max(1, wordsIn(lines[i])) * msPerWord;
  return t;
}

/** How long the whole script takes to read, in seconds. */
export const readingSeconds = (lines, wpm) => lines.reduce((n, l) => n + Math.max(1, wordsIn(l)), 0) * (60 / Math.max(1, wpm));

/**
 * A small controller for an overlay: start/pause/reset follow the recording; `onFrame` is called
 * with the reading position on every animation frame while running.
 */
const defaultRaf = (f) => (globalThis.requestAnimationFrame ? globalThis.requestAnimationFrame(f) : setTimeout(f, 16));
const defaultCaf = (id) => (globalThis.cancelAnimationFrame ? globalThis.cancelAnimationFrame(id) : clearTimeout(id));

export function createTeleprompterClock({ now = () => globalThis.performance.now(), raf = defaultRaf, caf = defaultCaf } = {}) {
  let startedAt = null; let carried = 0; let id = null; let listener = null;
  const elapsed = () => carried + (startedAt == null ? 0 : now() - startedAt);
  const tick = () => { listener?.(elapsed()); id = raf(tick); };
  return {
    onFrame(f) { listener = f; },
    start() { if (startedAt != null) return; startedAt = now(); if (id == null) id = raf(tick); },
    pause() { if (startedAt == null) return; carried = elapsed(); startedAt = null; if (id != null) { caf(id); id = null; } listener?.(carried); },
    reset() { carried = 0; startedAt = null; if (id != null) { caf(id); id = null; } listener?.(0); },
    /** Jump to `ms` of reading time, keeping it running or paused as it was. */
    seek(ms) { carried = Math.max(0, Number(ms) || 0); if (startedAt != null) startedAt = now(); listener?.(elapsed()); },
    elapsed,
  };
}
