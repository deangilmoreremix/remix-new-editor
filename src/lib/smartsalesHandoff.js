// src/lib/smartsalesHandoff.js
//
// One-way hand-off of an approved sales pitch from SmartSales AI (#/smartsales) into Video Outreach (#/outreach).
//
// The studios are mounted one at a time and share no React context; localStorage is already this app's cross-studio channel
// (see src/features/personalization/shared/crossStudio.ts), so the same pattern is reused here: SmartSales writes one payload,
// Outreach reads it once and clears it. Nothing is sent anywhere: this is a local clipboard between two screens.
//
// Rules:
//   - text only (never HTML), trimmed, capped at MAX_PITCH_LENGTH;
//   - one slot: saving replaces, taking clears, so an old pitch cannot leak into an unrelated campaign;
//   - a broken or hostile payload (wrong version, non-string text, oversized) reads as "no pitch" rather than throwing.
const KEY = 'smartsales.pitch.v1';
const EVENT = 'smartsales:pitch';
export const MAX_PITCH_LENGTH = 20000;

const storage = () => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // privacy mode / disabled storage
  }
};

const notify = () => {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(EVENT));
    }
  } catch {
    /* no window (tests, SSR): subscribers just do not hear about it */
  }
};

/** Saves an approved pitch. Returns the stored record, or null when there is nothing usable to store. */
export function savePitch(pitch = {}) {
  const text = typeof pitch?.text === 'string' ? pitch.text.trim().slice(0, MAX_PITCH_LENGTH) : '';
  if (!text) return null;
  const record = {
    v: 1,
    text,
    // Provenance the receiving screen can show; every field is optional and coerced to a short string.
    source: String(pitch.source || 'smartsales').slice(0, 40),
    sessionId: pitch.sessionId ? String(pitch.sessionId).slice(0, 120) : null,
    lessonId: pitch.lessonId ? String(pitch.lessonId).slice(0, 60) : null,
    industryId: pitch.industryId ? String(pitch.industryId).slice(0, 60) : null,
    businessId: pitch.businessId ? String(pitch.businessId).slice(0, 120) : null,
    businessName: pitch.businessName ? String(pitch.businessName).slice(0, 160) : null,
    score: Number.isFinite(pitch.score) ? Math.max(0, Math.min(100, Math.round(pitch.score))) : null,
    at: new Date().toISOString(),
  };
  const s = storage();
  if (!s) return null;
  try {
    s.setItem(KEY, JSON.stringify(record));
    notify();
    return record;
  } catch {
    return null; // quota or disabled storage
  }
}

/** The pending pitch, without consuming it. Returns null when there is none or it is malformed. */
export function peekPitch() {
  const s = storage();
  if (!s) return null;
  let raw;
  try {
    raw = s.getItem(KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (!data || data.v !== 1 || typeof data.text !== 'string' || !data.text.trim()) return null;
    return { ...data, text: data.text.slice(0, MAX_PITCH_LENGTH) };
  } catch {
    return null;
  }
}

/** Returns the pending pitch and clears the slot, so it is imported exactly once. */
export function takePitch() {
  const pitch = peekPitch();
  clearPitch();
  return pitch;
}

export function clearPitch() {
  const s = storage();
  if (!s) return;
  try {
    s.removeItem(KEY);
    notify();
  } catch {
    /* ignore */
  }
}

/** Calls `fn` when a pitch is saved or cleared, in this tab or another. Returns an unsubscribe function. */
export function subscribe(fn) {
  if (typeof fn !== 'function') return () => {};
  const handler = () => fn(peekPitch());
  const onStorage = (e) => {
    if (!e || e.key === KEY || e.key === null) handler();
  };
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(EVENT, handler);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(EVENT, handler);
    window.removeEventListener('storage', onStorage);
  };
}

export const PITCH_KEY = KEY;
