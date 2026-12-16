/**
 * Translation memory and business glossary for Smart Speech (stored on this device, never uploaded).
 *   - memory: a line already translated (and gated) for a pair is reused as it is. A person's corrected wording replaces it.
 *     A remembered line is only reused when every protected word of the source (tokens, links, brand names) is in it.
 *   - glossary: "term = how it is written in <language>" lines. The term is protected from the translator and the wanted wording is
 *     put in its place afterwards, so "Free estimate" always becomes "Presupuesto gratis" in Spanish.
 */
const MEM_KEY = 'remix.smartSpeech.tm.v1';
const GLOSS_KEY = 'remix.smartSpeech.glossary.v1';
const MAX_ENTRIES = 400;

const read = (storage, key, fallback) => { try { const v = JSON.parse(storage?.getItem(key) || 'null'); return v ?? fallback; } catch { return fallback; } };
const write = (storage, key, value) => { try { storage?.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
const norm = (t) => String(t ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
const keyOf = (from, to, text) => `${from}>${to}|${norm(text)}`;

/** @returns {{ text: string, edited: boolean, at: number } | null} */
export function memoryLookup(from, to, text, storage = globalThis.localStorage) {
  const m = read(storage, MEM_KEY, {});
  return m[keyOf(from, to, text)] || null;
}
export function memoryStore(from, to, source, translated, { edited = false, engine } = {}, storage = globalThis.localStorage) {
  const m = read(storage, MEM_KEY, {});
  m[keyOf(from, to, source)] = { text: String(translated ?? '').trim(), edited, ...(engine ? { engine } : {}), at: Date.now() };
  const keys = Object.keys(m);
  if (keys.length > MAX_ENTRIES) for (const k of keys.sort((a, b) => m[a].at - m[b].at).slice(0, keys.length - MAX_ENTRIES)) delete m[k];
  return write(storage, MEM_KEY, m);
}
export const memorySize = (storage = globalThis.localStorage) => Object.keys(read(storage, MEM_KEY, {})).length;
export const memoryClear = (storage = globalThis.localStorage) => write(storage, MEM_KEY, {});

/** "Free estimate = Presupuesto gratis" lines into [[term, wanted]]. A line with no "=" is ignored. */
export function parseGlossary(text) {
  return String(text ?? '').split(/\r?\n/).map((l) => l.match(/^\s*(.+?)\s*(?:=|->|→)\s*(.+?)\s*$/)).filter(Boolean).map((m) => [m[1], m[2]]).slice(0, 200);
}
/** The glossary text kept for one target language. */
export const getGlossaryText = (to, storage = globalThis.localStorage) => String(read(storage, GLOSS_KEY, {})[to] || '');
export function setGlossaryText(to, text, storage = globalThis.localStorage) {
  const g = read(storage, GLOSS_KEY, {});
  if (String(text ?? '').trim()) g[to] = String(text).slice(0, 4000); else delete g[to];
  return write(storage, GLOSS_KEY, g);
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Glossary entries that apply to `text`: each term is found whole-word and case-insensitively. `terms` are protected from the
 * translator; `finish` puts the wanted wording where the term was. A wanted wording that contains `{{` is dropped (it could
 * smuggle in a token).
 */
export function applyGlossaryPlan(text, entries) {
  const used = entries.filter(([term, want]) => term && want && !/\{\{|\}\}/.test(want) && new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(term)}(?![\\p{L}\\p{N}])`, 'iu').test(text));
  return {
    terms: used.map(([t]) => t),
    used,
    finish: (translated) => used.reduce((out, [term, want]) => out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(term)}(?![\\p{L}\\p{N}])`, 'giu'), () => want), String(translated)),
  };
}
