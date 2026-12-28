/**
 * The Smart Speech pronunciation dictionary: what a word is WRITTEN as (captions, on-screen text, personalization data keep it) versus what
 * the voice is told to SAY. Only the text sent to the voice changes; the written form is never edited.
 *
 * Layers, lowest to highest priority (a higher layer wins for the same written word):
 *   builtin   respellings measured to help one engine (each carries its evidence)
 *   global    the person's entries for every project
 *   language  entries for one language
 *   provider  entries for one engine (and optionally one voice family, e.g. en_US)
 *   project   entries typed in the Smart Speech window for this line
 *   business  entries for one business name
 *   recipient entries for one recipient (names are the usual case)
 *
 * Engines here take SPELLING only. They have no phoneme or IPA input, so an entry written as /ipa/ is refused with that reason, never
 * silently dropped. A respelling that does not change the sound is not a fix; check it by listening or by recognition.
 */

export const LAYERS = ['builtin', 'global', 'language', 'provider', 'project', 'business', 'recipient'];

/**
 * Respellings that were measured. `evidence` says how. Piper's en_US voices say a sentence-initial "Schedule" (s+k cluster) so that Whisper-base
 * hears it in only 3 of 8 runs; "Shedule" (the same voice, sounds like "shed-jool") was heard in 7 of 8. See docs/evidence/smart-speech/pronunciation/.
 */
export const BUILTIN = [
  { written: 'schedule', spoken: 'shedule', layer: 'builtin', provider: 'piper', language: 'en', voicePrefix: 'en_US', evidence: 'docs/evidence/smart-speech/pronunciation/README.txt: Whisper-base heard "schedule" 3/8 as written, 7/8 respelled (en_US-lessac-medium, n=8)' },
];

const norm = (s) => String(s ?? '').trim().toLowerCase();
const base = (lang) => String(lang ?? '').toLowerCase().split(/[-_]/)[0];
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const KEY = 'remix.smartSpeech.pronunciations.v1';

/** "Nguyen = win" lines. A value written as /.../ is IPA, which these engines cannot take. */
export function parseEntries(text, base = {}) {
  const entries = []; const problems = [];
  String(text ?? '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const m = line.match(/^(.+?)\s*(?:=|->|→|,)\s*(.+)$/);
    if (!m) { problems.push({ line: i + 1, text: line, reason: 'Write one per line as: word = how it is said' }); return; }
    const written = m[1].trim(); const spoken = m[2].trim();
    if (/^\/.*\/$/.test(spoken) || /^\[.*\]$/.test(spoken)) { problems.push({ line: i + 1, text: line, reason: 'These voices take spelling, not IPA or phonemes. Write how it sounds in letters, for example "Nguyen = win".' }); return; }
    if (written.length > 80 || spoken.length > 120) { problems.push({ line: i + 1, text: line, reason: 'Too long.' }); return; }
    entries.push({ ...base, written, spoken });
  });
  return { entries, problems };
}

export const exportEntries = (entries) => JSON.stringify({ version: 1, entries: entries.map(({ written, spoken, layer, language, provider, voicePrefix, business, recipientId, projectId }) => ({ written, spoken, layer, language, provider, voicePrefix, business, recipientId, projectId })) }, null, 2);

export function importEntries(json) {
  let data; try { data = typeof json === 'string' ? JSON.parse(json) : json; } catch { return { entries: [], problems: [{ reason: 'That is not a pronunciation file.' }] }; }
  const list = Array.isArray(data?.entries) ? data.entries : Array.isArray(data) ? data : [];
  const entries = []; const problems = [];
  list.forEach((e, i) => {
    if (!e || typeof e.written !== 'string' || typeof e.spoken !== 'string' || !e.written.trim() || !e.spoken.trim()) { problems.push({ line: i + 1, reason: 'Needs a written word and how it is said.' }); return; }
    if (/^\/.*\/$/.test(e.spoken.trim())) { problems.push({ line: i + 1, text: e.written, reason: 'IPA is not supported by these voices.' }); return; }
    entries.push({ written: e.written.trim(), spoken: e.spoken.trim(), layer: LAYERS.includes(e.layer) && e.layer !== 'builtin' ? e.layer : 'global', language: e.language, provider: e.provider, voicePrefix: e.voicePrefix, business: e.business, recipientId: e.recipientId, projectId: e.projectId });
  });
  return { entries, problems };
}

/** Does this entry apply in this context? `ctx`: { provider, language, voice, projectId, businessName, recipientId, builtins } */
function applies(e, ctx) {
  if (e.layer === 'builtin' && ctx.builtins === false) return false;
  if (e.provider && e.provider !== ctx.provider) return false;
  if (e.language && base(e.language) !== base(ctx.language)) return false;
  if (e.voicePrefix && !String(ctx.voice ?? '').startsWith(e.voicePrefix)) return false;
  if (e.layer === 'project' && e.projectId && e.projectId !== ctx.projectId) return false;
  if (e.layer === 'business' && norm(e.business) !== norm(ctx.businessName)) return false;
  if (e.layer === 'recipient' && (!e.recipientId || e.recipientId !== ctx.recipientId)) return false;
  return true;
}

// A generic lowercase entry (schedule) keeps the capital of the word it replaces at the start of a sentence; an entry typed with its own capitals is used as typed.
const matchCase = (found, spoken, written) => (found && written === written.toLowerCase() && found[0] !== found[0].toLowerCase() && spoken ? spoken[0].toUpperCase() + spoken.slice(1) : spoken);

/**
 * @param {string} text  the written text (variables already filled in)
 * @param {object} ctx
 * @param {Array}  entries all stored entries (the built-ins are added here)
 * @returns {{ spoken: string, applied: Array<{ written: string, spoken: string, layer: string }> }}
 */
export function spokenFor(text, ctx = {}, entries = []) {
  const all = [...BUILTIN, ...entries].filter((e) => e?.written && e?.spoken && applies(e, ctx));
  // the highest layer wins for the same written word
  const win = new Map();
  for (const e of all) { const k = norm(e.written); const cur = win.get(k); if (!cur || LAYERS.indexOf(e.layer ?? 'global') >= LAYERS.indexOf(cur.layer ?? 'global')) win.set(k, e); }
  const list = [...win.values()].sort((a, b) => b.written.length - a.written.length);
  const src = String(text ?? '');
  if (!list.length) return { spoken: src, applied: [] };
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${list.map((e) => escapeRe(e.written.trim())).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  const by = new Map(list.map((e) => [norm(e.written), e]));
  const applied = [];
  const spoken = src.replace(re, (m) => { const e = by.get(norm(m)); if (!e) return m; const out = matchCase(m, e.spoken, e.written.trim()); applied.push({ written: m, spoken: out, layer: e.layer ?? 'global' }); return out; });
  return { spoken, applied };
}

/** Stored entries (global, language, provider, business, recipient and project entries the person saved). */
export function loadEntries(storage = globalThis.localStorage) {
  try { const v = JSON.parse(storage?.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function saveEntries(entries, storage = globalThis.localStorage) {
  try { storage?.setItem(KEY, JSON.stringify(entries.filter((e) => e.layer !== 'builtin'))); return true; } catch { return false; }
}

/**
 * Applies the dictionary to a text-to-speech request. The line's own "word = how said" lines are the project layer. Only `text` changes;
 * `pronunciation` is cleared so an engine that also reads it does not apply the same pairs twice. The result carries what was applied,
 * so the window can show it.
 */
export function withPronunciation(params, { entries = loadEntries(), context = {} } = {}) {
  if (params?.noDictionary) { const { noDictionary, ...rest } = params; return { params: { ...rest, pronunciation: '' }, applied: [] }; } // "hear it as written": text goes to the voice unchanged
  if (!params || typeof params.text !== 'string') return { params, applied: [] };
  const project = parseEntries(params.pronunciation, { layer: 'project' }).entries;
  const ctx = { provider: params.provider, language: params.language, voice: params.voice, recipientId: params.recipientId, businessName: params.businessName, projectId: params.projectId, ...context };
  const { spoken, applied } = spokenFor(params.text, ctx, [...entries, ...project]);
  return { params: { ...params, text: spoken, pronunciation: '', spokenFrom: params.text }, applied };
}
