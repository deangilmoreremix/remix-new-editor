/**
 * Plain-text helpers shared by the page-text generators (pageHeadlines.js, pageDescriptions.js, catalogItems.js): cleaning, length counted in what a
 * person sees (grapheme clusters), shortening at sentence or word boundaries, and the claims a generated text may never make. Pure; no network, no model.
 */
import { plainText } from './profileBlocks.js';

// Words a page may not claim unless the person writes them themselves: rankings, superlatives, guarantees, invented scarcity or urgency.
const CLAIMS = /(^|[^\p{L}\p{N}])(best|#\s?1|no\.?\s?1|number\s+one|top[-\s]?rated|top[-\s]?ranked|leading|world[-\s]?class|finest|ultimate|unbeatable|unrivalled|unrivaled|cheapest|lowest\s+price|premier|award[-\s]?winning|guarantee[ds]?|risk[-\s]?free|limited[-\s]?time|limited\s+(offer|stock|spots|availability)|hurry|last\s+chance|act\s+now|today\s+only|ends\s+soon|selling\s+fast|while\s+(stocks?|supplies)\s+last|don'?t\s+miss|money[-\s]?back|only\s+\d+\s+(?:[\p{L}-]+\s+){0,2}(left|remaining)|almost\s+gone|sold\s+out)(?=$|[^\p{L}\p{N}])/iu;
/** The claim word found in the text ('' when none). */
export const hasClaim = (text) => { const m = CLAIMS.exec(String(text || '')); return m ? m[2].toLowerCase().replace(/\s+/g, ' ') : ''; };

export const graphemes = (s) => { try { const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' }); return Array.from(seg.segment(s), (x) => x.segment); } catch { return Array.from(s); } };
export const glyphLen = (s) => graphemes(s).length;
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const clean = (v, n = 400) => plainText(v, n).replace(/[<>]/g, '').normalize('NFC');   // plainText strips whole tags; a stray bracket left over is removed too
const TRIM_EDGE = /^[\s\-–—|:;,./·•]+|[\s\-–—|:;,/·•]+$/gu;
export const tidy = (v) => String(v || '').replace(TRIM_EDGE, '').replace(/\s+/g, ' ').trim();

const isLatinOnly = (s) => { const letters = s.match(/\p{L}/gu) || []; return letters.length > 0 && letters.every((ch) => /\p{Script=Latin}/u.test(ch)); };
const titleCase = (s) => s.split(/(\s+|-)/).map((w) => (glyphLen(w) <= 3 || /^\s+$|^-$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join('');
/** A business name as a person would write it: cleaned, and an ALL-CAPS Latin name recased. Non-Latin names are untouched. */
export function tidyName(raw) {
  const s = tidy(clean(raw, 200));
  if (!s || !/[\p{L}\p{N}]/u.test(s)) return '';
  if (isLatinOnly(s) && s === s.toUpperCase() && s !== s.toLowerCase() && (s.match(/\p{L}/gu) || []).length > 4) return titleCase(s);
  return s;
}
export const sentenceStart = (s) => (isLatinOnly(s.slice(0, 1)) && s.charAt(0) !== s.charAt(0).toUpperCase() ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Shorten at a word boundary so the text fits `limit` characters people see. Returns { text, shortened } (text '' when nothing sensible fits). */
export function fitText(text, limit) {
  const t = tidy(text);
  const g = graphemes(t);
  if (g.length <= limit) return { text: t, shortened: false };
  const head = g.slice(0, limit).join('');
  const cut = head.search(/\s\S*$/u);
  const base = cut >= Math.floor(limit * 0.5) ? head.slice(0, cut) : head;   // no good word boundary: hard cut at the limit
  const out = tidy(base.replace(/\s+(and|or|of|the|a|an|in|at|for|with|to)$/iu, ''));
  return { text: out, shortened: true };
}

/** The sentences of a text, each trimmed (works for Latin, CJK and other full stops). */
export const sentencesOf = (text) => (tidy(clean(text, 1200)).match(/[^.!?。！？]+(?:[.!?。！？]+|$)/gu) || []).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);

/** Join sentences back into a paragraph: a space after a Latin full stop, none after a CJK one. */
export const joinSentences = (parts) => parts.filter(Boolean).reduce((acc, s) => (acc ? `${acc}${/[。！？]$/u.test(acc) ? '' : ' '}${s}` : s), '');

/** First sentence(s) of a description that fit the limit. */
export const lead = (text, limit) => {
  const t = tidy(clean(text, 600));
  if (!t) return '';
  const sentences = t.match(/[^.!?。！？]+[.!?。！？]?/gu) || [t];
  let out = '';
  for (const s of sentences) { const next = tidy(`${out} ${s}`.trim()); if (glyphLen(next) > limit) break; out = next; }
  return out || fitText(t, limit).text;
};
