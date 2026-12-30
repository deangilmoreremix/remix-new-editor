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

/**
 * Language-specific wrapping. Chinese, Japanese, Thai, Lao, Khmer and Myanmar are written without spaces, so a "word" of those scripts is
 * a whole phrase that must be allowed to break between its own characters; a token that follows another without a leading space belongs
 * to it (no gap is drawn). Closing punctuation never starts a line and opening brackets never end one (kinsoku). Korean, Hindi, Arabic
 * and Latin text keep their spaces and wrap between words as before.
 */
const NO_SPACE_SCRIPT = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff]/u;
const NO_START = /^[\u3001\u3002\uff0c\uff0e\uff01\uff1f\uff1a\uff1b\u30fb\u30fc\u300d\u300f\u3011\u3009\u300b\uff09\u3015\u30fd\u30fe\u3005,.!?;:)\]}\u201d\u2019%]+$/u;
const NO_END = /[\u300c\u300e\u3010\u3008\u300a\uff08\u3014([{\u201c\u2018]$/u;
/** The pieces a token of an unspaced script may break into: words by the browser's dictionary where it has one (Chinese, Japanese, Thai), the whole text otherwise. */
export function breakUnits(text) {
  if (!NO_SPACE_SCRIPT.test(text)) return [text];
  if (typeof Intl === 'undefined' || !Intl.Segmenter) return [text];
  return Array.from(new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text), (x) => x.segment).filter(Boolean);
}
/** A piece that is wider than a whole line is cut between characters (whole letter clusters, so Thai vowels and tone marks stay attached). */
const graphemes = (text) => (typeof Intl !== 'undefined' && Intl.Segmenter ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (x) => x.segment) : Array.from(text));

/** Word-wrap a page's tokens into lines that fit maxWidth. `measure(text) => width` is the only thing that touches a font. */
export function layoutWords(tokens, measure, maxWidth, uppercase) {
  const words = [];
  let prevEnd = '';
  tokens.forEach((t) => {
    const raw = String(t.text ?? '');
    const text = applyCase(raw.trim(), uppercase);
    if (!text) return;
    const unspaced = NO_SPACE_SCRIPT.test(text) || NO_SPACE_SCRIPT.test(prevEnd);
    const joinsPrevious = words.length > 0 && !/^\s/.test(raw) && unspaced && NO_SPACE_SCRIPT.test(prevEnd + text.charAt(0));
    text.split(/\s+/).forEach((chunk, ci) => {
      let startOfChunk = true;
      breakUnits(chunk).forEach((u) => {
        const pieces = NO_SPACE_SCRIPT.test(u) && measure(u) > maxWidth ? graphemes(u) : [u];
        pieces.forEach((p) => { words.push({ token: t, text: p, join: startOfChunk ? (ci === 0 && joinsPrevious) : true }); startOfChunk = false; });
      });
    });
    prevEnd = text.slice(-1);
  });
  const space = measure(' ');
  const lines = [];
  let line = null;
  words.forEach((w) => {
    w.width = measure(w.text);
    const gap = line && line.words.length && !w.join ? space : 0;
    if (!line || (line.width + gap + w.width > maxWidth && !NO_START.test(w.text))) {
      // an opening bracket left at the end of a line goes with the word after it
      let carry = null;
      if (line && line.words.length > 1 && NO_END.test(line.words[line.words.length - 1].text)) { carry = line.words.pop(); line.width -= carry.width + (carry.join ? 0 : space); }
      line = { words: [], width: 0 }; lines.push(line);
      if (carry) { carry.join = false; line.words.push(carry); line.width = carry.width; w.join = true; }
    }
    line.width += (line.words.length && !w.join ? space : 0) + w.width;
    line.words.push(w);
  });
  return { lines, space };
}

/**
 * Platform safe zones as fractions of the frame to keep captions out of (the same numbers as intelligence/safeZones.ts PLATFORM_ZONES;
 * a test fails if they differ). `style.safeZone` names one; absent or unknown = the whole frame as before.
 */
export const SAFE_ZONES = {
  tiktok: { top: 0.08, bottom: 0.2, left: 0.05, right: 0.14 }, reels: { top: 0.13, bottom: 0.25, left: 0.05, right: 0.12 }, shorts: { top: 0.08, bottom: 0.2, left: 0.05, right: 0.14 },
  square: { top: 0.04, bottom: 0.08, left: 0.04, right: 0.04 }, portrait: { top: 0.04, bottom: 0.1, left: 0.04, right: 0.04 }, linkedin: { top: 0.04, bottom: 0.1, left: 0.04, right: 0.04 },
  stories: { top: 0.13, bottom: 0.13, left: 0.04, right: 0.04 }, 'facebook-reels': { top: 0.1, bottom: 0.22, left: 0.05, right: 0.13 }, snapchat: { top: 0.12, bottom: 0.2, left: 0.05, right: 0.12 },
  pinterest: { top: 0.1, bottom: 0.2, left: 0.05, right: 0.1 }, 'linkedin-landscape': { top: 0.05, bottom: 0.1, left: 0.05, right: 0.05 }, 'x-video': { top: 0.04, bottom: 0.1, left: 0.04, right: 0.04 },
  landscape: { top: 0.05, bottom: 0.1, left: 0.05, right: 0.05 },
};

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
  const zone = SAFE_ZONES[style.safeZone] || null;
  const usableW = zone ? W * (1 - zone.left - zone.right) : W * 0.88;
  let fit = fitToMaxLines(page.tokens, tracked, Math.min(W * 0.88, usableW), caseMode, requestedPx, H, style.maxLines);
  // The limit cannot be met even at the smallest allowed font: show the page in pieces that each fit it (the words are never dropped).
  const limit = Number.isFinite(style.maxLines) && style.maxLines >= 1 ? Math.round(style.maxLines) : 0;
  let regrouped = null;
  if (limit && fit.layout.lines.length > limit && page.tokens.length > 1) {
    const pieces = splitForLineLimit(page.tokens, tracked, Math.min(W * 0.88, usableW), caseMode, limit);
    const at = pieceAt(pieces, ms);
    regrouped = { piece: at, pieces: pieces.length };
    fit = fitToMaxLines(pieces[at], tracked, Math.min(W * 0.88, usableW), caseMode, requestedPx, H, style.maxLines);
  }
  const fontPx = fit.fontPx;
  const lineH = fontPx * 1.25;
  const { lines, space } = fit.layout;
  if (!lines.length) return null;

  const blockH = lines.length * lineH;
  const centreY = Number.isFinite(style.positionY) ? clamp01(style.positionY) : (POSITION_Y[style.position] ?? POSITION_Y.bottom);
  const topLimit = zone ? zone.top : 0.02;
  const bottomLimit = zone ? 1 - zone.bottom : 0.98;
  const top = Math.max(H * topLimit, Math.min(H * bottomLimit - blockH, centreY * H - blockH / 2));
  const outlined = !!style.stroke && !lineBgColor && !boxed;
  const outlineEm = Number.isFinite(style.strokeWidth) ? Math.max(0, Math.min(0.2, style.strokeWidth)) : 0.06;
  const custom = style.shadow && typeof style.shadow === 'object' ? style.shadow : null;

  const lineBoxes = [];
  const words = [];
  lines.forEach((line, li) => {
    const cy = top + li * lineH + lineH / 2;
    const x0 = zone ? W * zone.left + (usableW - line.width) / 2 : (W - line.width) / 2;
    const rtl = isRtlLine(line);
    const xs = [];
    let cursor = x0;
    (rtl ? line.words.map((_, i) => i).reverse() : line.words.map((_, i) => i)).forEach((i) => { xs[i] = cursor; cursor += line.words[i].width + (!rtl && line.words[i + 1]?.join ? 0 : space); });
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
