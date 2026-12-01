/**
 * Pure helpers shared by the playback viewers (no DOM, no network).
 * Kept separate so the logic is unit-testable and reusable across viewers.
 */

export const PLAYBACK_SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
export const ASPECT_OPTIONS = ['Auto', '16:9', '9:16', '1:1', '4:3', '21:9'];
export const NOT_AVAILABLE = 'Not Available';

export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

const isFiniteNumber = (n) => typeof n === 'number' && Number.isFinite(n);

/** m:ss, or h:mm:ss for an hour or more. Invalid input renders as 0:00. */
export function formatTime(seconds) {
  const s = isFiniteNumber(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** Playback progress 0..100. */
export function progressPercent(currentTime, duration) {
  if (!isFiniteNumber(duration) || duration <= 0) return 0;
  return clamp((currentTime / duration) * 100, 0, 100);
}

/** Pointer x position within a track rect -> seconds. */
export function timeFromPointer(clientX, rect, duration) {
  if (!rect || !rect.width || !isFiniteNumber(duration) || duration <= 0) return 0;
  return clamp((clientX - rect.left) / rect.width, 0, 1) * duration;
}

/**
 * Validate a Loop Section. Returns { ok, start, end, error }.
 * Start must be before end and both must sit inside the media.
 */
export function validateRange(start, end, duration) {
  if (!isFiniteNumber(start) || !isFiniteNumber(end)) {
    return { ok: false, error: 'Set both a start and an end.' };
  }
  const max = isFiniteNumber(duration) && duration > 0 ? duration : Infinity;
  const s = clamp(start, 0, max);
  const e = clamp(end, 0, max);
  if (e - s < 0.1) return { ok: false, error: 'The end must be after the start.' };
  return { ok: true, start: s, end: e };
}

/**
 * Where playback should jump when a Loop Section is active.
 * Returns the time to seek to, or null when no seek is needed.
 */
export function loopSeekTarget(currentTime, range) {
  if (!range || !range.ok) return null;
  if (currentTime >= range.end) return range.start;
  if (currentTime < range.start - 0.25) return range.start; // played/seeked from before the section
  return null;
}

/** Real metadata only — anything unknown is reported as "Not Available". */
export function describeMetadata({ videoWidth, videoHeight, duration, frameRate } = {}) {
  const hasSize = isFiniteNumber(videoWidth) && isFiniteNumber(videoHeight) && videoWidth > 0 && videoHeight > 0;
  return {
    duration: isFiniteNumber(duration) && duration > 0 && duration !== Infinity ? formatTime(duration) : NOT_AVAILABLE,
    resolution: hasSize ? `${videoWidth} × ${videoHeight}` : NOT_AVAILABLE,
    frameRate: isFiniteNumber(frameRate) && frameRate > 0 ? `${Math.round(frameRate * 100) / 100} fps` : NOT_AVAILABLE,
  };
}

/** CSS aspect-ratio for the selected option; "Auto" follows the real video. */
export function aspectCss(option, videoWidth, videoHeight) {
  if (option && option !== 'Auto') return option.replace(':', ' / ');
  if (videoWidth > 0 && videoHeight > 0) return `${videoWidth} / ${videoHeight}`;
  return '16 / 9';
}

/** Plain-language message for a MediaError code (no codec jargon). */
export function describeMediaError(error) {
  switch (error && error.code) {
    case 1: return 'Playback was stopped before the video loaded.';
    case 2: return 'The video could not be loaded. Check your connection and try again.';
    case 3: return 'This browser could not play the video. The file may be damaged.';
    case 4: return "This video's format or its location isn't supported here. It may be blocked by the host or use a format this browser can't play.";
    default: return 'This video could not be played.';
  }
}

export function escapeAttr(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Keyboard shortcuts must never fire while the user is typing. */
export function isEditableTarget(el) {
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'textarea' || tag === 'select') return true;
  if (tag === 'input') return !['range', 'button', 'checkbox', 'radio'].includes((el.type || '').toLowerCase());
  return !!el.isContentEditable;
}

/* ---------- local preferences, scoped per signed-in user ---------- */

const PREFS_PREFIX = 'sv.playback.v1';
const prefsKey = (userId) => `${PREFS_PREFIX}:${userId || 'anon'}`;

const safeStorage = (storage) => {
  try { return storage || globalThis.localStorage || null; } catch { return null; }
};

const HEX = /^#[0-9a-f]{6}$/i;
const PICTURE_RANGES = { brightness: [50, 150], contrast: [50, 150], saturation: [0, 200], hue: [-180, 180], warmth: [-100, 100], sepia: [0, 100], grayscale: [0, 100], blur: [0, 10] };

/** The viewer's remembered picture / caption / cover choices: only known keys, clamped, never free text or URLs. */
export function sanitizeViewerPrefs(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  if (raw.remember === true) out.remember = true;
  if (raw.picture && typeof raw.picture === 'object') {
    const picture = {};
    Object.entries(PICTURE_RANGES).forEach(([k, [lo, hi]]) => { if (isFiniteNumber(raw.picture[k])) picture[k] = clamp(raw.picture[k], lo, hi); });
    if (Object.keys(picture).length) out.picture = picture;
  }
  const c = raw.captions;
  if (c && typeof c === 'object') {
    const caps = {};
    if (typeof c.hidden === 'boolean') caps.hidden = c.hidden;
    if (isFiniteNumber(c.opacity)) caps.opacity = clamp(c.opacity, 0, 1);
    if (isFiniteNumber(c.sizeScale)) caps.sizeScale = clamp(c.sizeScale, 0.5, 3);
    if (isFiniteNumber(c.boxOpacity)) caps.boxOpacity = clamp(c.boxOpacity, 0, 1);
    ['color', 'highlightColor', 'boxColor'].forEach((k) => { if (HEX.test(c[k] || '')) caps[k] = c[k]; });
    if (typeof c.box === 'boolean') caps.box = c.box;
    if (['top', 'middle', 'bottom'].includes(c.position)) caps.position = c.position;
    if (Object.keys(caps).length) out.captions = caps;
  }
  const v = raw.cover;
  if (v && typeof v === 'object') {
    const cover = {};
    if (typeof v.on === 'boolean') cover.on = v.on;
    if (v.mode === 'blur' || v.mode === 'solid') cover.mode = v.mode;
    if (isFiniteNumber(v.top)) cover.top = clamp(v.top, 0, 1);
    if (isFiniteNumber(v.height)) cover.height = clamp(v.height, 0.04, 0.6);
    if (Object.keys(cover).length) out.cover = cover;
  }
  return out;
}

/** Only whitelisted, primitive playback preferences are stored — never URLs or media. */
export function sanitizePrefs(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  if (isFiniteNumber(raw.volume)) out.volume = clamp(Math.round(raw.volume), 0, 100);
  if (typeof raw.muted === 'boolean') out.muted = raw.muted;
  if (isFiniteNumber(raw.speed) && PLAYBACK_SPEEDS.includes(raw.speed)) out.speed = raw.speed;
  if (raw.view === 'simple' || raw.view === 'advanced') out.view = raw.view;
  if (['tl', 'tr', 'bl', 'br'].includes(raw.miniCorner)) out.miniCorner = raw.miniCorner;
  if (isFiniteNumber(raw.miniWidth)) out.miniWidth = clamp(Math.round(raw.miniWidth), 200, 560);
  if (raw.viewer && typeof raw.viewer === 'object') out.viewer = sanitizeViewerPrefs(raw.viewer);
  return out;
}

export function loadPrefs(userId, storage) {
  const s = safeStorage(storage);
  if (!s) return {};
  try { return sanitizePrefs(JSON.parse(s.getItem(prefsKey(userId)) || '{}')); } catch { return {}; }
}

export function savePrefs(userId, patch, storage) {
  const s = safeStorage(storage);
  if (!s) return;
  try { s.setItem(prefsKey(userId), JSON.stringify({ ...loadPrefs(userId, s), ...sanitizePrefs(patch) })); } catch { /* quota / private mode: preferences are a convenience */ }
}

export function clearPrefs(userId, storage) {
  const s = safeStorage(storage);
  if (!s) return;
  try { s.removeItem(prefsKey(userId)); } catch { /* ignore */ }
}

/* ---------- frame-based helpers (Remotion compositions) ---------- */

/** Clamp to a valid frame index for a composition of `durationInFrames`. */
export function clampFrame(frame, durationInFrames) {
  const last = Math.max(0, Math.floor(durationInFrames || 1) - 1);
  return clamp(Number.isFinite(frame) ? Math.round(frame) : 0, 0, last);
}

export const stepFrame = (frame, delta, durationInFrames) => clampFrame(frame + delta, durationInFrames);

/** Loop Section in frames. Returns { ok, inFrame, outFrame, error }. */
export function validateFrameRange(inFrame, outFrame, durationInFrames) {
  if (!Number.isFinite(inFrame) || !Number.isFinite(outFrame)) return { ok: false, error: 'Set both a start and an end.' };
  const a = clampFrame(inFrame, durationInFrames);
  const b = clampFrame(outFrame, durationInFrames);
  if (b <= a) return { ok: false, error: 'The end must be after the start.' };
  return { ok: true, inFrame: a, outFrame: b };
}

export const frameToSeconds = (frame, fps) => (fps > 0 ? frame / fps : 0);
export const frameLabel = (frame, durationInFrames) => `Frame ${Math.floor(frame) + 1} of ${Math.max(1, Math.floor(durationInFrames || 1))}`;

/* ---------- timestamp links ---------- */

/** Accepts 90, "90", "90s", "1m30s", "1:30", "1:02:03". Returns seconds or null. */
export function parseTimestamp(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim().toLowerCase();
  if (!text) return null;
  let secs = null;
  if (/^\d+(\.\d+)?s?$/.test(text)) secs = parseFloat(text);
  else if (/^\d+:\d{1,2}(:\d{1,2})?$/.test(text)) secs = text.split(':').reduce((acc, p) => acc * 60 + Number(p), 0);
  else {
    const m = text.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?$/);
    if (m && (m[1] || m[2] || m[3])) secs = Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
  }
  return secs !== null && Number.isFinite(secs) && secs >= 0 && secs < 86400 ? secs : null;
}

/** Adds ?t= to a destination URL the app says supports seeking. Other parameters (campaign, recipient) are preserved. */
export function timestampUrl(url, seconds, base = 'https://local.invalid/') {
  try {
    const u = new URL(url, base);
    u.searchParams.set('t', String(Math.max(0, Math.floor(seconds))));
    return base === 'https://local.invalid/' && !/^[a-z]+:/i.test(url) ? u.pathname + u.search + u.hash : u.toString();
  } catch { return null; }
}
