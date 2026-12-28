/**
 * The editor's preview video registers itself here so the cue panel can read the playhead ("Use playhead") and jump to a time.
 * One preview video at a time (the last one registered). Everything is guarded: no video, no throw.
 */
let current = null;

export function setPreviewVideo(el) { current = el || null; }
export const hasPreviewVideo = () => !!current;
export const playheadSeconds = () => { const t = Number(current?.currentTime); return Number.isFinite(t) && t >= 0 ? Math.round(t * 10) / 10 : 0; };
export const previewDuration = () => { const d = Number(current?.duration); return Number.isFinite(d) && d > 0 ? d : 0; };
export function seekPreview(t) {
  if (!current) return false;
  try { current.currentTime = Math.max(0, Number(t) || 0); return true; } catch { return false; }
}
