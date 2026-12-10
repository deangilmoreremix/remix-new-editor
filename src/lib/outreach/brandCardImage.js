// src/lib/outreach/brandCardImage.js
//
// Draws the brand card (their logo and colours on a clean background, made in the browser, no AI) so it can be used as a prospect's video background.
// The scene itself (colours, readable text colour, safe logo address) comes from research/recommend.js brandCard(); this only paints it.
import { fitHeadline } from './research/recommend.js';

export const BRAND_CARD_W = 1280;
export const BRAND_CARD_H = 720;

/** Paint the scene on a 2D context. `logo` is an already-loaded image or null. Pure drawing: nothing is fetched or stored here. */
export function drawBrandCard(ctx, scene, { logo = null, width = BRAND_CARD_W, height = BRAND_CARD_H } = {}) {
  ctx.fillStyle = scene.background; ctx.fillRect(0, 0, width, height);
  let y = height * 0.2;
  if (logo && logo.width > 0 && logo.height > 0) {
    // The logo keeps its proportions and sits on a soft white plate, so a dark logo reads on a dark colour and the reverse.
    const maxW = width * 0.42; const maxH = height * 0.26; const k = Math.min(maxW / logo.width, maxH / logo.height, 1.5);
    const w = Math.round(logo.width * k); const h = Math.round(logo.height * k); const pad = 24; const x = Math.round((width - w) / 2);
    ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.beginPath();
    const rx = x - pad; const ry = y - pad; const rw = w + pad * 2; const rh = h + pad * 2; const r = 20;
    ctx.moveTo(rx + r, ry); ctx.arcTo(rx + rw, ry, rx + rw, ry + rh, r); ctx.arcTo(rx + rw, ry + rh, rx, ry + rh, r); ctx.arcTo(rx, ry + rh, rx, ry, r); ctx.arcTo(rx, ry, rx + rw, ry, r); ctx.closePath(); ctx.fill();
    ctx.drawImage(logo, x, y, w, h); y += h + pad * 2 + 40;
  } else y = height * 0.34;
  ctx.fillStyle = scene.text; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  const name = fitHeadline(scene.name || '', { maxChars: 40, sizes: [76, 64, 54, 44] });
  if (name.text) { ctx.font = `800 ${name.size}px Inter, system-ui, -apple-system, sans-serif`; ctx.fillText(name.text, width / 2, y, width * 0.86); y += name.size * 1.25; }
  const msg = fitHeadline(scene.message || '', { maxChars: 70, sizes: [38, 34, 30, 28] });
  if (msg.text) { ctx.globalAlpha = 0.85; ctx.font = `600 ${msg.size}px Inter, system-ui, -apple-system, sans-serif`; ctx.fillText(msg.text, width / 2, y + 8, width * 0.8); ctx.globalAlpha = 1; }
}

const loadImage = (src) => new Promise((resolve) => {
  if (!src) { resolve(null); return; }
  const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = src;
});

/** The card as a JPEG Blob (1280x720). A logo that will not load is left out; the card is still made. */
export async function renderBrandCard(scene) {
  const c = Object.assign(document.createElement('canvas'), { width: BRAND_CARD_W, height: BRAND_CARD_H });
  drawBrandCard(c.getContext('2d'), scene, { logo: await loadImage(scene.logo?.url || '') });
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw the brand card.'))), 'image/jpeg', 0.9));
}
