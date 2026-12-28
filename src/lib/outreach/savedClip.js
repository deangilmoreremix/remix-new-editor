// src/lib/outreach/savedClip.js
//
// What of an intro/outro clip is saved with the draft. Kept apart from editTools.js (loaded lazily with the editor) so the studio can
// save a draft BEFORE the editor tools are loaded without dropping the clips.

/**
 * The intro or outro clip as it may be saved with the draft: only one that was uploaded (an https address). A clip that is still a local
 * file (a blob: address) stops working when the page closes, so it is not saved. (VO-06: picked clips are uploaded, so they survive a reload.)
 */
export function savedClip(c) {
  const src = String(c?.src || '');
  if (!/^https:\/\/[^\s/]+/i.test(src) || src.length > 2000) return null;
  const duration = Number(c.duration);
  return { src, duration: Number.isFinite(duration) && duration > 0 ? Math.round(duration * 1000) / 1000 : 0, name: String(c.name || 'clip').slice(0, 80) };
}
