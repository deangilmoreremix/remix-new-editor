/**
 * Responsive embed snippet (VP-110). Pure: the page id and the owner's choices in, one <iframe> line out.
 * Defaults give exactly the snippet the studio always copied (16:9, up to 960 wide, shrinks to its container).
 * The embedded page lives at /p/<id>?embed=1 (no tracking cookies, no heat map); its own height is the frame's height.
 */
import { pageUrl } from './ids.js';

export const EMBED_ASPECTS = Object.freeze([
  { value: '16:9', label: '16:9 (wide video)', ratio: '16/9' },
  { value: '4:3', label: '4:3', ratio: '4/3' },
  { value: '1:1', label: '1:1 (square)', ratio: '1/1' },
  { value: '9:16', label: '9:16 (tall, phone)', ratio: '9/16' },
  { value: '4:5', label: '4:5', ratio: '4/5' },
]);
export const EMBED_LAYOUTS = Object.freeze([
  { value: 'responsive', label: 'Responsive: fills the space it is placed in, up to the maximum width' },
  { value: 'fixed', label: 'Fixed size: exactly the width and height below' },
]);
// A page in a frame may start a video with sound only after a tap; the frame always allows autoplay (muted) and fullscreen.
export const EMBED_LIMITS = Object.freeze({ minWidth: 200, maxWidth: 2000, defaultWidth: 960, titleMax: 80 });

const num = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Clean choices: unknown values fall back to the defaults, sizes are clamped. */
export function normalizeEmbed(o = {}) {
  const aspect = EMBED_ASPECTS.find((a) => a.value === o.aspect) || EMBED_ASPECTS[0];
  return {
    layout: o.layout === 'fixed' ? 'fixed' : 'responsive',
    aspect: aspect.value,
    ratio: aspect.ratio,
    width: num(o.width, EMBED_LIMITS.minWidth, EMBED_LIMITS.maxWidth, EMBED_LIMITS.defaultWidth),
    title: String(o.title ?? '').replace(/\p{Cc}/gu, ' ').trim().slice(0, EMBED_LIMITS.titleMax) || 'Video',
  };
}

/** Frame height for a width and an aspect ratio, rounded to whole pixels. */
export function embedHeight(width, ratio) {
  const [w, h] = String(ratio).split('/').map(Number);
  return Math.round((Number(width) * h) / w);
}

/** @returns {string} one <iframe> element */
export function embedSnippet(id, options = {}, origin) {
  const o = normalizeEmbed(options);
  const src = `${pageUrl(id, origin)}?embed=1`;
  const h = embedHeight(o.width, o.ratio);
  const allow = 'autoplay; fullscreen';
  const style = o.layout === 'fixed'
    ? 'border:0'
    : `border:0;width:100%;max-width:${o.width}px;aspect-ratio:${o.ratio};height:auto`;
  const size = `width="${o.width}" height="${h}"`;
  return `<iframe src="${src}" ${size} style="${style}" allow="${allow}" allowfullscreen loading="lazy" title="${esc(o.title)}"></iframe>`;
}
