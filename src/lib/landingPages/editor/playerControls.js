/**
 * VP-067 Picture-in-Picture and VP-068 playback speed and quality: the pure parts.
 *  - speed: PLAYBACK_RATES (0.75x to 2x), applied as defaultPlaybackRate + playbackRate so it survives a quality switch
 *  - Picture-in-Picture: shown only where the browser really offers it (pipAvailable) and the video allows it
 *  - quality: extra versions of the same video the owner uploaded, one per line "720p | https://...". A plain MP4 has no
 *    levels of its own, so a menu appears only when the owner listed at least one extra version (an HLS stream picks its own).
 */
import { PLAYBACK_RATES, pipAvailable, togglePip, qualityOptions } from '../enhance/interactive.js';

export { PLAYBACK_RATES, pipAvailable, togglePip, qualityOptions };

export const MAX_QUALITIES = 6;

/**
 * @param {string} text the owner's lines
 * @param {(url:string)=>boolean} playable true for an https video file address
 * @returns {{name:string, height:number, url:string}[]} the page's own video first ("Original", url ''), then the extras; [] when there are no extras
 */
export function parseQualities(text, playable) {
  const extra = String(text || '').split(/\r?\n/).slice(0, MAX_QUALITIES).map((line) => {
    const [name, ...rest] = line.split('|');
    const url = rest.join('|').trim();
    const label = String(name || '').trim().slice(0, 20);
    return url && label && /^https:\/\//i.test(url) && playable(url) ? { name: label, height: /^\d{3,4}p$/i.test(label) ? parseInt(label, 10) : 0, url } : null;
  }).filter(Boolean);
  return extra.length ? [{ name: 'Original', height: 0, url: '' }, ...extra] : [];
}

/** The rate to apply: only one of the offered speeds, else normal speed. */
export const safeRate = (r) => (PLAYBACK_RATES.includes(Number(r)) ? Number(r) : 1);

/** Apply a speed to a <video>. Both properties, so a reload of the source (quality switch) keeps the speed. */
export function applyRate(video, r) {
  if (!video) return;
  const rate = safeRate(r);
  try { video.defaultPlaybackRate = rate; video.playbackRate = rate; } catch { /* a video element that refuses it keeps normal speed */ }
}
