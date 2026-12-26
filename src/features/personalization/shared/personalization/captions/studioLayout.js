/**
 * Caption frame layout: the ONE place that decides where every caption word goes and how it looks at a given moment. Pure functions,
 * no imports, no DOM and no canvas, so the identical file runs in the Caption Studio (drawn on a canvas), in the personalization
 * composition (drawn as DOM, which the browser exporter can rasterize), and in tests. Copied verbatim into
 * src/features/personalization/shared/personalization/captions/studioLayout.js (a test fails if the copies differ).
 *
 * Geometry mirrors the Timeline's captions layer: font height = fontSize % of the frame height, block centred at 8 / 50 / 82 % for
 * top / middle / bottom (or at `positionY`), word highlight, boxed words, karaoke wipe, and the scale / pop / bounce / glow motions.
 */

const POSITION_Y = { top: 0.08, middle: 0.5, bottom: 0.82 };
/**
 * Weight motion: [weight of a word that is not being spoken, weight of the word being spoken]. Same names as the ASS export option.
 * Callers measure the words at HEAVY so a line never reflows when the active word changes weight; lighter words are centred in their slot.
 */
export const WEIGHT_MOTION = { 'light-to-bold': [300, 800], 'bold-to-light': [800, 300] };
export const HEAVY_WEIGHT = 800;
const clamp01 = (n) => Math.max(0, Math.min(1, n));
const easeOutBack = (t) => { const c = 1.70158; const x = t - 1; return 1 + (c + 1) * x * x * x + c * x * x; };

/**
 * The page (a group of words shown together) showing at `ms`, or null. Same rule as the Timeline's pageAt: a page stays up a little
 * after its last word (holdMs) so the line does not vanish the instant it is spoken.
 * @param {{ startMs: number, durationMs: number, tokens: { fromMs: number, toMs: number }[] }[]} pages
 */
export function activePageAt(pages, ms, holdMs = 600) {
  for (let i = pages.length - 1; i >= 0; i -= 1) {
    const p = pages[i];
    if (ms >= p.startMs) {
      const lastToken = p.tokens.length ? p.tokens[p.tokens.length - 1].toMs : p.startMs;
      const end = Math.min(p.startMs + p.durationMs, lastToken + holdMs);
      return ms < Math.max(end, lastToken) ? p : null;
    }
  }
  return null;
}

const RTL_CHAR = /[\u0590-\u05ff\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
/** A line reads right-to-left when most of its words are Hebrew / Arabic script. */
const isRtlLine = (line) => line.words.filter((w) => RTL_CHAR.test(w.text)).length * 2 > line.words.length;

/** `mode` is true / 'upper', 'lower', 'title' or falsy (as typed). */
const applyCase = (text, mode) => {
  if (!mode) return text;
  if (mode === 'lower') return text.toLowerCase();
  if (mode === 'title') return text.toLowerCase().replace(/(^|[\s'\u2019(-])(\p{L})/gu, (_m, a, b) => a + b.toUpperCase());
  return text.toUpperCase();
};

/** Word-wrap a page's tokens into lines that fit maxWidth. `measure(text) => width` is the only thing that touches a font. */
export function layoutWords(tokens, measure, maxWidth, uppercase) {
  const words = tokens.map((t) => ({ token: t, text: applyCase(t.text.trim(), uppercase) })).filter((w) => w.text);
  const space = measure(' ');
  const lines = [];
  let line = null;
  words.forEach((w) => {
    w.width = measure(w.text);
    if (!line || line.width + space + w.width > maxWidth) { line = { words: [], width: 0 }; lines.push(line); }
    line.width += (line.words.length ? space : 0) + w.width;
    line.words.push(w);
  });
  return { lines, space };
}

/** The smallest font a line limit may shrink the captions to (percent of the frame height), the same floor as the plain captions. */
export const MIN_FONT_PCT = 3;
/** A fit exactly on the edge wraps one more line in the browser on a 1% difference between canvas and DOM text width, so a limited page fits in 96%. */
const FIT_SAFETY = 0.96;

/**
 * The font size and wrapped lines of a page. Without a line limit: the size asked for. With `maxLines`: the largest size, not below
 * MIN_FONT_PCT, whose lines number at most that many. Text width is linear in the font size, so `measure` (taken at the requested size)
 * is scaled instead of measuring again.
 */
export function fitToMaxLines(tokens, measure, maxWidth, uppercase, requestedPx, H, maxLines) {
  const limit = Number.isFinite(maxLines) && maxLines >= 1 ? Math.round(maxLines) : 0;
  const natural = layoutWords(tokens, measure, maxWidth, uppercase);
  if (!limit || natural.lines.length <= limit) return { fontPx: requestedPx, layout: natural };
  const floor = Math.min(requestedPx, (MIN_FONT_PCT / 100) * H);
  const at = (px) => layoutWords(tokens, (t) => measure(t) * (px / requestedPx), maxWidth * FIT_SAFETY, uppercase);
  let lo = floor, hi = requestedPx, best = null;
  if (at(floor).lines.length > limit) return { fontPx: floor, layout: at(floor) };
  for (let i = 0; i < 14; i += 1) {
    const mid = (lo + hi) / 2;
    const l = at(mid);
    if (l.lines.length <= limit) { best = { fontPx: mid, layout: l }; lo = mid; } else hi = mid;
  }
  const px = Math.floor((best ? best.fontPx : floor) * 100) / 100;
  return { fontPx: px, layout: at(px) };
}

/**
 * Splits a page's words into consecutive pieces that each wrap into at most `limit` lines at the requested size. Used when even the
 * smallest allowed font cannot bring the whole page inside the limit: the page is then shown piece by piece (each piece while its own
 * words are spoken) instead of breaking the limit or shrinking the text below the readable floor.
 */
export function splitForLineLimit(tokens, measure, maxWidth, caseMode, limit) {
  const fits = (list) => layoutWords(list, measure, maxWidth * FIT_SAFETY, caseMode).lines.length <= limit;
  const pieces = [];
  let cur = [];
  tokens.forEach((t) => {
    const next = cur.concat([t]);
    if (cur.length && !fits(next)) { pieces.push(cur); cur = [t]; } else cur = next;
  });
  if (cur.length) pieces.push(cur);
  return pieces;
}

/** The piece (see splitForLineLimit) to show at `ms`: the one holding the word being spoken, else the last that has started, else the first. */
export function pieceAt(pieces, ms) {
  let idx = 0;
  pieces.forEach((p, i) => { if (ms >= p[0].fromMs) idx = i; });
  return idx;
}

/**
 * Lay out one frame.
 * @param {object} o
 * @param {{ tokens: { text: string, fromMs: number, toMs: number }[] }} o.page  the page to show (see activePageAt)
 * @param {object} o.style  caption style: fontSize (% of height), position | positionY, color, highlightColor, strokeColor, backgroundColor,
 *   uppercase, stroke, background, highlightActive, animation ('highlight' | 'scale' | 'pop' | 'bounce' | 'glow' | 'box' | 'karaoke'),
 *   maxLines (optional, 1-6: the font shrinks, not below MIN_FONT_PCT of the height, until the page wraps into that many lines)
 * @param {number} o.ms  time since the start of the video
 * @param {number} o.width @param {number} o.height  frame size in px
 * @param {(text: string) => number} o.measure  text width in px at the caption font size (`fontPx` of the returned frame)
 * @returns {null | { fontPx: number, requestedPx: number, lineH: number, anim: string, lineBoxes: object[], words: object[] }} fontPx is the size
 *   the words are drawn at (smaller than requestedPx when maxLines made the page shrink); `measure` is at requestedPx and is scaled linearly.
 */
export function layoutCaptionFrame({ page, style = {}, ms, width: W, height: H, measure }) {
  if (!page?.tokens?.length) return null;
  const requestedPx = (Math.max(1, Number(style.fontSize) || 6) / 100) * H;
  const anim = style.animation || 'highlight';
  const boxed = anim === 'box';
  const lineBgColor = style.background && !boxed ? (style.backgroundColor || 'rgba(0,0,0,0.6)') : null;
  const base = style.color || '#FFFFFF';
  const hi = style.highlightColor || '#FFE14D';
  // Optional typography (all absent = the look this had before): tracking in em, a letter case, an outline width in em and a shadow.
  const caseMode = style.textCase === 'upper' || style.textCase === 'lower' || style.textCase === 'title' ? style.textCase : (style.uppercase ? 'upper' : false);
  const tracking = Number.isFinite(style.letterSpacing) ? Math.max(-0.1, Math.min(0.5, style.letterSpacing)) : 0;
  const tracked = tracking ? (t) => measure(t) + Array.from(t).length * tracking * requestedPx : measure;
  let fit = fitToMaxLines(page.tokens, tracked, W * 0.88, caseMode, requestedPx, H, style.maxLines);
  // The limit cannot be met even at the smallest allowed font: show the page in pieces that each fit it (the words are never dropped).
  const limit = Number.isFinite(style.maxLines) && style.maxLines >= 1 ? Math.round(style.maxLines) : 0;
  let regrouped = null;
  if (limit && fit.layout.lines.length > limit && page.tokens.length > 1) {
    const pieces = splitForLineLimit(page.tokens, tracked, W * 0.88, caseMode, limit);
    const at = pieceAt(pieces, ms);
    regrouped = { piece: at, pieces: pieces.length };
    fit = fitToMaxLines(pieces[at], tracked, W * 0.88, caseMode, requestedPx, H, style.maxLines);
  }
  const fontPx = fit.fontPx;
  const lineH = fontPx * 1.25;
  const { lines, space } = fit.layout;
  if (!lines.length) return null;

  const blockH = lines.length * lineH;
  const centreY = Number.isFinite(style.positionY) ? clamp01(style.positionY) : (POSITION_Y[style.position] ?? POSITION_Y.bottom);
  const top = Math.max(H * 0.02, Math.min(H * 0.98 - blockH, centreY * H - blockH / 2));
  const outlined = !!style.stroke && !lineBgColor && !boxed;
  const outlineEm = Number.isFinite(style.strokeWidth) ? Math.max(0, Math.min(0.2, style.strokeWidth)) : 0.06;
  const custom = style.shadow && typeof style.shadow === 'object' ? style.shadow : null;

  const lineBoxes = [];
  const words = [];
  lines.forEach((line, li) => {
    const cy = top + li * lineH + lineH / 2;
    const x0 = (W - line.width) / 2;
    const rtl = isRtlLine(line);
    const xs = [];
    let cursor = x0;
    (rtl ? line.words.map((_, i) => i).reverse() : line.words.map((_, i) => i)).forEach((i) => { xs[i] = cursor; cursor += line.words[i].width + space; });
    if (lineBgColor) lineBoxes.push({ x: x0 - fontPx * 0.35, y: cy - lineH / 2 + fontPx * 0.06, w: line.width + fontPx * 0.7, h: lineH - fontPx * 0.12, r: fontPx * 0.18, color: lineBgColor });
    line.words.forEach((w, wi) => {
      const x = xs[wi];
      const { fromMs, toMs } = w.token;
      const active = style.highlightActive !== false && ms >= fromMs && ms < toMs;
      const spoken = anim === 'karaoke' && ms >= fromMs;
      const progress = clamp01((ms - fromMs) / Math.max(1, Math.min(240, toMs - fromMs)));
      let scale = 1; let dy = 0;
      if (active) {
        if (anim === 'scale') scale = 1 + 0.15 * progress;
        else if (anim === 'pop') scale = 0.85 + 0.3 * easeOutBack(progress);
        else if (anim === 'bounce') dy = -Math.sin(progress * Math.PI) * fontPx * 0.18;
      }
      const motion = WEIGHT_MOTION[style.weightTransition];
      const weight = motion ? Math.round(motion[0] + (motion[1] - motion[0]) * (active ? progress : 0)) : undefined;
      const glow = anim === 'glow' && active;
      let wipe = null;
      if (anim === 'karaoke') {
        const f = ms >= toMs ? 1 : ms >= fromMs ? clamp01((ms - fromMs) / Math.max(1, toMs - fromMs)) : 0;
        if (f > 0) wipe = { fraction: f, color: hi };
      }
      words.push({
        text: w.text, width: w.width, cx: x + w.width / 2, cy: cy + dy, scale, rtl, weight,
        // boxed words get a pill behind them, drawn relative to the word's centre
        box: boxed ? { x: -w.width / 2 - fontPx * 0.15, y: -lineH / 2 + fontPx * 0.1, w: w.width + fontPx * 0.3, h: lineH - fontPx * 0.2, r: fontPx * 0.15, color: active ? hi : (style.backgroundColor || 'rgba(0,0,0,0.6)') } : null,
        color: boxed ? '#FFFFFF' : anim === 'karaoke' ? base : ((active || spoken) ? hi : base),
        wipe,
        outlinePx: outlined ? fontPx * outlineEm : 0,
        spacingPx: tracking * fontPx,
        outlineColor: outlined ? (style.strokeColor || '#000000') : null,
        shadow: custom && !glow
          ? { color: custom.color || 'rgba(0,0,0,0.55)', blur: (Number(custom.blur) || 0) * fontPx, offsetY: (Number(custom.distance) || 0) * fontPx, offsetX: (Number(custom.distance) || 0) * fontPx }
          : style.shadow === false && !glow ? null
          : !lineBgColor && !boxed ? { color: glow ? hi : 'rgba(0,0,0,0.55)', blur: glow ? fontPx * 0.5 : fontPx * 0.2, offsetY: glow ? 0 : 2 } : null,
      });
    });
  });
  return { fontPx, requestedPx, lineH, anim, lineBoxes, words, ...(regrouped ? { regrouped } : {}) };
}
