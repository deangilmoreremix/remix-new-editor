/**
 * Playback-only captions for native video: optional SRT/VTT import, cue lookup
 * and viewer-side appearance. Never edits, burns in or exports captions.
 */
import { clamp } from './playbackCore.js';

export const MAX_SUBTITLE_BYTES = 2 * 1024 * 1024;
export const MAX_CUES = 20000;

const TIME = /(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
function toSeconds(text) {
  const m = TIME.exec(text);
  if (!m) return null;
  return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000;
}

/**
 * Remove every `open ... close` span. One forward scan with indexOf, so a file full of unmatched openers costs the
 * same as a normal one (the regex forms `<[^>]*>` and `\{\\[^}]*\}` rescan the rest of the text from each opener).
 * An opener with no closer after it, and everything past it, stays as written.
 */
function stripSpans(text, open, close) {
  let out = '';
  let at = 0;
  for (;;) {
    const start = text.indexOf(open, at);
    if (start === -1) break;
    const end = text.indexOf(close, start + open.length);
    if (end === -1) break; // no closer anywhere later, so no later opener can close either
    out += text.slice(at, start);
    at = end + close.length;
  }
  return out + text.slice(at);
}

/** Strip tags and decode the few entities WebVTT/SRT use. Output is plain text (rendered with textContent). */
export function cleanCueText(raw) {
  const noTags = stripSpans(String(raw), '<', '>');
  const decoded = noTags.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"');
  return stripSpans(decoded, '{\\', '}')
    .split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
}

/**
 * Parse SRT or WebVTT text.
 * @returns {{ cues: {start:number,end:number,text:string}[], skipped: number }}
 */
export function parseSubtitles(input) {
  const text = String(input ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = text.split(/\n{2,}/);
  const cues = [];
  let skipped = 0;
  for (const block of blocks) {
    const lines = block.split('\n');
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at === -1) {
      if (!/^(WEBVTT|NOTE|STYLE|REGION)/.test(block.trim()) && block.trim() && !/^\d+$/.test(block.trim())) skipped += 1;
      continue;
    }
    const [a, b] = lines[at].split('-->');
    const start = toSeconds(a);
    const end = toSeconds(b);
    const body = cleanCueText(lines.slice(at + 1).join('\n'));
    if (start === null || end === null || end <= start || !body) { skipped += 1; continue; }
    cues.push({ start, end, text: body });
    if (cues.length >= MAX_CUES) break;
  }
  cues.sort((x, y) => x.start - y.start);
  return { cues, skipped };
}

/** Cue shown at time t (latest-starting cue that has not ended), or null. */
export function cueAt(cues, t) {
  let lo = 0; let hi = cues.length - 1; let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start <= t) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  // Overlapping cues are rare; look back a few for one still active.
  for (let i = found; i >= 0 && i > found - 4; i -= 1) if (t < cues[i].end) return cues[i];
  return null;
}

/* ---------------- appearance ---------------- */

export const CAPTION_COLORS = { white: '#ffffff', yellow: '#ffe14d', cyan: '#5eead4', green: '#a3e635' };
export const CAPTION_DEFAULTS = Object.freeze({ size: 100, color: 'white', background: 'dark', bgOpacity: 75, highContrast: false, position: 'bottom' });

export function normalizeCaptionStyle(raw) {
  const n = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  return {
    size: clamp(Math.round(n(raw?.size, 100)), 60, 220),
    color: raw?.color in CAPTION_COLORS ? raw.color : 'white',
    background: ['none', 'dark', 'light'].includes(raw?.background) ? raw.background : 'dark',
    bgOpacity: clamp(Math.round(n(raw?.bgOpacity, 75)), 0, 100),
    highContrast: !!raw?.highContrast,
    position: raw?.position === 'top' ? 'top' : 'bottom',
  };
}

/** CSS custom-property values for the caption element. High contrast forces yellow-on-black. */
export function captionCss(style) {
  const s = normalizeCaptionStyle(style);
  const hc = s.highContrast;
  const bgBase = hc ? '0,0,0' : s.background === 'light' ? '255,255,255' : '0,0,0';
  const alpha = hc ? 1 : s.background === 'none' ? 0 : s.bgOpacity / 100;
  return {
    '--pm-cap-size': `${Math.round(s.size * 1.1) / 100}em`,
    '--pm-cap-color': hc ? CAPTION_COLORS.yellow : (s.background === 'light' ? '#111' : CAPTION_COLORS[s.color]),
    '--pm-cap-bg': `rgba(${bgBase},${alpha})`,
    '--pm-cap-shadow': s.background === 'none' && !hc ? '0 0 4px #000, 0 0 2px #000' : 'none',
  };
}

const KEY = 'sv.playback.captions.v1';
const keyFor = (u) => `${KEY}:${u || 'anon'}`;
const st = (s) => { try { return s || globalThis.localStorage || null; } catch { return null; } };
export function loadCaptionPrefs(userId, storage) {
  try {
    const raw = JSON.parse(st(storage)?.getItem(keyFor(userId)) || 'null');
    return { style: normalizeCaptionStyle(raw?.style), enabled: raw?.enabled !== false, lang: typeof raw?.lang === 'string' ? raw.lang.slice(0, 20) : '' };
  } catch { return { style: normalizeCaptionStyle({}), enabled: true, lang: '' }; }
}
export function saveCaptionPrefs(userId, prefs, storage) {
  try { st(storage)?.setItem(keyFor(userId), JSON.stringify({ style: normalizeCaptionStyle(prefs.style), enabled: prefs.enabled !== false, lang: String(prefs.lang || '').slice(0, 20) })); } catch { /* convenience only */ }
}
export function clearCaptionPrefs(userId, storage) { try { st(storage)?.removeItem(keyFor(userId)); } catch { /* ignore */ } }

/** "movie.en.srt" -> "en"; otherwise the file stem. Used as the picker label. */
export function trackLabel(fileName) {
  const stem = String(fileName || 'Subtitles').replace(/\.(srt|vtt)$/i, '');
  const m = /[._-]([a-z]{2,3}(?:-[a-z]{2,4})?)$/i.exec(stem);
  return (m ? m[1] : stem).slice(0, 30);
}
