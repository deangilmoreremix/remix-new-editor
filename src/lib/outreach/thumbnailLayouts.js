// src/lib/outreach/thumbnailLayouts.js
//
// Thirty personalized thumbnail layouts for Video Outreach, drawn on a canvas in the browser (free, nothing uploaded). They are
// built from SMARTVIDEO's 30 reference designs, but with one deliberate difference: the references use stock photos and made-up
// pictures; these use only what the prospect really has: your recording (the presenter), their logo, a screenshot of their website,
// a picture from their own site that you approved, a QR code for their page, and words you or their site supplied. Nothing is invented:
// a layout that needs an offer, a quote, an event, a city, services or a picture the contact does not have is marked unavailable and
// the thumbnail falls back to the classic design, and the picker says what is missing.
//
// `d` (the data every layout receives):
//   w, h        canvas size
//   frame       the presenter (video frame, image or canvas) or null
//   focal       {x,y} 0..1 where the face is in `frame`, or null
//   site        website screenshot (image) or null
//   logo        their logo (image) or null
//   picture     a picture from their business (image) or null
//   text        the headline (already filled in with the contact's details)
//   firstName, company, domain, city
//   offer, quote, rating (1..5 or 0), event, cta   words that were supplied; '' when none
//   services    up to 4 short service / benefit names
//   qr          a canvas with a QR code of the page link, or null
//   brand       { primary, accent, dark } hex colours
//   fontFamily  a font name or ''
//   progress    0..1, how far through an animated thumbnail this frame is

import { coverPlacement, wrapLines } from './thumbnailGeometry.js';

// ---------------------------------------------------------------- colour

const hex6 = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : d);
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** WCAG contrast ratio between two #rrggbb colours (1 to 21). */
export const contrastRatio = (a, b) => { const x = lum(hex6(a, '#000000')); const y = lum(hex6(b, '#ffffff')); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** Black or white text, whichever reads better on this colour. */
export const readableOn = (bg) => (contrastRatio('#ffffff', bg) >= contrastRatio('#0b1220', bg) ? '#ffffff' : '#0b1220');
const mix = (a, b, t) => { const x = rgb(hex6(a, '#000000')); const y = rgb(hex6(b, '#000000')); return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };

export const DEFAULT_BRAND = Object.freeze({ primary: '#2563eb', accent: '#c6ff1a', dark: '#0b1f4d' });
/** Brand colours with safe defaults; the accent is nudged so it can be read against the dark colour. */
export function brandPalette(b = {}) {
  const dark = hex6(b.dark, DEFAULT_BRAND.dark);
  const primary = hex6(b.primary, DEFAULT_BRAND.primary);
  let accent = hex6(b.accent, DEFAULT_BRAND.accent);
  if (contrastRatio(accent, dark) < 3) accent = lum(dark) < 0.4 ? mix(accent, '#ffffff', 0.55) : mix(accent, '#000000', 0.55);
  return { dark, primary, accent };
}

// ---------------------------------------------------------------- drawing helpers

const FONT_TAIL = 'Inter, system-ui, -apple-system, sans-serif';
const fnt = (d, weight, size, italic = false) => `${italic ? 'italic ' : ''}${weight} ${Math.round(size)}px ${d.fontFamily ? `"${d.fontFamily}", ` : ''}${FONT_TAIL}`;

function rr(ctx, x, y, w, h, r) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, k);
  else { ctx.moveTo(x + k, y); ctx.arcTo(x + w, y, x + w, y + h, k); ctx.arcTo(x + w, y + h, x, y + h, k); ctx.arcTo(x, y + h, x, y, k); ctx.arcTo(x, y, x + w, y, k); ctx.closePath(); }
}

const dims = (img) => [img?.videoWidth || img?.naturalWidth || img?.width || 0, img?.videoHeight || img?.naturalHeight || img?.height || 0];

/** Fill the box with the picture, cropped, keeping `focal` in view. */
function cover(ctx, img, x, y, w, h, { focal = null, top = false } = {}) {
  const [iw, ih] = dims(img);
  if (!iw || !ih) return false;
  const p = coverPlacement(iw, ih, x, y, w, h, top, focal);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.drawImage(img, p.x, p.y, p.w, p.h); ctx.restore();
  return true;
}
function photo(ctx, img, x, y, w, h, r, opts) {
  ctx.save(); rr(ctx, x, y, w, h, r); ctx.clip();
  const ok = cover(ctx, img, x, y, w, h, opts);
  ctx.restore();
  return ok;
}
function circlePhoto(ctx, img, cx, cy, rad, opts, ring = '#ffffff') {
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.clip();
  cover(ctx, img, cx - rad, cy - rad, rad * 2, rad * 2, opts);
  ctx.restore();
  ctx.lineWidth = Math.max(3, rad / 18); ctx.strokeStyle = ring; ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
}

/** Largest size (down to `min`) at which `text` fits the box in at most `maxLines` lines; the last resort ends the text with "…". */
export function fitText(ctx, text, { w, h, weight = 800, maxLines = 3, max = 80, min = 16, d = {}, italic = false, lineHeight = 1.14 }) {
  const t = String(text || '').trim();
  for (let size = max; size >= min; size -= 2) {
    ctx.font = fnt(d, weight, size, italic);
    const lines = wrapLines((s) => ctx.measureText(s).width, t, w, maxLines + 1);
    const joined = lines.join(' ');
    const complete = !/…$/.test(joined) && joined.replace(/\s+/g, ' ') === t.replace(/\s+/g, ' ');
    if (complete && lines.length <= maxLines && lines.length * size * lineHeight <= h) return { size, lines, lh: size * lineHeight, truncated: false };
  }
  ctx.font = fnt(d, weight, min, italic);
  const lines = wrapLines((s) => ctx.measureText(s).width, t, w, maxLines);
  return { size: min, lines, lh: min * lineHeight, truncated: true };
}

/** Write text into a box, fitted so it can never overflow. `accent` colours the last line. Returns the box it used. */
// The text colour you chose replaces a layout's plain white or dark text, but only when it stays readable on that layout's background (contrast 4.5:1); accent colours stay as designed.
const BASE_TEXT = new Set(['#fff', '#ffffff', '#0f172a', '#111827']);
function baseText(d, color) {
  const c = String(color || '').toLowerCase();
  if (!d.textColor || !(BASE_TEXT.has(c) || c === String(d.brand?.dark || '').toLowerCase())) return color;
  const backdrop = d.tone === 'light' ? '#ffffff' : d.brand?.dark || '#0b1f4d';
  return contrastRatio(d.textColor, backdrop) >= 4.5 ? d.textColor : color;
}

function say(ctx, d, text, x, y, w, h, { color = '#fff', accent = null, weight = 800, maxLines = 3, max = 80, min = 16, align = 'left', italic = false, shadow = false, valign = 'top' } = {}) {
  if (!text) return { x, y, w: 0, h: 0 };
  const f = fitText(ctx, text, { w, h, weight, maxLines, max, min, d, italic });
  color = baseText(d, color);
  ctx.save();
  ctx.font = fnt(d, weight, f.size, italic); ctx.textBaseline = 'top'; ctx.textAlign = align;
  if (shadow) { ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = f.size * 0.25; ctx.shadowOffsetY = f.size * 0.06; }
  const total = f.lines.length * f.lh;
  const y0 = valign === 'middle' ? y + (h - total) / 2 : valign === 'bottom' ? y + h - total : y;
  const ax = align === 'center' ? x + w / 2 : align === 'right' ? x + w : x;
  f.lines.forEach((l, i) => { ctx.fillStyle = accent && i === f.lines.length - 1 && f.lines.length > 1 ? accent : color; ctx.fillText(l, ax, y0 + i * f.lh); });
  ctx.restore();
  return { x, y: y0, w, h: total, size: f.size, lines: f.lines.length };
}

const pill = (ctx, d, label, x, y, h, fill, color, { weight = 800, padX = 0.7 } = {}) => {
  ctx.save(); ctx.font = fnt(d, weight, h * 0.5);
  const tw = ctx.measureText(label).width; const w = tw + h * padX * 2;
  ctx.fillStyle = fill; rr(ctx, x, y, w, h, h / 2); ctx.fill();
  ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.fillText(label, x + h * padX, y + h / 2 + h * 0.02);
  ctx.restore();
  return w;
};

function background(ctx, d, kind = 'navy') {
  const { w, h } = d; const b = d.brand;
  d.tone = kind === 'light' ? 'light' : 'dark';
  const g = ctx.createLinearGradient(0, 0, w, h);
  if (kind === 'light') { g.addColorStop(0, '#ffffff'); g.addColorStop(1, mix('#ffffff', b.primary, 0.14)); }
  else if (kind === 'warm') { g.addColorStop(0, '#7f1d1d'); g.addColorStop(1, '#991b1b'); }
  else if (kind === 'violet') { g.addColorStop(0, mix(b.dark, '#6d28d9', 0.55)); g.addColorStop(1, mix(b.dark, '#4c1d95', 0.7)); }
  else { g.addColorStop(0, mix(b.dark, '#000000', 0.15)); g.addColorStop(1, mix(b.dark, b.primary, 0.45)); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  if (kind !== 'light') { // a soft glow, so the plain colour does not look flat
    const r = ctx.createRadialGradient(w * 0.8, h * 0.2, 0, w * 0.8, h * 0.2, w * 0.6);
    r.addColorStop(0, 'rgba(255,255,255,0.12)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = r; ctx.fillRect(0, 0, w, h);
  }
}

/** The company's logo on a white chip, or, when there is no logo, the company's name as text (never a made-up logo). */
function logoChip(ctx, d, x, y, maxW, maxH, { dark = false } = {}) {
  const [iw, ih] = dims(d.logo);
  if (iw && ih) {
    const pad = maxH * 0.14; const s = Math.min((maxH - pad * 2) / ih, (maxW - pad * 2) / iw);
    const w = iw * s + pad * 2;
    ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.96)'; rr(ctx, x, y, w, maxH, maxH * 0.2); ctx.fill(); ctx.restore();
    ctx.drawImage(d.logo, x + pad, y + (maxH - ih * s) / 2, iw * s, ih * s);
    return w;
  }
  if (!d.company) return 0;
  const color = dark ? '#0b1220' : '#ffffff';
  const r = say(ctx, d, d.company, x, y, maxW, maxH, { color, weight: 800, maxLines: 1, max: maxH * 0.7, min: 14, valign: 'middle' });
  ctx.save(); ctx.font = fnt(d, 800, r.size); const tw = ctx.measureText(d.company).width; ctx.restore();
  return Math.min(maxW, tw);
}

function playRing(ctx, d, cx, cy, r, { fill = 'rgba(0,0,0,0.55)', ring = '#fff' } = {}) {
  const pulse = 1 + 0.06 * Math.sin((d.progress || 0) * Math.PI * 2);
  ctx.save();
  ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(cx, cy, r * pulse, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = Math.max(3, r / 10); ctx.strokeStyle = ring; ctx.stroke();
  ctx.fillStyle = ring; ctx.beginPath(); ctx.moveTo(cx - r * 0.28, cy - r * 0.4); ctx.lineTo(cx - r * 0.28, cy + r * 0.4); ctx.lineTo(cx + r * 0.45, cy); ctx.closePath(); ctx.fill();
  ctx.restore();
}

/** A website screenshot in a screen; with no screenshot, the domain on a plain panel (said honestly, not a fake page). */
function screen(ctx, d, x, y, w, h, r = 6) {
  ctx.save(); rr(ctx, x, y, w, h, r); ctx.clip();
  if (d.site) {
    const [iw, ih] = dims(d.site);
    const s = w / iw; const overflow = Math.max(0, ih * s - h);
    ctx.drawImage(d.site, x, y - overflow * 0.4 * (d.progress || 0), w, ih * s);
  } else {
    ctx.fillStyle = '#e8edf6'; ctx.fillRect(x, y, w, h);
    say(ctx, d, d.domain || d.company || '', x + w * 0.08, y, w * 0.84, h, { color: '#334155', weight: 700, maxLines: 2, max: h * 0.2, min: 12, align: 'center', valign: 'middle' });
  }
  ctx.restore();
}

function laptop(ctx, d, x, y, w, content = 'site') {
  const sh = w * 0.62; const bez = w * 0.03;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = w * 0.05; ctx.shadowOffsetY = w * 0.02;
  ctx.fillStyle = '#1f2937'; rr(ctx, x, y, w, sh, w * 0.025); ctx.fill();
  ctx.restore();
  if (content === 'video') {
    ctx.save(); rr(ctx, x + bez, y + bez, w - bez * 2, sh - bez * 2, 4); ctx.clip();
    ctx.fillStyle = '#0b1220'; ctx.fillRect(x, y, w, sh);
    if (d.frame) cover(ctx, d.frame, x + bez, y + bez, w - bez * 2, sh - bez * 2, { focal: d.focal });
    ctx.restore();
  } else screen(ctx, d, x + bez, y + bez, w - bez * 2, sh - bez * 2, 4);
  const by = y + sh;
  ctx.fillStyle = '#cbd5e1'; ctx.beginPath(); ctx.moveTo(x - w * 0.06, by); ctx.lineTo(x + w * 1.06, by); ctx.lineTo(x + w * 1.0, by + w * 0.045); ctx.lineTo(x, by + w * 0.045); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#94a3b8'; rr(ctx, x + w * 0.42, by, w * 0.16, w * 0.012, 3); ctx.fill();
  return { x, y, w, h: sh + w * 0.045, sx: x + bez, sy: y + bez, sw: w - bez * 2, sh: sh - bez * 2 };
}

function phone(ctx, d, x, y, w) {
  const h = w * 2.0;
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = w * 0.12; ctx.shadowOffsetY = w * 0.04;
  ctx.fillStyle = '#0f172a'; rr(ctx, x, y, w, h, w * 0.16); ctx.fill(); ctx.restore();
  const m = w * 0.06;
  screen(ctx, d, x + m, y + m, w - m * 2, h - m * 2, w * 0.12);
  ctx.fillStyle = '#0f172a'; rr(ctx, x + w * 0.36, y + m * 0.9, w * 0.28, m * 0.7, m * 0.4); ctx.fill();
  return { x, y, w, h };
}

function paper(ctx, x, y, w, h, angle = 0, fill = '#ffffff') {
  ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(angle);
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = h * 0.12; ctx.shadowOffsetY = h * 0.04;
  ctx.fillStyle = fill; rr(ctx, -w / 2, -h / 2, w, h, h * 0.06); ctx.fill(); ctx.restore();
}

function star(ctx, cx, cy, r, color) {
  ctx.save(); ctx.fillStyle = color; ctx.beginPath();
  for (let i = 0; i < 10; i += 1) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rad = i % 2 ? r * 0.45 : r; ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); }
  ctx.closePath(); ctx.fill(); ctx.restore();
}
function check(ctx, x, y, s, color) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = s * 0.16; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(x + s * 0.12, y + s * 0.52); ctx.lineTo(x + s * 0.4, y + s * 0.8); ctx.lineTo(x + s * 0.9, y + s * 0.2); ctx.stroke(); ctx.restore();
}
function pinIcon(ctx, cx, cy, s, color) {
  ctx.save(); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(cx, cy - s * 0.2, s * 0.42, Math.PI, 0); ctx.lineTo(cx, cy + s * 0.6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(cx, cy - s * 0.2, s * 0.16, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}
function calendarIcon(ctx, x, y, s, color) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = s * 0.07; rr(ctx, x, y + s * 0.1, s, s * 0.88, s * 0.1); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y + s * 0.34); ctx.lineTo(x + s, y + s * 0.34); ctx.moveTo(x + s * 0.27, y); ctx.lineTo(x + s * 0.27, y + s * 0.2); ctx.moveTo(x + s * 0.73, y); ctx.lineTo(x + s * 0.73, y + s * 0.2); ctx.stroke();
  ctx.fillStyle = color; for (let r = 0; r < 2; r += 1) for (let c = 0; c < 4; c += 1) ctx.fillRect(x + s * (0.12 + c * 0.2), y + s * (0.47 + r * 0.22), s * 0.11, s * 0.11);
  ctx.restore();
}
function chartIcon(ctx, x, y, s, color) {
  ctx.save(); ctx.fillStyle = color;
  [0.3, 0.5, 0.7].forEach((v, i) => ctx.fillRect(x + s * (0.05 + i * 0.3), y + s * (1 - v), s * 0.22, s * v));
  ctx.strokeStyle = color; ctx.lineWidth = s * 0.07; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y + s * 0.5); ctx.lineTo(x + s * 0.4, y + s * 0.3); ctx.lineTo(x + s * 0.6, y + s * 0.4); ctx.lineTo(x + s, y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + s * 0.8, y); ctx.lineTo(x + s, y); ctx.lineTo(x + s, y + s * 0.2); ctx.stroke(); ctx.restore();
}
function arrow(ctx, x1, y1, x2, y2, color, wd) {
  const a = Math.atan2(y2 - y1, x2 - x1); const hd = wd * 2.4;
  ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = wd; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2 - Math.cos(a) * hd * 0.6, y2 - Math.sin(a) * hd * 0.6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x2 - Math.cos(a - 0.45) * hd, y2 - Math.sin(a - 0.45) * hd); ctx.lineTo(x2 - Math.cos(a + 0.45) * hd, y2 - Math.sin(a + 0.45) * hd); ctx.closePath(); ctx.fill(); ctx.restore();
}
const underline = (ctx, x, y, w, color, th) => { ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = th; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y + th); ctx.quadraticCurveTo(x + w / 2, y - th * 0.6, x + w, y + th * 0.4); ctx.stroke(); ctx.restore(); };
const scrim = (ctx, d, x0, x1, alpha = 0.78, color = '0,0,0') => { // darkens one side so words stay readable over a picture
  const g = ctx.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, `rgba(${color},${alpha})`); g.addColorStop(1, `rgba(${color},0)`); ctx.fillStyle = g; ctx.fillRect(0, 0, d.w, d.h);
};

/** The presenter as a big photo on one side, fading into the background colour. */
function presenterSide(ctx, d, side = 'right', share = 0.5) {
  const pw = d.w * share; const x = side === 'right' ? d.w - pw : 0;
  if (!d.frame) return { x, w: pw };
  ctx.save(); ctx.beginPath(); ctx.rect(x, 0, pw, d.h); ctx.clip();
  cover(ctx, d.frame, x, 0, pw, d.h, { focal: d.focal });
  ctx.restore();
  const g = ctx.createLinearGradient(side === 'right' ? x : x + pw, 0, side === 'right' ? x + pw * 0.45 : x + pw * 0.55, 0);
  g.addColorStop(0, hexA(d.brand.dark, 0.95)); g.addColorStop(1, hexA(d.brand.dark, 0));
  ctx.fillStyle = g; ctx.fillRect(x, 0, pw, d.h);
  return { x, w: pw };
}
function hexA(h, a) { const [r, g, b] = rgb(hex6(h, '#000000')); return `rgba(${r},${g},${b},${a})`; }
const firstName = (d) => d.firstName || '';

// ---------------------------------------------------------------- the 30 layouts

/** Each layout: id, name, group, needs (what the contact must have), and draw(ctx, d). */
export const LAYOUTS = [
  { id: 'greeting', name: 'Personalized greeting', group: 'Presenter', needs: [], draw(ctx, d) {
    background(ctx, d, 'navy'); const { w, h, brand: b } = d;
    if (d.frame) photo(ctx, d.frame, w * 0.46, 0, w * 0.54, h, 0, { focal: d.focal });
    const g = ctx.createLinearGradient(w * 0.46, 0, w * 0.66, 0); g.addColorStop(0, hexA(b.dark, 1)); g.addColorStop(1, hexA(b.dark, 0)); ctx.fillStyle = g; ctx.fillRect(w * 0.44, 0, w * 0.24, h);
    logoChip(ctx, d, w * 0.05, h * 0.07, w * 0.3, h * 0.14);
    paper(ctx, w * 0.05, h * 0.42, w * 0.5, h * 0.42, -0.03, '#ffffff');
    say(ctx, d, firstName(d) ? `Hi, ${firstName(d)}!` : d.text, w * 0.08, h * 0.46, w * 0.44, h * 0.34, { color: '#0b1f4d', weight: 800, italic: true, maxLines: 2, max: h * 0.2, valign: 'middle', align: 'center' });
    underline(ctx, w * 0.12, h * 0.76, w * 0.32, b.accent, h * 0.014);
  } },
  { id: 'website-audit', name: 'Website audit', group: 'Website', needs: ['site'], draw(ctx, d) {
    background(ctx, d, 'violet'); const { w, h, brand: b } = d;
    say(ctx, d, d.text, w * 0.06, h * 0.05, w * 0.88, h * 0.27, { color: '#ffffff', accent: b.accent, maxLines: 2, max: h * 0.15, align: 'center', shadow: true });
    laptop(ctx, d, w * 0.36, h * 0.38, w * 0.58);
    if (d.frame) circlePhoto(ctx, d.frame, w * 0.2, h * 0.7, h * 0.22, { focal: d.focal });
  } },
  { id: 'cinematic', name: 'Cinematic presenter', group: 'Presenter', needs: [], draw(ctx, d) {
    background(ctx, d, 'navy'); const { w, h, brand: b } = d;
    presenterSide(ctx, d, 'right', 0.55);
    const r = say(ctx, d, d.text, w * 0.06, h * 0.12, w * 0.5, h * 0.62, { color: '#ffffff', accent: b.accent, maxLines: 4, max: h * 0.17, valign: 'middle', shadow: true });
    underline(ctx, w * 0.06, r.y + r.h + h * 0.03, w * 0.3, b.accent, h * 0.012);
  } },
  { id: 'before-after', name: 'Today and with video', group: 'Website', needs: ['site'], draw(ctx, d) {
    background(ctx, d, 'navy'); const { w, h, brand: b } = d;
    say(ctx, d, d.text, w * 0.05, h * 0.04, w * 0.9, h * 0.2, { color: '#ffffff', accent: b.accent, maxLines: 2, max: h * 0.12, align: 'center' });
    const bw = w * 0.4; const by = h * 0.3; const bh = h * 0.46;
    ctx.save(); ctx.fillStyle = '#fff'; rr(ctx, w * 0.05, by, bw, bh, 8); ctx.fill(); ctx.restore();
    ctx.save(); ctx.filter = 'grayscale(0.7)'; screen(ctx, d, w * 0.05 + 6, by + 6, bw - 12, bh - 12, 5); ctx.restore();
    ctx.save(); ctx.fillStyle = '#fff'; rr(ctx, w * 0.55, by, bw, bh, 8); ctx.fill(); ctx.restore();
    screen(ctx, d, w * 0.55 + 6, by + 6, bw - 12, bh - 12, 5);
    if (d.frame) circlePhoto(ctx, d.frame, w * 0.55 + bw * 0.8, by + bh * 0.8, bh * 0.28, { focal: d.focal });
    arrow(ctx, w * 0.47, by + bh * 0.5, w * 0.54, by + bh * 0.5, b.accent, h * 0.03);
    pill(ctx, d, 'TODAY', w * 0.05 + bw * 0.28, by + bh + h * 0.03, h * 0.1, '#334155', '#fff');
    pill(ctx, d, 'WITH VIDEO', w * 0.55 + bw * 0.2, by + bh + h * 0.03, h * 0.1, b.accent, readableOn(b.accent));
  } },
  { id: 'picture-offer', name: 'Picture with an offer', group: 'Picture', needs: ['picture'], draw(ctx, d) {
    background(ctx, d, 'navy'); const { w, h, brand: b } = d;
    cover(ctx, d.picture, w * 0.38, 0, w * 0.62, h);
    const g = ctx.createLinearGradient(w * 0.38, 0, w * 0.6, 0); g.addColorStop(0, hexA(b.dark, 1)); g.addColorStop(1, hexA(b.dark, 0)); ctx.fillStyle = g; ctx.fillRect(w * 0.36, 0, w * 0.26, h);
    logoChip(ctx, d, w * 0.05, h * 0.06, w * 0.3, h * 0.13);
    const r = say(ctx, d, d.text, w * 0.05, h * 0.24, w * 0.46, h * 0.36, { color: '#ffffff', accent: b.accent, maxLines: 3, max: h * 0.12, shadow: true });
    if (d.offer) { const y = r.y + r.h + h * 0.04; ctx.fillStyle = b.accent; rr(ctx, w * 0.05, y, w * 0.42, h * 0.2, h * 0.04); ctx.fill(); say(ctx, d, d.offer, w * 0.07, y, w * 0.38, h * 0.2, { color: readableOn(b.accent), maxLines: 2, max: h * 0.1, valign: 'middle' }); }
  } },
  { id: 'listing', name: 'Listing hero', group: 'Picture', needs: ['picture'], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'navy'); cover(ctx, d.picture, 0, 0, w, h);
    const g = ctx.createLinearGradient(0, h * 0.35, 0, h); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.82)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    if (d.frame) circlePhoto(ctx, d.frame, w * 0.82, h * 0.62, h * 0.27, { focal: d.focal });
    say(ctx, d, d.text, w * 0.05, h * 0.62, w * 0.58, h * 0.32, { color: '#ffffff', accent: b.accent, maxLines: 2, max: h * 0.12, valign: 'bottom', shadow: true });
    logoChip(ctx, d, w * 0.05, h * 0.06, w * 0.28, h * 0.13);
  } },
  { id: 'picture-hero', name: 'Picture hero', group: 'Picture', needs: ['picture'], draw(ctx, d) {
    const { w, h, brand: b } = d; cover(ctx, d.picture, 0, 0, w, h); scrim(ctx, d, 0, w * 0.7, 0.8);
    const r = say(ctx, d, d.text, w * 0.06, h * 0.15, w * 0.55, h * 0.6, { color: '#ffffff', accent: b.accent, maxLines: 4, max: h * 0.16, valign: 'middle', shadow: true });
    underline(ctx, w * 0.06, r.y + r.h + h * 0.025, w * 0.26, b.accent, h * 0.012);
    logoChip(ctx, d, w * 0.06, h * 0.84, w * 0.28, h * 0.11);
  } },
  { id: 'feature-hero', name: 'Picture, text and logo', group: 'Picture', needs: ['picture'], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'navy');
    photo(ctx, d.picture, w * 0.46, h * 0.08, w * 0.5, h * 0.84, h * 0.05);
    say(ctx, d, d.text, w * 0.05, h * 0.1, w * 0.4, h * 0.56, { color: '#ffffff', accent: b.accent, maxLines: 4, max: h * 0.14, valign: 'middle' });
    underline(ctx, w * 0.05, h * 0.68, w * 0.22, b.accent, h * 0.012);
    logoChip(ctx, d, w * 0.05, h * 0.78, w * 0.32, h * 0.13);
  } },
  { id: 'whiteboard', name: 'Whiteboard checklist', group: 'Presenter', needs: ['services'], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'light');
    if (d.frame) photo(ctx, d.frame, 0, 0, w * 0.42, h, 0, { focal: d.focal });
    paper(ctx, w * 0.36, h * 0.1, w * 0.6, h * 0.8, 0.02, '#ffffff');
    say(ctx, d, d.company ? `For ${d.company}:` : d.text, w * 0.42, h * 0.15, w * 0.5, h * 0.14, { color: '#1e3a8a', weight: 800, italic: true, maxLines: 1, max: h * 0.09 });
    d.services.slice(0, 3).forEach((s, i) => { const y = h * 0.34 + i * h * 0.19; check(ctx, w * 0.42, y, h * 0.11, '#16a34a'); say(ctx, d, s, w * 0.54, y, w * 0.38, h * 0.12, { color: '#1e3a8a', weight: 800, italic: true, maxLines: 1, max: h * 0.085, valign: 'middle' }); });
  } },
  { id: 'presenter-logo', name: 'Presenter and logo', group: 'Presenter', needs: [], draw(ctx, d) {
    const { w, h } = d; background(ctx, d, 'light');
    if (d.frame) photo(ctx, d.frame, 0, 0, w * 0.46, h, 0, { focal: d.focal });
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(w * 0.4, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h); ctx.lineTo(w * 0.46, h); ctx.closePath(); ctx.fill();
    logoChip(ctx, d, w * 0.56, h * 0.08, w * 0.38, h * 0.2, { dark: true });
    say(ctx, d, d.text, w * 0.54, h * 0.36, w * 0.42, h * 0.54, { color: d.brand.dark, maxLines: 4, max: h * 0.13, valign: 'middle' });
  } },
  { id: 'video-preview', name: 'Video preview', group: 'Video', needs: [], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'navy');
    say(ctx, d, d.text, w * 0.05, h * 0.18, w * 0.34, h * 0.6, { color: '#ffffff', accent: b.accent, maxLines: 4, max: h * 0.12, valign: 'middle' });
    const l = laptop(ctx, d, w * 0.42, h * 0.16, w * 0.53, 'video');
    playRing(ctx, d, l.sx + l.sw / 2, l.sy + l.sh / 2, h * 0.1);
  } },
  { id: 'qr', name: 'QR code', group: 'Link', needs: ['qr'], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'navy');
    logoChip(ctx, d, w * 0.05, h * 0.06, w * 0.36, h * 0.13);
    say(ctx, d, d.text, w * 0.05, h * 0.26, w * 0.5, h * 0.4, { color: '#ffffff', accent: b.accent, maxLines: 3, max: h * 0.13, valign: 'middle' });
    const qs = h * 0.56; const qx = w * 0.66; const qy = h * 0.14;
    ctx.fillStyle = '#fff'; rr(ctx, qx - qs * 0.07, qy - qs * 0.07, qs * 1.14, qs * 1.14, qs * 0.08); ctx.fill();
    ctx.imageSmoothingEnabled = false; ctx.drawImage(d.qr, qx, qy, qs, qs); ctx.imageSmoothingEnabled = true;
    say(ctx, d, 'Scan to watch', qx - qs * 0.1, qy + qs * 1.2, qs * 1.3, h * 0.1, { color: '#ffffff', weight: 700, maxLines: 1, max: h * 0.07, align: 'center' });
    arrow(ctx, w * 0.1, h * 0.74, w * 0.56, h * 0.62, b.accent, h * 0.02);
  } },
  { id: 'laptop', name: 'Laptop mockup', group: 'Website', needs: ['site'], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'navy');
    say(ctx, d, d.text, w * 0.04, h * 0.1, w * 0.34, h * 0.5, { color: '#ffffff', accent: b.accent, maxLines: 4, max: h * 0.12, valign: 'middle' });
    laptop(ctx, d, w * 0.36, h * 0.2, w * 0.6);
  } },
  { id: 'mobile', name: 'Mobile mockup', group: 'Website', needs: ['site'], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'violet');
    say(ctx, d, d.text, w * 0.05, h * 0.12, w * 0.5, h * 0.7, { color: '#ffffff', accent: b.accent, maxLines: 4, max: h * 0.13, valign: 'middle' });
    phone(ctx, d, w * 0.62, h * 0.07, h * 0.44);
  } },
  { id: 'diagonal', name: 'Split diagonal', group: 'Presenter', needs: [], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'navy');
    ctx.save(); ctx.beginPath(); ctx.moveTo(w * 0.56, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h); ctx.lineTo(w * 0.44, h); ctx.closePath(); ctx.clip();
    if (d.frame) cover(ctx, d.frame, w * 0.44, 0, w * 0.56, h, { focal: d.focal }); ctx.restore();
    ctx.strokeStyle = b.accent; ctx.lineWidth = h * 0.02; ctx.beginPath(); ctx.moveTo(w * 0.56, 0); ctx.lineTo(w * 0.44, h); ctx.stroke();
    logoChip(ctx, d, w * 0.05, h * 0.07, w * 0.3, h * 0.13);
    say(ctx, d, d.text, w * 0.05, h * 0.26, w * 0.33, h * 0.62, { color: '#ffffff', accent: b.accent, maxLines: 5, max: h * 0.13, valign: 'middle' });
  } },
  { id: 'quote', name: 'Quote message', group: 'Presenter', needs: [], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'light');
    if (d.frame) photo(ctx, d.frame, w * 0.6, 0, w * 0.4, h, 0, { focal: d.focal });
    ctx.save(); ctx.fillStyle = b.primary; ctx.font = fnt(d, 800, h * 0.42); ctx.textBaseline = 'alphabetic'; ctx.fillText('“', w * 0.05, h * 0.34); ctx.restore();
    say(ctx, d, d.text, w * 0.07, h * 0.34, w * 0.5, h * 0.5, { color: b.dark, maxLines: 4, max: h * 0.13, valign: 'middle' });
  } },
  { id: 'benefit', name: 'Benefit headline', group: 'Presenter', needs: [], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'navy'); presenterSide(ctx, d, 'right', 0.46);
    chartIcon(ctx, w * 0.26, h * 0.08, h * 0.2, b.accent);
    say(ctx, d, d.text, w * 0.05, h * 0.3, w * 0.5, h * 0.6, { color: '#ffffff', accent: b.accent, maxLines: 4, max: h * 0.15, valign: 'middle' });
  } },
  { id: 'testimonial', name: 'Testimonial', group: 'Proof', needs: ['quote'], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'navy'); presenterSide(ctx, d, 'right', 0.38);
    if (d.rating > 0) for (let i = 0; i < Math.min(5, Math.round(d.rating)); i += 1) star(ctx, w * 0.09 + i * h * 0.1, h * 0.12, h * 0.045, '#facc15');
    say(ctx, d, `“${d.quote}”`, w * 0.05, h * 0.2, w * 0.56, h * 0.6, { color: '#ffffff', weight: 700, italic: true, maxLines: 5, max: h * 0.12, valign: 'middle' });
    if (d.company) say(ctx, d, d.company, w * 0.05, h * 0.84, w * 0.5, h * 0.1, { color: b.accent, weight: 700, maxLines: 1, max: h * 0.06 });
  } },
  { id: 'local-map', name: 'Local map', group: 'Local', needs: ['city'], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'navy');
    ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = h * 0.012; // a map-style grid of streets; not a real map
    for (let i = -2; i < 12; i += 1) { ctx.beginPath(); ctx.moveTo(i * w * 0.11, 0); ctx.lineTo(i * w * 0.11 + w * 0.2, h); ctx.stroke(); }
    for (let j = 1; j < 6; j += 1) { ctx.beginPath(); ctx.moveTo(0, j * h * 0.17); ctx.lineTo(w, j * h * 0.17 - h * 0.05); ctx.stroke(); }
    ctx.restore();
    pinIcon(ctx, w * 0.3, h * 0.2, h * 0.3, b.accent);
    say(ctx, d, d.text, w * 0.06, h * 0.42, w * 0.46, h * 0.34, { color: '#ffffff', accent: b.accent, maxLines: 3, max: h * 0.12, valign: 'middle' });
    pill(ctx, d, d.city, w * 0.06, h * 0.82, h * 0.1, b.accent, readableOn(b.accent));
    if (d.frame) circlePhoto(ctx, d.frame, w * 0.82, h * 0.5, h * 0.27, { focal: d.focal });
  } },
  { id: 'offer', name: 'Offer highlight', group: 'Offer', needs: ['offer'], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'light');
    if (d.frame) photo(ctx, d.frame, w * 0.58, 0, w * 0.42, h, 0, { focal: d.focal });
    ctx.fillStyle = b.dark; ctx.fillRect(0, 0, w * 0.5, h * 0.2); logoChip(ctx, d, w * 0.04, h * 0.035, w * 0.32, h * 0.13);
    say(ctx, d, d.text, w * 0.05, h * 0.24, w * 0.46, h * 0.22, { color: b.dark, maxLines: 2, max: h * 0.11 });
    ctx.fillStyle = b.accent; rr(ctx, w * 0.04, h * 0.5, w * 0.48, h * 0.36, h * 0.05); ctx.fill();
    say(ctx, d, d.offer, w * 0.06, h * 0.5, w * 0.44, h * 0.36, { color: readableOn(b.accent), maxLines: 2, max: h * 0.2, valign: 'middle', align: 'center' });
  } },
  { id: 'event', name: 'Event promotion', group: 'Offer', needs: ['event'], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'violet');
    calendarIcon(ctx, w * 0.06, h * 0.12, h * 0.32, b.accent);
    say(ctx, d, d.event, w * 0.34, h * 0.1, w * 0.6, h * 0.4, { color: '#ffffff', maxLines: 3, max: h * 0.15, valign: 'middle', shadow: true });
    say(ctx, d, d.text, w * 0.06, h * 0.56, w * 0.88, h * 0.34, { color: '#ffffff', accent: b.accent, weight: 700, italic: true, maxLines: 2, max: h * 0.11, valign: 'middle' });
  } },
  { id: 'services', name: 'Service showcase', group: 'Picture', needs: ['services'], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'navy');
    if (d.picture) { cover(ctx, d.picture, w * 0.5, 0, w * 0.5, h); const g = ctx.createLinearGradient(w * 0.5, 0, w * 0.68, 0); g.addColorStop(0, hexA(b.dark, 1)); g.addColorStop(1, hexA(b.dark, 0)); ctx.fillStyle = g; ctx.fillRect(w * 0.48, 0, w * 0.22, h); }
    else if (d.frame) presenterSide(ctx, d, 'right', 0.4);
    logoChip(ctx, d, w * 0.05, h * 0.06, w * 0.32, h * 0.13);
    d.services.slice(0, 3).forEach((s, i) => { const y = h * 0.28 + i * h * 0.22; ctx.fillStyle = hexA(b.accent, 0.18); ctx.beginPath(); ctx.arc(w * 0.09, y + h * 0.07, h * 0.075, 0, Math.PI * 2); ctx.fill(); check(ctx, w * 0.065, y + h * 0.035, h * 0.075, b.accent); say(ctx, d, s, w * 0.17, y, w * 0.34, h * 0.14, { color: '#ffffff', maxLines: 1, max: h * 0.085, valign: 'middle' }); });
  } },
  { id: 'team', name: 'Team and headline', group: 'Picture', needs: ['picture'], draw(ctx, d) {
    const { w, h } = d; cover(ctx, d.picture, 0, 0, w, h);
    const g = ctx.createLinearGradient(0, h * 0.4, 0, h); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.85)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    say(ctx, d, d.text, w * 0.06, h * 0.62, w * 0.88, h * 0.32, { color: '#ffffff', maxLines: 2, max: h * 0.14, align: 'center', valign: 'bottom', shadow: true });
    if (d.frame) circlePhoto(ctx, d.frame, w * 0.9, h * 0.14, h * 0.1, { focal: d.focal });
  } },
  { id: 'inside', name: 'A look inside', group: 'Video', needs: ['picture'], draw(ctx, d) {
    const { w, h } = d; cover(ctx, d.picture, 0, 0, w, h);
    const g = ctx.createLinearGradient(0, h * 0.5, 0, h); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.8)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    playRing(ctx, d, w * 0.5, h * 0.42, h * 0.13);
    say(ctx, d, d.text, w * 0.08, h * 0.66, w * 0.84, h * 0.28, { color: '#ffffff', maxLines: 2, max: h * 0.12, align: 'center', valign: 'middle', shadow: true });
  } },
  { id: 'sign', name: 'Presenter with a sign', group: 'Presenter', needs: [], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'navy');
    if (d.frame) cover(ctx, d.frame, 0, 0, w, h, { focal: d.focal });
    const g = ctx.createLinearGradient(0, h * 0.4, 0, h); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.45)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    paper(ctx, w * 0.12, h * 0.5, w * 0.76, h * 0.42, -0.015, '#ffffff');
    say(ctx, d, d.text, w * 0.16, h * 0.53, w * 0.68, h * 0.34, { color: '#0b1f4d', weight: 800, italic: true, maxLines: 3, max: h * 0.13, valign: 'middle', align: 'center' });
    underline(ctx, w * 0.3, h * 0.86, w * 0.4, b.accent, h * 0.014);
  } },
  { id: 'card', name: 'Personalized card', group: 'Presenter', needs: [], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'light');
    if (d.picture) { ctx.save(); ctx.filter = 'blur(10px)'; cover(ctx, d.picture, -20, -20, w + 40, h + 40); ctx.restore(); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(0, 0, w, h); }
    paper(ctx, w * 0.12, h * 0.12, w * 0.76, h * 0.76, -0.05, '#ffffff');
    ctx.save(); ctx.translate(w * 0.5, h * 0.5); ctx.rotate(-0.05);
    logoChip(ctx, d, -w * 0.34, -h * 0.32, w * 0.3, h * 0.13, { dark: true });
    say(ctx, d, firstName(d) ? `Hi ${firstName(d)}!` : d.text, -w * 0.34, -h * 0.12, w * 0.68, h * 0.2, { color: b.dark, italic: true, maxLines: 1, max: h * 0.16, valign: 'middle' });
    if (firstName(d)) say(ctx, d, d.text, -w * 0.34, h * 0.1, w * 0.68, h * 0.22, { color: '#334155', weight: 700, italic: true, maxLines: 2, max: h * 0.09 });
    ctx.restore();
    if (d.frame) circlePhoto(ctx, d.frame, w * 0.84, h * 0.24, h * 0.14, { focal: d.focal }, b.accent);
  } },
  { id: 'filmstrip', name: 'Animated filmstrip', group: 'Video', needs: [], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'light');
    ctx.fillStyle = '#111827'; ctx.fillRect(0, h * 0.06, w, h * 0.88);
    ctx.fillStyle = '#f8fafc'; for (let i = 0; i < 14; i += 1) { rr(ctx, w * 0.02 + i * w * 0.07, h * 0.09, w * 0.04, h * 0.04, 3); ctx.fill(); rr(ctx, w * 0.02 + i * w * 0.07, h * 0.87, w * 0.04, h * 0.04, 3); ctx.fill(); }
    if (d.frame) photo(ctx, d.frame, w * 0.05, h * 0.17, w * 0.45, h * 0.66, 10, { focal: d.focal });
    ctx.fillStyle = '#f8fafc'; rr(ctx, w * 0.5, h * 0.17, w * 0.45, h * 0.66, 10); ctx.fill();
    say(ctx, d, d.text, w * 0.53, h * 0.2, w * 0.4, h * 0.6, { color: b.dark, maxLines: 4, max: h * 0.12, valign: 'middle' });
    playRing(ctx, d, w * 0.275, h * 0.5, h * 0.1);
    pill(ctx, d, 'GIF', w * 0.84, h * 0.76, h * 0.09, '#0f172a', '#ffffff');
  } },
  { id: 'upgrade', name: 'Modern upgrade', group: 'Website', needs: ['site'], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'navy');
    say(ctx, d, d.text, w * 0.05, h * 0.04, w * 0.9, h * 0.22, { color: '#ffffff', accent: b.accent, maxLines: 2, max: h * 0.11, align: 'center' });
    ctx.save(); ctx.translate(w * 0.27, h * 0.56); ctx.rotate(-0.04); ctx.fillStyle = '#fff'; rr(ctx, -w * 0.21, -h * 0.25, w * 0.42, h * 0.5, 8); ctx.fill(); ctx.filter = 'grayscale(0.7)'; screen(ctx, d, -w * 0.21 + 6, -h * 0.25 + 6, w * 0.42 - 12, h * 0.5 - 12, 5); ctx.restore();
    ctx.save(); ctx.translate(w * 0.73, h * 0.56); ctx.rotate(0.04); ctx.fillStyle = '#fff'; rr(ctx, -w * 0.21, -h * 0.25, w * 0.42, h * 0.5, 8); ctx.fill(); screen(ctx, d, -w * 0.21 + 6, -h * 0.25 + 6, w * 0.42 - 12, h * 0.5 - 12, 5); ctx.restore();
    arrow(ctx, w * 0.46, h * 0.56, w * 0.54, h * 0.56, b.accent, h * 0.03);
    pill(ctx, d, 'NOW', w * 0.27 - h * 0.08, h * 0.86, h * 0.09, '#334155', '#fff'); pill(ctx, d, 'WITH VIDEO', w * 0.73 - h * 0.2, h * 0.86, h * 0.09, b.accent, readableOn(b.accent));
  } },
  { id: 'seasonal', name: 'Seasonal offer', group: 'Offer', needs: ['offer'], draw(ctx, d) {
    const { w, h } = d; background(ctx, d, 'warm');
    ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.12)'; for (let i = 0; i < 26; i += 1) { const x = ((i * 137.5) % 100) / 100 * w; const y = ((i * 71.3) % 100) / 100 * h; ctx.beginPath(); ctx.arc(x, y, 3 + (i % 4) * 2, 0, Math.PI * 2); ctx.fill(); } ctx.restore();
    logoChip(ctx, d, w * 0.55, h * 0.07, w * 0.4, h * 0.13);
    say(ctx, d, d.offer, w * 0.06, h * 0.22, w * 0.88, h * 0.4, { color: '#ffffff', italic: true, maxLines: 3, max: h * 0.2, align: 'center', valign: 'middle', shadow: true });
    say(ctx, d, d.text, w * 0.06, h * 0.68, w * 0.88, h * 0.24, { color: '#fde68a', weight: 700, italic: true, maxLines: 2, max: h * 0.09, align: 'center', valign: 'middle' });
  } },
  { id: 'cta', name: 'Call to action', group: 'Link', needs: [], draw(ctx, d) {
    const { w, h, brand: b } = d; background(ctx, d, 'navy'); presenterSide(ctx, d, 'right', 0.46);
    playRing(ctx, d, w * 0.1, h * 0.2, h * 0.08, { fill: 'rgba(0,0,0,0)', ring: b.accent });
    say(ctx, d, d.text, w * 0.2, h * 0.07, w * 0.4, h * 0.46, { color: '#ffffff', accent: b.accent, maxLines: 3, max: h * 0.14, valign: 'middle' });
    pill(ctx, d, d.cta || 'Watch my video', w * 0.05, h * 0.68, h * 0.15, b.accent, readableOn(b.accent), { padX: 0.8 });
  } },
];

export const LAYOUT_IDS = Object.freeze(LAYOUTS.map((l) => l.id));
export const layoutById = (id) => LAYOUTS.find((l) => l.id === id) || null;

/** Which of the layout's needs this contact does not have. Empty = the layout can be drawn honestly. */
export function missingFor(layout, d) {
  const l = typeof layout === 'string' ? layoutById(layout) : layout;
  if (!l) return [];
  const has = {
    site: !!dims(d.site)[0], picture: !!dims(d.picture)[0], offer: !!d.offer, quote: !!d.quote, event: !!d.event, city: !!d.city,
    services: Array.isArray(d.services) && d.services.length > 0, qr: !!d.qr,
  };
  return l.needs.filter((k) => !has[k]);
}
export const NEED_LABEL = Object.freeze({ site: 'a website screenshot', picture: 'a picture from their business', offer: 'an offer line', quote: 'a quote you may use', event: 'an event line', city: 'their city', services: 'their services', qr: 'a link to make the QR code from' });

/** Fill in defaults so a layout never meets an undefined. */
function prepare(ctx, d) {
  return {
    w: d.w, h: d.h, frame: d.frame || null, focal: d.focal || null, site: d.site || null, logo: d.logo || null, picture: d.picture || null,
    text: String(d.text || '').trim(), firstName: String(d.firstName || '').trim(), company: String(d.company || '').trim(), domain: String(d.domain || '').trim(), city: String(d.city || '').trim(),
    offer: String(d.offer || '').trim(), quote: String(d.quote || '').trim(), rating: Number(d.rating) > 0 ? Math.min(5, Number(d.rating)) : 0, event: String(d.event || '').trim(), cta: String(d.cta || '').trim(),
    services: (Array.isArray(d.services) ? d.services : []).map((s) => String(s || '').trim()).filter(Boolean).slice(0, 4),
    qr: d.qr || null, brand: brandPalette(d.brand), textColor: /^#[0-9a-f]{6}$/i.test(String(d.textColor || '')) ? String(d.textColor).toLowerCase() : '', tone: 'dark', fontFamily: d.fontFamily || '', progress: Number.isFinite(d.progress) ? d.progress : 0,
  };
}

/**
 * Draw one of the thirty layouts.
 * @returns {{ ok:boolean, layout:string, missing:string[] }}  ok=false means nothing was drawn (the caller draws the classic design).
 */
export function drawLayout(ctx, id, data) {
  const layout = layoutById(id);
  if (!layout) return { ok: false, layout: id, missing: [] };
  const d = prepare(ctx, data);
  const missing = missingFor(layout, d);
  if (missing.length) return { ok: false, layout: id, missing };
  ctx.save();
  try { layout.draw(ctx, d); } finally { ctx.restore(); }
  return { ok: true, layout: id, missing: [] };
}
