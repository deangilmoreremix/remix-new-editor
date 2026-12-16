// src/lib/outreach/thumbnail.js
//
// Email thumbnails: a still of the video (or the contact's website with the camera bubble, when
// the campaign uses website backgrounds), a play button, and a short personalized line such as
// "Hi Mike, this is for you". Drawn on a canvas in the browser, saved as JPEG.
import { googleFontName, loadWebFont } from './webFonts.js';
import { fillTemplate, contactValues } from './draft.js';
import { wrapLines, coverPlacement } from './thumbnailGeometry.js';
import { drawLayout, LAYOUT_IDS, missingFor, layoutById } from './thumbnailLayouts.js';
import { qrCanvasFor } from './qrPack.js';
import { normalizeOverlay, drawOverlay } from './thumbnailOverlay.js';
export { qrCanvasFor };
export { wrapLines, coverPlacement };

export const THUMB_W = 960;
export const THUMB_H = 540;
// Animated GIF: 3 seconds at 12 fps, 600×338: shown 480 wide in email, so it stays sharp on high-resolution screens.
export const GIF_W = 600;
export const GIF_H = 338;
// Email apps struggle with big GIFs: above this the GIF is made again with fewer frames, then fewer colours.
export const GIF_MAX_BYTES = 1.5 * 1024 * 1024;
export const GIF_SECONDS = 3;
export const GIF_FPS = 12;

export const PLAY_STYLES = ['solid', 'outline', 'glass'];

const hex = (v, fallback) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : fallback);

/** The logo on a prospect's thumbnail: theirs (found on their website), the one logo you chose, or none. */
export function thumbLogo(settings, prospectLogo = '') {
  if (settings.logoMode === 'none') return '';
  if (settings.logoMode === 'one') return settings.logoUrl;
  return prospectLogo || '';
}

/** "0:27" for the duration badge. */
export function durationLabel(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
/** The words a layout can show, as typed. Nothing is made up: a layout that needs one you left empty is not drawn. */
export function layoutText(x = {}) {
  const o = x && typeof x === 'object' ? x : {};
  const services = (Array.isArray(o.services) ? o.services : String(o.services || '').split(/[,\n]/)).map((v) => clip(v, 30)).filter(Boolean).slice(0, 4);
  const rating = Math.max(0, Math.min(5, Number(o.rating) || 0));
  return { offer: clip(o.offer, 60), quote: clip(o.quote, 140), event: clip(o.event, 60), cta: clip(o.cta, 28), city: clip(o.city, 40), rating, services };
}

/** The host of a website, without "www." ('' when it is not a web address). */
export function domainOf(url) {
  try { return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, ''); } catch { return ''; }
}

/**
 * What a layout is given for one prospect: their name, company and website, the words you typed, a picture of their business you chose and the QR of their own link.
 * `picture` and `qr` are loaded images/canvases (or null). The colours are the brand colour you picked, when you picked one.
 */
export function layoutInputs({ contact = {}, settings = thumbSettings(), picture = null, site = null, qr = null } = {}) {
  const lt = settings.layoutText || layoutText();
  const brand = settings.bannerColor && settings.bannerColor !== '#000000' ? { primary: settings.bannerColor } : {};
  return {
    firstName: String(contact.firstName || '').trim(), company: String(contact.company || '').trim(), domain: domainOf(contact.website || ''),
    city: lt.city || String(contact.city || '').trim(), offer: lt.offer, quote: lt.quote, rating: lt.rating, event: lt.event, cta: lt.cta, services: lt.services,
    picture, site, qr, brand,
  };
}

/**
 * The layout one prospect gets: the one chosen for them alone (`email.thumbLayouts[contactId]`, where 'classic' means the classic design) or the campaign's.
 * Anything that is not one of the 30 layouts falls back to the campaign's choice.
 */
export function layoutFor(settings, email, contactId) {
  const own = email?.thumbLayouts && Object.prototype.hasOwnProperty.call(email.thumbLayouts, contactId) ? email.thumbLayouts[contactId] : undefined;
  if (own === 'classic') return '';
  return LAYOUT_IDS.includes(own) ? own : settings.layout || '';
}

/** What a layout is still missing for a prospect, in plain words, so the picker can say why it would not be used. */
export function layoutNeeds(id, data) { const l = layoutById(id); return l ? missingFor(l, { ...data, w: 1, h: 1 }) : []; }

/** Thumbnail settings with defaults (stored in draft.email.thumb). */
export function thumbSettings(t = {}) {
  const play = t.play || {};
  return {
    type: t.type === 'static' ? 'static' : 'gif',
    // One of the 30 template styles (personalized thumbnail engine), or '' for the classic look.
    template: /^[a-z0-9-]{1,40}$/.test(t.template || '') ? t.template : '',
    // An optional second look to compare against (A/B): prospects are split between the two by a fixed rule.
    abTemplate: /^[a-z0-9-]{1,40}$/.test(t.abTemplate || '') ? t.abTemplate : '',
    start: Math.max(0, Number(t.start) || 0),
    // Where the face is in the frame (0..1), so the crop to the thumbnail's shape keeps it. null = the middle.
    focal: t.focal && Number.isFinite(t.focal.x) && Number.isFinite(t.focal.y) ? { x: Math.max(0, Math.min(1, t.focal.x)), y: Math.max(0, Math.min(1, t.focal.y)) } : null,
    // What is behind the camera bubble: 'auto' (as in the video: their website when it uses one), 'video'
    // (just your recording, full frame) or 'image' (your own picture, `image`, behind the bubble).
    background: ['auto', 'video', 'image'].includes(t.background) ? (t.background === 'image' && !/^https:\/\/\S+$/i.test(t.image || '') ? 'auto' : t.background) : 'auto',
    image: /^https:\/\/\S+$/i.test(t.image || '') ? t.image : '',
    // Logo overlay (like Sendspark): each prospect's logo from their website, one logo for everyone, or none.
    ...(() => {
      const url = /^https:\/\/\S+$/i.test(t.logoUrl || '') ? t.logoUrl : '';
      let mode = ['prospect', 'one', 'none'].includes(t.logoMode) ? t.logoMode : t.logo === false ? 'none' : 'prospect';
      if (mode === 'one' && !url) mode = 'prospect';
      return { logoMode: mode, logoUrl: url, logo: mode !== 'none' };
    })(),
    // Edit Styles: the words' colour, the banner behind them, and the duration badge (bottom-right).
    textColor: hex(t.textColor, '#ffffff'),
    bannerColor: hex(t.bannerColor, '#000000'),
    // One of the 30 layouts ('' = the classic design) and the words you typed for it (an offer, a quote you may use, an event, a call to action, a city, a rating, up to 4 services).
    layout: LAYOUT_IDS.includes(t.layout) ? t.layout : '',
    // The text, shapes and pictures you placed on top (thumbnailOverlay.js), drawn after the layout or the classic design.
    overlay: normalizeOverlay(t.overlay),
    layoutText: layoutText(t.layoutText),
    duration: {
      show: t.duration?.show !== false,
      color: hex(t.duration?.color, '#000000'),
      opacity: Math.max(0.2, Math.min(1, Number(t.duration?.opacity ?? 0.75) || 0.75)),
    },
    play: {
      show: play.show !== false,
      style: PLAY_STYLES.includes(play.style) ? play.style : 'solid',
      color: /^#[0-9a-f]{6}$/i.test(play.color || '') ? play.color : '#4f46e5',
      opacity: Math.max(0.2, Math.min(1, Number(play.opacity ?? 1) || 1)),
    },
  };
}

/** The picture behind the bubble for a contact: their website (auto), none (your video full frame) or your image. */
export function thumbBackground(settings, websiteShot = '') {
  if (settings.background === 'video') return '';
  if (settings.background === 'image') return settings.image;
  return websiteShot || '';
}

/** The times (seconds) of the frames a thumbnail uses. */
export function frameTimes({ type, start }, duration = Infinity) {
  const last = Number.isFinite(duration) ? Math.max(0, duration - 0.05) : Infinity;
  if (type === 'static') return [Math.min(start, last)];
  const count = GIF_SECONDS * GIF_FPS;
  const s = Number.isFinite(duration) ? Math.max(0, Math.min(start, duration - GIF_SECONDS)) : start;
  return Array.from({ length: count }, (_, i) => Math.min(s + i / GIF_FPS, last));
}

/** The line written on a contact's thumbnail. */
export function thumbnailText(template, contact, fallbacks = {}) {
  return fillTemplate(template || '', contactValues(contact), fallbacks).slice(0, 80);
}

/** Contacts who would get the same picture share one image (same text and background). */
export function thumbnailKey(text, siteUrl, logoUrl = '') {
  return `${siteUrl || ''}\u0001${logoUrl || ''}\u0001${text}`;
}

/** Break text into at most `maxLines` lines that fit `maxWidth`. */
const cover = (ctx, img, x, y, w, h, alignTop = false, focal = null) => {
  const iw = img.videoWidth || img.naturalWidth || img.width;
  const ih = img.videoHeight || img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const p = coverPlacement(iw, ih, x, y, w, h, alignTop, focal);
  ctx.drawImage(img, p.x, p.y, p.w, p.h);
};

/**
 * Draw a thumbnail. `frame` is a video frame (video element, image or canvas) of the presenter;
 * `site` an optional website screenshot (the presenter goes in a round bubble); `logo` an
 * optional company logo for the top-right corner. Pure canvas drawing, so it can be tested with
 * a fake context. `progress` (0..1) scrolls the website a little in animated thumbnails.
 */
/** Fonts every computer already has. A prospect's own font is used only when it is one of these; any other would need a font file we do not have the right to load. */
export const SAFE_FONTS = Object.freeze(['Arial', 'Helvetica', 'Georgia', 'Times New Roman', 'Verdana', 'Trebuchet MS', 'Tahoma', 'Courier New', 'Palatino', 'Impact']);
export const safeFontFamily = (name) => { const n = String(name || '').trim().toLowerCase(); return SAFE_FONTS.find((f) => f.toLowerCase() === n) || ''; };
/** A font the thumbnail may use: one every computer has, or a listed Google Font (loaded by `renderThumbnailSet`). */
export const thumbFontFamily = (name) => safeFontFamily(name) || googleFontName(name);

/**
 * Draw one thumbnail: the chosen layout (or the classic design), then the layer you edited on top. `overlay` is the normalised layer,
 * `overlayImages` ({logo, picture, site}) what its picture items can show, `resolveText(text)` fills {{firstname}} etc. for the prospect.
 */
export function drawThumbnail(ctx, opts) {
  const r = drawBase(ctx, opts);
  const { overlay, overlayImages = null, resolveText, width = THUMB_W, height = THUMB_H, frame = null, logo = null, site = null, fontFamily = '' } = opts;
  if (overlay?.length) drawOverlay(ctx, overlay, { width, height, resolveText, fontFamily, images: { logo, site, presenter: frame, ...(overlayImages || {}) } });
  return r;
}

function drawBase(ctx, { frame, site = null, logo = null, text = '', width = THUMB_W, height = THUMB_H, play = thumbSettings().play, progress = 0, textColor = '#ffffff', bannerColor = '#000000', duration = null, seconds = 0, fontFamily = '', focal = null, layout = '', layoutData = null }) {
  // One of the 30 layouts, when chosen and the prospect has what it needs; otherwise the classic design below.
  if (layout && layoutData) {
    const r = drawLayout(ctx, layout, { ...layoutData, w: width, h: height, frame, focal, site: layoutData.site || site, logo, text, fontFamily, progress, textColor: textColor && textColor.toLowerCase() !== '#ffffff' ? textColor : '' });
    if (r.ok) return r;
  }
  ctx.fillStyle = '#0b0b0f';
  ctx.fillRect(0, 0, width, height);
  if (site) {
    const iw = site.naturalWidth || site.width; const ih = site.naturalHeight || site.height;
    const s = iw && ih ? Math.max(width / iw, height / ih) : 1;
    const overflow = Math.max(0, ih * s - height);
    ctx.drawImage(site, (width - iw * s) / 2, -Math.min(overflow, height * 0.4) * progress, iw * s, ih * s);
    // Camera bubble bottom-left, like the video.
    const d = Math.round(height * 0.46);
    const cx = Math.round(width * 0.03) + d / 2;
    const cy = height - Math.round(height * 0.05) - d / 2;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, d / 2, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
    if (frame) cover(ctx, frame, cx - d / 2, cy - d / 2, d, d, false, focal);
    ctx.restore();
    ctx.lineWidth = Math.max(2, height / 90); ctx.strokeStyle = '#fff';
    ctx.beginPath(); ctx.arc(cx, cy, d / 2, 0, Math.PI * 2); ctx.stroke();
  } else if (frame) {
    cover(ctx, frame, 0, 0, width, height, false, focal);
  }
  // Darken the top for the text.
  const g = ctx.createLinearGradient(0, 0, 0, height * 0.55);
  g.addColorStop(0, 'rgba(0,0,0,0.82)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height * 0.55);
  const logoBox = logo ? drawLogo(ctx, logo, width, height) : 0;
  if (text) {
    const size = Math.round(height * 0.085);
    ctx.font = `800 ${size}px ${thumbFontFamily(fontFamily) ? `"${thumbFontFamily(fontFamily)}", ` : ''}Inter, system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = textColor;
    ctx.textBaseline = 'top';
    const lines = wrapLines((t) => ctx.measureText(t).width, text, width * 0.84 - logoBox, 2);
    // A dark plate under the words, so they stay readable over a busy website or recording.
    const x = width * 0.06; const y = height * 0.07; const lh = size * 1.2;
    const padX = size * 0.55; const padY = size * 0.4;
    const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const plateW = textW + padX * 2; const plateH = lines.length * lh - (lh - size) + padY * 2;
    ctx.save(); ctx.globalAlpha = 0.86; ctx.fillStyle = bannerColor;
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x - padX, y - padY, plateW, plateH, size * 0.35); ctx.fill(); } else ctx.fillRect(x - padX, y - padY, plateW, plateH);
    ctx.restore();
    ctx.fillStyle = textColor;
    lines.forEach((l, i) => ctx.fillText(l, x, y + i * lh));
  }
  if (play?.show !== false) drawPlay(ctx, width / 2, height / 2, Math.round(height * 0.11), play || {});
  if (duration?.show && seconds > 0) drawDuration(ctx, durationLabel(seconds), width, height, duration);
}

/** The duration badge, bottom-right (Sendspark's "0:27"). */
function drawDuration(ctx, label, width, height, { color = '#000000', opacity = 0.75 }) {
  const size = Math.round(height * 0.055);
  ctx.save();
  ctx.font = `700 ${size}px Inter, system-ui, -apple-system, sans-serif`;
  const w = ctx.measureText(label).width + size * 0.9; const h = size * 1.6;
  const x = width - w - width * 0.03; const y = height - h - height * 0.04;
  ctx.globalAlpha = opacity; ctx.fillStyle = color;
  if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, y, w, h, h * 0.3); ctx.fill(); } else ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1; ctx.fillStyle = '#ffffff'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x + size * 0.45, y + h / 2 + 1);
  ctx.restore();
}

/** The prospect's logo on a white plate, top-right. Returns the width it takes. */
function drawLogo(ctx, logo, width, height) {
  const iw = logo.naturalWidth || logo.width; const ih = logo.naturalHeight || logo.height;
  if (!iw || !ih) return 0;
  const boxH = Math.round(height * 0.16);
  const pad = Math.round(boxH * 0.14);
  const s = Math.min((boxH - pad * 2) / ih, (width * 0.24 - pad * 2) / iw);
  const w = iw * s; const h = ih * s;
  const boxW = w + pad * 2;
  const x = width - boxW - width * 0.04; const y = height * 0.06;
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, y, boxW, boxH, boxH * 0.18); ctx.fill(); } else ctx.fillRect(x, y, boxW, boxH);
  ctx.drawImage(logo, x + pad, y + (boxH - h) / 2, w, h);
  return boxW + width * 0.03;
}

/** Play button: solid disc, outlined ring, or frosted glass, in the chosen colour and opacity. */
function drawPlay(ctx, px, py, r, { style = 'solid', color = '#4f46e5', opacity = 1 }) {
  ctx.save();
  ctx.globalAlpha = opacity;
  if (style === 'outline') {
    ctx.lineWidth = Math.max(2, r * 0.12); ctx.strokeStyle = color;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = color;
  } else if (style === 'glass') {
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.05); ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke();
    ctx.fillStyle = '#fff';
  } else {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
  }
  ctx.beginPath();
  ctx.moveTo(px - r * 0.32, py - r * 0.48);
  ctx.lineTo(px + r * 0.52, py);
  ctx.lineTo(px - r * 0.32, py + r * 0.48);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

export const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('Could not load a picture for the thumbnail.'));
  img.src = src;
});

/** A video element ready for seeking (CORS-enabled source required to export the canvas). */
export function openVideo(src) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous';
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.onloadedmetadata = () => resolve(v);
    v.onerror = () => reject(new Error('Could not read the video for the thumbnail.'));
    v.src = src;
  });
}

const seek = (v, t) => new Promise((resolve) => {
  const done = () => { v.removeEventListener('seeked', done); resolve(); };
  v.addEventListener('seeked', done);
  v.currentTime = t;
});

/** Video frames at `times`, each copied to a canvas of `width`×`height` (cover). */
export async function grabFrames(src, times, { width = GIF_W, height = GIF_H, signal } = {}) {
  const v = await openVideo(src);
  const frames = [];
  for (const t of times) {
    if (signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
    await seek(v, t);
    const c = document.createElement('canvas');
    c.width = width; c.height = height;
    cover(c.getContext('2d'), v, 0, 0, width, height);
    frames.push(c);
  }
  return frames;
}

/** A still of the video at `at` seconds (kept for callers that want the element). */
export async function videoFrame(src, at = 1) {
  const v = await openVideo(src);
  await seek(v, Math.min(at, Math.max(0, (v.duration || at) - 0.1)));
  return v;
}

// GIFs are encoded in a Web Worker (gif.worker.js) so generating a campaign doesn't freeze the page.
let gifWorker = null;
async function gifClient() {
  if (gifWorker !== null) return gifWorker;
  try {
    if (typeof Worker !== 'function') throw new Error('no workers');
    const { createWorkerClient } = await import('../editor/ml/mlClient.js');
    gifWorker = createWorkerClient(() => new Worker(new URL('./gif.worker.js', import.meta.url), { type: 'module' }));
  } catch { gifWorker = false; }
  return gifWorker;
}
/** Test hook: use (or stop using) a worker client. */
export function _setGifWorker(client) { gifWorker = client; }

/**
 * Encode RGBA frames as an animated GIF that loops forever (gifenc, a palette per frame). If it is bigger than
 * `maxBytes` it is made again at 8 frames a second, then with 128 colours, so email apps can show it.
 * Runs in a worker where possible, else here; `signal` stops it.
 */
export async function encodeGif(frames, width, height, fps = GIF_FPS, { maxBytes = GIF_MAX_BYTES, signal, colors = 256 } = {}) {
  const client = await gifClient();
  if (client) {
    try {
      // Frames are copied (not transferred) so the inline fallback below still has them.
      const bytes = await client.run('gif', { frames, width, height, fps, maxBytes, colors }, { signal });
      return new Blob([bytes], { type: 'image/gif' });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      gifWorker = false; // the worker failed (e.g. a strict content policy): encode here from now on
    }
  }
  const { encodeGifBytes } = await import('./gifEncode.js');
  const bytes = await encodeGifBytes(frames, width, height, fps, { maxBytes, colors });
  return new Blob([bytes], { type: 'image/gif' });
}

/**
 * One contact's thumbnail. `frames` are canvases from grabFrames (one for a still, many for a
 * GIF). Returns a JPEG (still) or GIF Blob.
 */
/**
 * One contact's thumbnail(s). For a GIF also the first frame as a JPEG (`still`), for Outlook on Windows, which
 * shows only a GIF's first frame. Returns { main, still } (still is null for a still thumbnail).
 */
export async function renderThumbnailSet({ frames, siteUrl, logoUrl, text, settings = thumbSettings(), seconds = 0, signal, contact = null, pictureUrl = '', shotUrl = '', qrLink = '', fallbacks = {} }) {
  const main = await renderThumbnail({ frames, siteUrl, logoUrl, text, settings, seconds, signal, contact, pictureUrl, shotUrl, qrLink, fallbacks });
  if (settings.type === 'static') return { main, still: null };
  const still = await renderThumbnail({ frames: frames.slice(0, 1), siteUrl, logoUrl, text, settings: { ...settings, type: 'static' }, seconds, contact, pictureUrl, shotUrl, qrLink, fallbacks });
  return { main, still };
}

/** Runs `load` once and keeps the result, but never keeps a failure: the next call tries again. */
export const loadOnce = (load) => {
  let p = null;
  return () => { p = p || Promise.resolve().then(load).catch((err) => { p = null; throw err; }); return p; };
};

/** The template engine, loaded only when a template look is chosen. A failed load is retried on the next call, so one network blip does not break template looks until a reload. */
export const templateBridge = loadOnce(() => import('../../features/personalization/components/social-publishing/thumbnail/designer/personalized/index.ts'));

export async function renderThumbnail({ frames, siteUrl, logoUrl, text, settings = thumbSettings(), seconds = 0, signal, contact = null, pictureUrl = '', shotUrl = '', qrLink = '', fallbacks = {} }) {
  if (settings.template && contact) return renderTemplateThumbnail({ frames, siteUrl, logoUrl, text, settings, seconds, signal, contact, qrLink });
  if (googleFontName(settings.fontFamily)) await loadWebFont(settings.fontFamily); // a failed load keeps the normal font
  const [site, logo, picture, shot] = await Promise.all([
    siteUrl ? loadImage(siteUrl).catch(() => null) : null,
    settings.logo && logoUrl ? loadImage(logoUrl).catch(() => null) : null,
    (settings.layout || settings.overlay?.length) && pictureUrl ? loadImage(pictureUrl).catch(() => null) : null,
    (settings.layout || settings.overlay?.length) && shotUrl ? loadImage(shotUrl).catch(() => null) : null,
  ]);
  const layoutData = settings.layout ? layoutInputs({ contact: contact || {}, settings, picture, site: shot, qr: qrLink ? qrCanvasFor(qrLink) : null }) : null;
  const still = settings.type === 'static';
  const width = still ? THUMB_W : GIF_W;
  const height = still ? THUMB_H : GIF_H;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: !still });
  const draw = (frame, progress) => drawThumbnail(ctx, { frame, site, logo, text, width, height, play: settings.play, progress, textColor: settings.textColor, bannerColor: settings.bannerColor, duration: settings.duration, seconds, fontFamily: settings.fontFamily, focal: settings.focal , layout: settings.layout, layoutData, overlay: settings.overlay, overlayImages: { logo, picture, site: shot || site }, resolveText: (t) => thumbnailText(t, contact || {}, fallbacks) });
  if (still) {
    draw(frames[0], 0);
    return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the thumbnail.'))), 'image/jpeg', 0.86));
  }
  const rgba = frames.map((f, i) => {
    draw(f, frames.length > 1 ? i / (frames.length - 1) : 0);
    return ctx.getImageData(0, 0, width, height).data;
  });
  return encodeGif(rgba, width, height, GIF_FPS, { signal });
}

/** The same output as renderThumbnail (a JPEG still or a GIF) drawn with one of the 30 templates. */
async function renderTemplateThumbnail({ frames, siteUrl, logoUrl, text, settings, seconds, signal, contact, qrLink = '' }) {
  const B = await templateBridge();
  await B.ensureTemplateFonts?.(); // stills and GIFs use the same display fonts as the preview
  // A QR style is drawn with a QR of this prospect's own link. With no link it is NOT drawn with a hole where the code goes: say so.
  let qr = null;
  if (B.templateNeedsQr(settings.template)) {
    const dataUrl = qrLink ? await B.makeQrDataUrl(qrLink) : null;
    if (!dataUrl) throw new Error('The QR code style needs this prospect’s personal link. Generate the links first, or choose another look.');
    qr = await loadImage(dataUrl);
  }
  const [site, logo] = await Promise.all([
    siteUrl ? loadImage(siteUrl).catch(() => null) : null,
    settings.logo && logoUrl ? loadImage(logoUrl).catch(() => null) : null,
  ]);
  const still = settings.type === 'static';
  const width = still ? THUMB_W : GIF_W;
  const height = still ? THUMB_H : GIF_H;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: !still });
  const input = { templateId: settings.template, contact, headline: text || '', site, logo, qr, width, height, durationSeconds: settings.duration?.show ? seconds : 0, showPlay: settings.play?.show !== false };
  if (still) {
    B.drawOutreachTemplate(ctx, { ...input, frame: frames[0] }, 0);
    return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the thumbnail.'))), 'image/jpeg', 0.86));
  }
  const rgba = B.outreachGifFrames(input, frames, (w, h) => ({ ctx, read: () => ctx.getImageData(0, 0, w, h).data }));
  return encodeGif(rgba, width, height, GIF_FPS, { signal });
}
