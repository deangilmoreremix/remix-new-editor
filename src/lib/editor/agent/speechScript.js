/**
 * Script features for Smart Speech, as pure functions (no DOM, no network):
 *   - ONE resolver for spoken and on-screen text (the app's canonical resolveTokensInText is passed in as `resolve`), so a spoken line
 *     and the text shown on the video can never disagree about what a {{token}} became;
 *   - missing-token detection and a fallback line, and a guard: a token that is still unresolved is never spoken or rendered;
 *   - speech formatting (URLs, phone numbers, currency) and pronunciation overrides, applied to the SPOKEN text only: captions and
 *     on-screen text keep the written form;
 *   - sentence split / replace, version history, a word-level comparison, and token autocomplete;
 *   - `sanitizeUntrusted` for text copied from a website: it is data, never instructions, and can never smuggle in a {{token}}.
 */

export const TOKEN_RE = /\{\{\s*([^{}]+?)\s*\}\}/g;
export const hasToken = (text) => /\{\{[^}]*\}\}/.test(String(text ?? ''));

/** Token names in a line (the variable of "{{d name "Friend"}}" / "{{up name}}" forms), in order, without repeats. */
export function tokensIn(text) {
  const out = [];
  for (const m of String(text ?? '').matchAll(TOKEN_RE)) {
    const body = m[1].trim();
    const mod = body.match(/^(?:d|default|up|uppercase)\s+(\S+)/);
    const name = mod ? mod[1] : body;
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

/** Tokens that are still `{{...}}` after resolving (the ones with no value). */
export function missingTokens(text, resolve) {
  const after = String(resolve ? resolve(String(text ?? '')) : text ?? '');
  const out = [];
  for (const m of after.matchAll(TOKEN_RE)) { const n = m[1].trim(); if (!out.includes(n)) out.push(n); }
  return out;
}

/**
 * The text for ONE recipient: the line with the recipient's values, or the fallback when any token has no value.
 * `missing` lists what was not known. The result never contains a token.
 */
export function resolveScript(text, { resolve, fallback = '' } = {}) {
  const written = String(text ?? '').trim();
  if (!hasToken(written)) return { text: written, complete: true, usedFallback: false, missing: [] };
  const resolved = String(resolve ? resolve(written) : written).trim();
  const missing = missingTokens(written, resolve);
  if (!missing.length && !hasToken(resolved)) return { text: resolved, complete: true, usedFallback: false, missing: [] };
  const fb = String(fallback ?? '').trim();
  return { text: hasToken(fb) ? '' : fb, complete: false, usedFallback: true, missing: missing.length ? missing : tokensIn(written) };
}

/** On-screen text: the same resolver as speech; an unresolved token is replaced by the fallback (or removed), never shown as {{x}}. */
export function resolveVisual(text, { resolve, fallback = '' } = {}) {
  const r = resolveScript(text, { resolve, fallback });
  return { text: r.text, missing: r.missing, usedFallback: r.usedFallback };
}

/** Throws when a token is still in the text that is about to be spoken or rendered. */
export function assertNoTokens(text, what = 'The line') {
  if (hasToken(text)) {
    const names = [...String(text).matchAll(TOKEN_RE)].map((m) => `{{${m[1].trim()}}}`);
    throw new Error(`${what} still has ${names.join(', ')} with no value, so it was not spoken. Add the detail or use the fallback line.`);
  }
  return text;
}

// ---- speech formatting ---------------------------------------------------------------------------------------------------------

const DIGIT = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const spellDigits = (s) => String(s).replace(/\D/g, '').split('').map((d) => DIGIT[Number(d)]).join(' ');
const CURRENCY = { $: ['dollar', 'dollars', 'cent', 'cents'], '€': ['euro', 'euros', 'cent', 'cents'], '£': ['pound', 'pounds', 'penny', 'pence'] };
const TLD = 'com|net|org|io|co|app|dev|ai|biz|info|us|uk|ca|au|de|fr|es|it|nl|shop|store|online|site|tech|me|tv|xyz';

/** "$19.99" → "19 dollars and 99 cents", "$20" → "20 dollars". English wording; other languages are left as written. */
export function formatCurrency(text) {
  return String(text).replace(/([$€£])\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?![\d])/g, (_m, sym, whole, cents) => {
    const [one, many, c1, cn] = CURRENCY[sym];
    const n = Number(whole.replace(/,/g, ''));
    const w = `${n} ${n === 1 ? one : many}`;
    const c = cents ? Number(cents.padEnd(2, '0')) : 0;
    return c ? `${w} and ${c} ${c === 1 ? c1 : cn}` : w;
  });
}

/** "(555) 123-4567" / "+1 555 123 4567" → digits read one by one, in groups. */
export function formatPhones(text) {
  return String(text).replace(/(\+?\d{1,2}[\s.-])?\(?(\d{3})\)?[\s.-](\d{3})[\s.-](\d{4})\b/g, (_m, cc, a, b, c) => `${cc ? `${spellDigits(cc)}, ` : ''}${spellDigits(a)}, ${spellDigits(b)}, ${spellDigits(c)}`);
}

// Words a voice needs for the symbols in a link, an email or a percentage, per language. Anything not listed is left as written.
const WORDS = {
  en: { dot: 'dot', at: 'at', slash: 'slash', dash: 'dash', underscore: 'underscore', percent: 'percent' },
  es: { dot: 'punto', at: 'arroba', slash: 'barra', dash: 'guion', underscore: 'guion bajo', percent: 'por ciento' },
  fr: { dot: 'point', at: 'arobase', slash: 'barre oblique', dash: 'tiret', underscore: 'tiret bas', percent: 'pour cent' },
  de: { dot: 'Punkt', at: 'at', slash: 'Schrägstrich', dash: 'Bindestrich', underscore: 'Unterstrich', percent: 'Prozent' },
  pt: { dot: 'ponto', at: 'arroba', slash: 'barra', dash: 'hífen', underscore: 'sublinhado', percent: 'por cento' },
  it: { dot: 'punto', at: 'chiocciola', slash: 'barra', dash: 'trattino', underscore: 'trattino basso', percent: 'per cento' },
};
const langOf = (language) => String(language || 'en').toLowerCase().split(/[-_]/)[0];
/** The languages whose link, email and percentage wording is known. */
export const spokenFormLanguages = () => Object.keys(WORDS);
/** "AcmeDental" → "Acme Dental" (a brand glued together in a web address is said as two words). */
const splitCamel = (w) => w.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
const hostWords = (host, w) => host.split('.').map((label) => splitCamel(label).replace(/-/g, ` ${w.dash} `)).join(` ${w.dot} `);

/** "https://www.acme.com/book-now" → "acme dot com slash book dash now"; "AcmeDental.com" → "Acme Dental dot com". Wording follows the language. */
export function formatUrls(text, language = 'en') {
  const w = WORDS[langOf(language)] || WORDS.en;
  const re = new RegExp(`\\b(?:https?:\\/\\/)?(?:www\\.)?((?:[a-z0-9-]+\\.)+(?:${TLD}))(\\/[^\\s,;!?]*[^\\s,;!?.])?(?![a-z0-9-])`, 'gi');
  return String(text).replace(re, (_m, host, path) => `${hostWords(host, w)}${path ? path.replace(/\//g, ` ${w.slash} `).replace(/[-_]/g, ' ').replace(/\./g, ` ${w.dot} `) : ''}`.replace(/\s{2,}/g, ' '));
}

/** "info@acme.com" → "info at acme dot com". */
export function formatEmails(text, language = 'en') {
  const w = WORDS[langOf(language)] || WORDS.en;
  return String(text).replace(/\b([A-Za-z0-9][\w.+-]*)@((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})\b/g, (_m, local, host) => `${local.replace(/\./g, ` ${w.dot} `).replace(/_/g, ` ${w.underscore} `).replace(/-/g, ` ${w.dash} `)} ${w.at} ${hostWords(host, w)}`);
}

/** "20%" → "20 percent" (or the language's wording). */
export function formatPercent(text, language = 'en') {
  const w = WORDS[langOf(language)] || WORDS.en;
  return String(text).replace(/(\d+(?:[.,]\d+)?)\s?%/g, (_m, n) => `${n} ${w.percent}`);
}

/** An ISO date "2026-03-14" in the language's long form ("March 14, 2026"). Other date shapes are left as written (day/month order is ambiguous). */
export function formatDates(text, language = 'en') {
  return String(text).replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m, y, mo, d) => {
    const t = Date.UTC(Number(y), Number(mo) - 1, Number(d));
    const dt = new Date(t);
    if (Number.isNaN(t) || dt.getUTCMonth() !== Number(mo) - 1 || dt.getUTCDate() !== Number(d)) return m;
    try { return new Intl.DateTimeFormat(langOf(language) || 'en', { dateStyle: 'long', timeZone: 'UTC' }).format(dt); } catch { return m; }
  });
}

/** "code SAVE20" → "code S A V E 20": a promo code is read character by character (English also says digits as words). */
export function formatCodes(text, language = 'en') {
  const en = langOf(language) === 'en';
  return String(text).replace(/\b((?:promo |coupon |voucher |discount )?code|coupon|voucher)\s+([A-Z0-9][A-Z0-9-]{2,})\b/g, (_m, word, code) => {
    if (!/[0-9]/.test(code) && !/^[A-Z-]+$/.test(code)) return _m;
    const chars = code.replace(/-/g, ' ').split('').map((c) => (c === ' ' ? ',' : en && /\d/.test(c) ? DIGIT[Number(c)] : c));
    return `${word} ${chars.join(' ').replace(/ , /g, ', ')}`;
  });
}

/** "Name = how to say it" lines (also "Name: say" and "Name -> say"), into [[name, say]]. */
export function parsePronunciations(text) {
  return String(text ?? '').split(/\r?\n/).map((l) => l.match(/^\s*(.+?)\s*(?:=|->|→|:)\s*(.+?)\s*$/)).filter(Boolean).map((m) => [m[1], m[2]]);
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function applyPronunciations(text, pairs) {
  let out = String(text);
  for (const [from, say] of pairs) {
    if (!from) continue;
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(from)}(?![\\p{L}\\p{N}])`, 'giu'), () => say);
  }
  return out;
}

/**
 * The text a voice reads: pronunciation overrides first (they may name a URL or a price), then URL, phone and currency wording.
 * Formatting is English wording, so it only runs for English; pronunciation overrides run for every language.
 * @param {string} written
 * @param {{ pronunciations?: Array<[string,string]>, language?: string }} [o]
 */
export function toSpoken(written, { pronunciations = [], language = 'en' } = {}) {
  let out = applyPronunciations(String(written ?? ''), pronunciations);
  const lang = langOf(language);
  if (WORDS[lang]) out = formatCodes(formatDates(formatPercent(formatUrls(formatEmails(out, lang), lang), lang), lang), lang);
  if (lang === 'en') out = formatCurrency(formatPhones(out));
  return out.replace(/\s{2,}/g, ' ').trim();
}

// ---- sentences ----------------------------------------------------------------------------------------------------------------

/** Sentences with their positions in the text. A {{token}} or a decimal point never ends a sentence. */
export function splitSentences(text) {
  const s = String(text ?? '');
  const out = [];
  let from = 0;
  const flush = (to) => {
    const raw = s.slice(from, to);
    const t = raw.trim();
    if (t) { const start = from + raw.indexOf(t); out.push({ text: t, start, end: start + t.length }); }
    from = to;
  };
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{' && s[i + 1] === '{') { const close = s.indexOf('}}', i); if (close > 0) { i = close + 1; continue; } }
    const c = s[i];
    const cjk = /[。！？]/.test(c);
    if (!cjk && !/[.!?]/.test(c)) continue;
    let j = i;
    while (j + 1 < s.length && /[.!?。！？"”')]/.test(s[j + 1])) j++;
    if (cjk || j + 1 >= s.length || /\s/.test(s[j + 1])) { flush(j + 1); i = j; }
  }
  flush(s.length);
  return out;
}

export function replaceSentence(text, index, replacement) {
  const list = splitSentences(text);
  if (!list[index]) return String(text ?? '');
  return `${String(text).slice(0, list[index].start)}${String(replacement).trim()}${String(text).slice(list[index].end)}`;
}

// ---- version history and comparison -------------------------------------------------------------------------------------------------

/** @returns {{ versions: Array<{id:number,label:string,at:number,snapshot:any}>, next:number }} */
export const createHistory = () => ({ versions: [], next: 1 });

/** Adds a version unless it is identical to the newest one. Keeps the last 30. */
export function pushVersion(history, snapshot, label = 'Edit', at = Date.now()) {
  const json = JSON.stringify(snapshot);
  const last = history.versions[history.versions.length - 1];
  if (last && JSON.stringify(last.snapshot) === json) return last;
  const v = { id: history.next++, label, at, snapshot: JSON.parse(json) };
  history.versions.push(v);
  if (history.versions.length > 30) history.versions.shift();
  return v;
}
export const versionById = (history, id) => history.versions.find((v) => v.id === Number(id)) || null;

/** Word-level difference: [{ op: 'same'|'add'|'del', text }] (LCS), for showing what changed between two versions. */
export function diffWords(a, b) {
  const x = String(a ?? '').split(/\s+/).filter(Boolean);
  const y = String(b ?? '').split(/\s+/).filter(Boolean);
  const n = x.length, m = y.length;
  const t = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = x[i] === y[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  const push = (op, text) => { const l = out[out.length - 1]; if (l && l.op === op) l.text += ` ${text}`; else out.push({ op, text }); };
  while (i < n && j < m) {
    if (x[i] === y[j]) { push('same', x[i]); i++; j++; } else if (t[i + 1][j] >= t[i][j + 1]) push('del', x[i++]); else push('add', y[j++]);
  }
  while (i < n) push('del', x[i++]);
  while (j < m) push('add', y[j++]);
  return out;
}

// ---- token autocomplete ----------------------------------------------------------------------------------------------------------

/**
 * While typing "{{fi" with the caret after it: the tokens that start with (or contain) "fi". Null when the caret is not inside a
 * "{{" that is still open. `range` is what to replace with "{{key}}".
 * @param {string} text @param {number} caret @param {Array<[string,string]>} tokens [key, label]
 */
export function tokenSuggestions(text, caret, tokens, limit = 6) {
  const before = String(text ?? '').slice(0, caret);
  const open = before.lastIndexOf('{{');
  if (open < 0 || before.indexOf('}}', open) >= 0) return null;
  const typed = before.slice(open + 2).trim().toLowerCase();
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const q = norm(typed);
  const rest = String(text).slice(caret);
  const closes = /^[^{}]*\}\}/.exec(rest);
  const matches = (tokens || []).filter(([k, l]) => !q || norm(k).startsWith(q) || norm(l).includes(q) || norm(k).includes(q))
    .sort((a, b) => Number(!norm(a[0]).startsWith(q)) - Number(!norm(b[0]).startsWith(q))).slice(0, limit);
  return matches.length ? { range: [open, caret + (closes ? closes[0].length : 0)], matches } : null;
}
export function applyTokenSuggestion(text, range, key) {
  return { text: `${text.slice(0, range[0])}{{${key}}}${text.slice(range[1])}`, caret: range[0] + key.length + 4 };
}

// ---- untrusted text (copied from a website) -------------------------------------------------------------------------------------------

/**
 * Text a website published is DATA. Before it can appear in a script it is reduced to plain words: tags, scripts, control and
 * zero-width characters, "{{token}}" syntax and URLs-with-credentials are removed, whitespace is collapsed and the length capped.
 * It is also always HTML-escaped when shown. Nothing here (or anywhere) treats it as an instruction.
 */
export function sanitizeUntrusted(text, max = 160) {
  let s = String(text ?? '');
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ');
  s = s.replace(/&(?:lt|gt|amp|quot|#39|nbsp);/g, ' ');
  // eslint-disable-next-line no-control-regex
  s = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g, ' ');
  s = s.replace(/\{\{[\s\S]*?\}\}/g, ' ').replace(/[{}]/g, ' ');
  s = s.replace(/\bhttps?:\/\/[^\s/@]+:[^\s/@]+@\S+/gi, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length > max) { const cut = s.slice(0, max); s = `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 20)).trim()}`; }
  return s;
}
