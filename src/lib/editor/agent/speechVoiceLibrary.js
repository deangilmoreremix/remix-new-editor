/**
 * The voice library inside the Smart Speech window (no separate window): search, filters, preview with your own text, A/B compare,
 * favorites, recently used, recommendations, and default voices per language and per project. Everything is read from the speech registry
 * (speechRegistry.js), and "Use" writes the chosen provider, voice and language into the window's draft, so the voice reaches Preview, Add to
 * timeline and the exported video exactly like a voice picked in the voice list.
 *
 * Saved in localStorage like "My voices" (smartSpeech.js SAVED_KEY): one JSON object under LIB_KEY.
 */
import {
  listVoices, languageList, languageName, providerLabel, modelStatus, voiceKey, parseVoiceKey, providerVoices, isFreeProvider, VOICE_STYLES, DOWNLOAD_STATES,
} from './speechRegistry.js';
import { sampleLine } from './speechSamples.js';

export const LIB_KEY = 'remix.smartSpeech.library.v1';
const RECENT_MAX = 12;

const read = (storage) => { try { const v = JSON.parse(storage?.getItem(LIB_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
export function loadLibrary(storage = globalThis.localStorage) {
  const v = read(storage);
  return { favorites: Array.isArray(v.favorites) ? v.favorites.filter((k) => parseVoiceKey(k)) : [], recent: Array.isArray(v.recent) ? v.recent.filter((r) => r && parseVoiceKey(r.key)) : [], defaults: { language: { ...(v.defaults?.language || {}) }, project: { ...(v.defaults?.project || {}) } } };
}
const save = (lib, storage = globalThis.localStorage) => { try { storage?.setItem(LIB_KEY, JSON.stringify(lib)); } catch { /* storage full or blocked */ } return lib; };

export function toggleFavorite(key, storage) {
  const lib = loadLibrary(storage);
  lib.favorites = lib.favorites.includes(key) ? lib.favorites.filter((k) => k !== key) : [key, ...lib.favorites];
  return save(lib, storage);
}
/** Remember a voice as used (most recent first, de-duplicated, capped). */
export function noteUsed(key, language, storage) {
  const lib = loadLibrary(storage);
  lib.recent = [{ key, language, at: Date.now() }, ...lib.recent.filter((r) => r.key !== key)].slice(0, RECENT_MAX);
  return save(lib, storage);
}
export function setLanguageDefault(language, key, storage) { const lib = loadLibrary(storage); if (key) lib.defaults.language[language] = key; else delete lib.defaults.language[language]; return save(lib, storage); }
export function setProjectDefault(projectId, key, storage) { const lib = loadLibrary(storage); if (key) lib.defaults.project[projectId] = key; else delete lib.defaults.project[projectId]; return save(lib, storage); }

/** The default voice for a language in a project: the project's own default first, else the language default. Only voices that still exist and are on. */
export function defaultVoiceFor({ language, projectId } = {}, storage) {
  const lib = loadLibrary(storage);
  const usable = (key) => { const p = parseVoiceKey(key); return !!p && listVoices({ provider: p.provider }).some((x) => x.id === p.voice && (!language || x.languages.includes(language))); };
  const pk = projectId ? lib.defaults.project[projectId] : null;
  if (pk && usable(pk)) return { key: pk, source: 'project' };
  const lk = language ? lib.defaults.language[language] : null;
  if (lk && usable(lk)) return { key: lk, source: 'language' };
  return null;
}

// ---- search and filters ------------------------------------------------------------------------------------------------------------------

const hay = (v) => `${v.name} ${v.desc} ${v.id} ${providerLabel(v.provider)} ${v.accent || ''} ${v.gender} ${v.characteristics.join(' ')} ${v.styles.join(' ')} ${v.languages.map(languageName).join(' ')} ${v.locale || ''}`.toLowerCase();

/** `en_GB`, `en-GB` and `en-gb` are one region, written `en-GB`. A voice with no region part (a bare `es`, or no locale) has no region code and never matches a region filter. */
export const regionCode = (loc) => { const [l, r] = String(loc || '').replace('_', '-').split('-'); return r ? `${l.toLowerCase()}-${r.toUpperCase()}` : ''; };

export function filterVoices(voices, f = {}, storage) {
  const q = String(f.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return voices.filter((v) => {
    if (q.length && !q.every((t) => hay(v).includes(t))) return false;
    if (f.language && !v.languages.includes(f.language)) return false;
    if (f.accent && v.accent !== f.accent) return false;
    if (f.locale && (!regionCode(v.locale) || regionCode(v.locale) !== regionCode(f.locale))) return false;
    if (f.provider && v.provider !== f.provider) return false;
    if (f.gender && v.gender !== f.gender) return false;
    if (f.characteristic && !v.characteristics.includes(f.characteristic)) return false;
    if (f.execution && v.execution !== f.execution) return false;
    if (f.style && !v.styles.includes(f.style)) return false;
    if (f.download && modelStatus(v.provider, v.id, storage).state !== f.download) return false;
    return true;
  });
}

/** The values each filter can take, from the voices that exist (so a filter never offers something nothing has). */
export function facets(voices) {
  const set = (fn) => [...new Set(voices.flatMap(fn).filter(Boolean))].sort();
  return {
    languages: languageList().filter((l) => voices.some((v) => v.languages.includes(l.code))),
    accents: set((v) => [v.accent]),
    locales: set((v) => [regionCode(v.locale)]), // region codes taken from the voice's own locale (Piper: en-GB, es-MX, pt-BR...); no accent quality is implied
    providers: [...new Set(voices.map((v) => v.provider))],
    genders: set((v) => [v.gender]),
    characteristics: set((v) => v.characteristics),
    styles: VOICE_STYLES.filter((s) => voices.some((v) => v.styles.includes(s))),
  };
}

// ---- recommendations ---------------------------------------------------------------------------------------------------------------------

const rankFree = (storage) => (a, b) => (isFreeProvider(b.provider) - isFreeProvider(a.provider)) || ((modelStatus(a.provider, a.id, storage).state === 'downloaded' ? 0 : 1) - (modelStatus(b.provider, b.id, storage).state === 'downloaded' ? 0 : 1)) || (a.modelMB - b.modelMB) || a.name.localeCompare(b.name);

/** Use cases, each a rule over what the engine really offers. A use case nothing can serve says so instead of showing something else. */
export const USE_CASES = [
  { id: 'sync', label: 'Captions and pictures that follow each word', why: 'These voices measure each word, phoneme and mouth shape themselves, so timing is exact.', match: (v) => v.provider === 'head' },
  { id: 'smallest', label: 'Quick English narration, smallest download', why: 'Free voices that run in the browser, smallest one-time download first.', match: (v) => v.execution === 'local' && v.languages.includes('en') },
  { id: 'other-language', label: 'A language other than English', why: 'Free voices for a non-English language. Pick the language in the filter to narrow it.', match: (v) => v.execution === 'local' && !(v.languages.length === 1 && v.languages[0] === 'en') },
  { id: 'accent', label: 'A regional accent', why: 'Voices that name an accent or region.', match: (v) => !!v.accent },
  ...VOICE_STYLES.map((s) => ({ id: `style:${s}`, label: `Style: ${s}`, why: `Only voices whose engine can produce a ${s.toLowerCase()} delivery (a delivery instruction or expressiveness control). Free in-browser voices have no style control, so none are listed here.`, match: (v) => v.styles.includes(s) })),
];

export function recommend(useCaseId, voices, { language, storage } = {}) {
  const uc = USE_CASES.find((u) => u.id === useCaseId);
  if (!uc) return { voices: [], why: '' };
  const list = voices.filter((v) => (!language || v.languages.includes(language)) && uc.match(v)).sort(rankFree(storage));
  return { voices: list, why: list.length ? uc.why : `No voice can do this${language ? ` in ${languageName(language)}` : ''}: ${uc.why}`, label: uc.label };
}

// ---- the window's panel ----------------------------------------------------------------------------------------------------------------------

/** The language a voice is used in: the filter's language when it speaks it, else the window's, else its own first. */
export function languageForVoice(v, filterLang, windowLang) {
  if (filterLang && v.languages.includes(filterLang)) return filterLang;
  if (windowLang && v.languages.includes(windowLang)) return windowLang;
  return v.languages[0];
}

const STATE_TEXT = { downloaded: 'Downloaded', 'not-downloaded': 'Needs download', 'not-needed': 'No download' };
export const newLibraryState = () => ({ tab: 'all', q: '', f: {}, text: '', a: null, b: null, useCase: 'sync', limit: 30, busy: null, note: '', showOff: false, playing: null });

/**
 * Markup for the voice library panel. `ctx` = { esc, ui, d, storage, projectId }. No state is kept here: everything is in ctx.ui.vl and the library storage.
 */
export function libraryHtml({ esc, ui, d, storage, projectId }) {
  const s = ui.vl;
  const lib = loadLibrary(storage);
  const all = listVoices({ includeDisabled: s.showOff });
  const fac = facets(all);
  const lang = s.f.language || d.language;
  let rows = all;
  let recNote = '';
  if (s.tab === 'favorites') rows = all.filter((v) => lib.favorites.includes(v.key));
  else if (s.tab === 'recent') rows = lib.recent.map((r) => all.find((v) => v.key === r.key)).filter(Boolean);
  else if (s.tab === 'recommended') { const r = recommend(s.useCase, all, { language: s.f.language, storage }); rows = r.voices; recNote = r.why; }
  rows = filterVoices(rows, { ...s.f, q: s.q }, storage);
  const shown = rows.slice(0, s.limit);
  const sel = (key, label, opts, cur) => `<label class="speech-vlib__f"><span>${esc(label)}</span><select data-vl-f="${key}"><option value="">Any</option>${opts.map(([v, t]) => `<option value="${esc(v)}"${cur === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  const nameOf = (key) => { const p = parseVoiceKey(key); const v = p && providerVoices(p.provider).find((x) => x.id === p.voice); return v ? `${v.name} (${providerLabel(v.provider)})` : '—'; };
  const defLang = lib.defaults.language[lang];
  const defProj = lib.defaults.project[projectId];
  const row = (v) => {
    const ms = modelStatus(v.provider, v.id, storage);
    const fav = lib.favorites.includes(v.key);
    const vlang = languageForVoice(v, s.f.language, d.language);
    const off = !!v.disabledReason;
    return `<li class="speech-vlib__row${off ? ' is-off' : ''}" data-vl-row="${esc(v.key)}">
      <div class="speech-vlib__main"><strong>${esc(v.name)}</strong> <em>${esc(providerLabel(v.provider))}</em>
        <span>${esc(v.languages.length > 3 ? `${v.languages.length} languages` : v.languages.map(languageName).join(', '))}${v.accent ? ` · ${esc(v.accent)}` : ''}${v.gender !== 'unknown' ? ` · ${esc(v.gender)}` : ''}${v.characteristics.length ? ` · ${esc(v.characteristics.slice(0, 3).join(', '))}` : ''}</span>
        <span data-vl-state="${esc(ms.state)}">${esc(v.execution === 'local' ? `Runs in your browser · ${STATE_TEXT[ms.state]} (${ms.sizeMB} MB)` : v.execution === 'worker' ? 'Your GPU worker · paid compute' : 'Cloud · your own key, paid')}${v.styles.length ? ` · styles: ${esc(v.styles.length > 4 ? `${v.styles.length} via delivery instruction` : v.styles.join(', '))}` : ''}${v.verified ? ' · checked by listening' : ''}</span>
        ${off ? `<span class="speech-vlib__off">Turned off: ${esc(v.disabledReason)}</span>` : ''}
      </div>
      <div class="speech-vlib__btns">
        <button type="button" class="speech-modal__ghost" data-vl-act="preview" data-key="${esc(v.key)}"${off || s.busy ? ' disabled' : ''}>${s.busy === v.key ? '…' : '▶ Preview'}</button>
        <button type="button" class="speech-modal__ghost" data-vl-act="fav" data-key="${esc(v.key)}" aria-pressed="${fav}" title="Favorite">${fav ? '★' : '☆'}</button>
        <button type="button" class="speech-modal__ghost" data-vl-act="slot-a" data-key="${esc(v.key)}"${off ? ' disabled' : ''} title="Compare: set as A">A</button>
        <button type="button" class="speech-modal__ghost" data-vl-act="slot-b" data-key="${esc(v.key)}"${off ? ' disabled' : ''} title="Compare: set as B">B</button>
        <button type="button" class="speech-modal__btn speech-modal__btn--primary" data-vl-act="use" data-key="${esc(v.key)}" data-lang="${esc(vlang)}"${off ? ' disabled' : ''}>Use</button>
      </div></li>`;
  };
  return `<div class="speech-vlib" data-vlib>
    <div class="speech-vlib__bar">
      <input type="text" data-vl="q" value="${esc(s.q)}" placeholder="Search voices: name, language, accent, style…" aria-label="Search voices"/>
      <div class="speech-modal__seg" role="tablist" aria-label="Voice lists">
        ${[['all', 'All'], ['favorites', `Favorites (${lib.favorites.length})`], ['recent', `Recently used (${lib.recent.length})`], ['recommended', 'Recommended']].map(([id, t]) => `<button type="button" role="tab" aria-selected="${s.tab === id}" class="speech-modal__seg-btn${s.tab === id ? ' is-on' : ''}" data-vl-tab="${id}">${esc(t)}</button>`).join('')}
      </div>
    </div>
    ${s.tab === 'recommended' ? `<label class="speech-vlib__f"><span>For</span><select data-vl="usecase">${USE_CASES.map((u) => `<option value="${esc(u.id)}"${s.useCase === u.id ? ' selected' : ''}>${esc(u.label)}</option>`).join('')}</select></label><p class="speech-modal__hint" data-vl-why>${esc(recNote)}</p>` : ''}
    <div class="speech-vlib__filters">
      ${sel('language', 'Language', fac.languages.map((l) => [l.code, `${l.name} (${l.code})`]), s.f.language)}
      ${sel('accent', 'Accent', fac.accents.map((a) => [a, a]), s.f.accent)}
      ${sel('locale', 'Region (en-GB, es-MX, pt-BR…)', fac.locales.map((c) => [c, `${c} · ${all.find((v) => regionCode(v.locale) === c)?.accent || ''}`]), s.f.locale)}
      ${sel('provider', 'Provider', fac.providers.map((p) => [p, providerLabel(p)]), s.f.provider)}
      ${sel('gender', 'Voice', fac.genders.map((g) => [g, g]), s.f.gender)}
      ${sel('characteristic', 'Character', fac.characteristics.map((c) => [c, c]), s.f.characteristic)}
      ${sel('execution', 'Where it runs', [['local', 'In your browser (free)'], ['worker', 'Your GPU worker (paid)'], ['cloud', 'Cloud (your key, paid)']], s.f.execution)}
      ${sel('download', 'Model', DOWNLOAD_STATES, s.f.download)}
      ${sel('style', 'Style it can produce', fac.styles.map((x) => [x, x]), s.f.style)}
    </div>
    <div class="speech-vlib__try">
      <label class="speech-vlib__f speech-vlib__f--wide"><span>Preview text <small>(leave empty for a sample line in ${esc(languageName(lang))})</small></span>
        <input type="text" data-vl="text" value="${esc(s.text)}" maxlength="200" placeholder="${esc(sampleLine(lang).text)}"/></label>
      <label class="speech-modal__check"><input type="checkbox" data-vl="showoff"${s.showOff ? ' checked' : ''}/> Show voices that were turned off</label>
    </div>
    <div class="speech-vlib__ab" data-vl-ab>
      <b>Compare</b>
      <span>A: <em data-vl-a>${esc(s.a ? nameOf(s.a) : 'choose with the A button')}</em></span>
      <span>B: <em data-vl-b>${esc(s.b ? nameOf(s.b) : 'choose with the B button')}</em></span>
      <button type="button" class="speech-modal__ghost" data-vl-act="play-a"${s.a && !s.busy ? '' : ' disabled'}>▶ A</button>
      <button type="button" class="speech-modal__ghost" data-vl-act="play-b"${s.b && !s.busy ? '' : ' disabled'}>▶ B</button>
      <button type="button" class="speech-modal__ghost" data-vl-act="play-ab"${s.a && s.b && !s.busy ? '' : ' disabled'}>▶ A then B</button>
      <button type="button" class="speech-modal__btn" data-vl-act="use-a"${s.a ? '' : ' disabled'}>Use A</button>
      <button type="button" class="speech-modal__btn" data-vl-act="use-b"${s.b ? '' : ' disabled'}>Use B</button>
    </div>
    <div class="speech-vlib__defaults" data-vl-defaults>
      <span>Current voice: <strong>${esc(nameOf(voiceKey(d.provider, d.voice)))}</strong> in ${esc(languageName(d.language))}</span>
      <button type="button" class="speech-modal__ghost" data-vl-act="def-lang">Make it the default for ${esc(languageName(d.language))}</button>
      <button type="button" class="speech-modal__ghost" data-vl-act="def-project">Make it the default for this project</button>
      <small>${defLang ? `${esc(languageName(lang))} default: ${esc(nameOf(defLang))}. ` : ''}${defProj ? `Project default: ${esc(nameOf(defProj))}.` : 'No project default yet.'}</small>
    </div>
    <p class="speech-modal__hint" role="status" data-vl-note>${esc(s.note || `${rows.length} voice${rows.length === 1 ? '' : 's'}${s.tab === 'all' ? ` of ${all.length}` : ''}. Voices for engines you cannot run here are still listed; Use tells you what is missing.`)}</p>
    ${shown.length ? `<ul class="speech-vlib__list">${shown.map(row).join('')}</ul>` : `<p class="speech-modal__empty">${s.tab === 'favorites' ? 'No favorites yet. Press ☆ on a voice.' : s.tab === 'recent' ? 'No voice used yet.' : 'No voice matches these filters.'}</p>`}
    ${s.lastUrl ? `<audio class="speech-vlib__audio" controls src="${esc(s.lastUrl)}" data-vl-audio></audio>` : ''}
    ${rows.length > shown.length ? `<button type="button" class="speech-modal__ghost" data-vl-act="more">Show ${Math.min(30, rows.length - shown.length)} more (${rows.length - shown.length} left)</button>` : ''}
  </div>`;
}

/**
 * Applies a click / input in the panel. `api` = { d, ui, storage, services, projectId, redraw, speak(request, text) -> {url}, play(url), use(provider, voice, language) }.
 * Returns true when the event belonged to the panel.
 */
export async function libraryEvent(e, api) {
  const { ui, d, storage } = api;
  const s = ui.vl;
  const t = e.target;
  if (e.type === 'input' && t.dataset?.vl === 'q') { s.q = t.value; s.limit = 30; api.redrawKeepFocus('q'); return true; }
  if (e.type === 'input' && t.dataset?.vl === 'text') { s.text = t.value; return true; }
  if (e.type === 'change') {
    if (t.dataset?.vlF) { s.f = { ...s.f, [t.dataset.vlF]: t.value }; if (!t.value) delete s.f[t.dataset.vlF]; s.limit = 30; api.redraw(); return true; }
    if (t.dataset?.vl === 'usecase') { s.useCase = t.value; s.limit = 30; api.redraw(); return true; }
    if (t.dataset?.vl === 'showoff') { s.showOff = !!t.checked; api.redraw(); return true; }
    return false;
  }
  if (e.type !== 'click') return false;
  const tab = t.closest('[data-vl-tab]')?.dataset.vlTab;
  if (tab) { s.tab = tab; s.limit = 30; api.redraw(); return true; }
  const btn = t.closest('[data-vl-act]');
  if (!btn) return false;
  const act = btn.dataset.vlAct;
  const key = btn.dataset.key;
  const resolve = (k) => { const p = parseVoiceKey(k); const v = p && providerVoices(p.provider).find((x) => x.id === p.voice); return v ? { v, lang: languageForVoice(v, s.f.language, d.language) } : null; };
  const textFor = (lang) => (String(s.text).trim() || sampleLine(lang).text);
  const preview = async (k) => {
    const r = resolve(k);
    if (!r) return null;
    const line = textFor(r.lang);
    s.busy = k; s.note = `Making a preview with ${r.v.name} (${providerLabel(r.v.provider)})…`; api.redraw();
    try {
      const out = await api.speak({ provider: r.v.provider, voice: r.v.id, language: r.lang, speed: 1, pitch: 0, instructions: '', pronunciation: '' }, line);
      s.note = `Playing ${r.v.name} (${providerLabel(r.v.provider)}, ${languageName(r.lang)}).`;
      return out;
    } catch (err) { s.note = err?.name === 'AbortError' ? 'Preview cancelled.' : (err?.message || 'The preview failed.'); return null; } finally { s.busy = null; api.redraw(); }
  };
  switch (act) {
    case 'more': s.limit += 30; api.redraw(); return true;
    case 'fav': toggleFavorite(key, storage); api.redraw(); return true;
    case 'slot-a': s.a = key; api.redraw(); return true;
    case 'slot-b': s.b = key; api.redraw(); return true;
    case 'preview': { const out = await preview(key); if (out?.url) await api.play(out.url); return true; }
    case 'play-a': { const out = await preview(s.a); if (out?.url) await api.play(out.url); return true; }
    case 'play-b': { const out = await preview(s.b); if (out?.url) await api.play(out.url); return true; }
    case 'play-ab': {
      const a = await preview(s.a); if (!a?.url) return true;
      s.note = `Playing A: ${nameOnly(s.a)}…`; api.redraw(); await api.play(a.url, { wait: true });
      const b = await preview(s.b); if (b?.url) { s.note = `Playing B: ${nameOnly(s.b)}…`; api.redraw(); await api.play(b.url); }
      return true;
    }
    case 'use': { const r = resolve(key); if (r) api.use(r.v.provider, r.v.id, btn.dataset.lang || r.lang); return true; }
    case 'use-a': case 'use-b': { const r = resolve(act === 'use-a' ? s.a : s.b); if (r) api.use(r.v.provider, r.v.id, r.lang); return true; }
    case 'def-lang': { setLanguageDefault(d.language, voiceKey(d.provider, d.voice), storage); s.note = `Saved: this voice is now the default for ${languageName(d.language)}.`; api.redraw(); return true; }
    case 'def-project': { setProjectDefault(api.projectId, voiceKey(d.provider, d.voice), storage); s.note = 'Saved: this voice is now the default for this project.'; api.redraw(); return true; }
    default: return false;
  }
}
const nameOnly = (key) => { const p = parseVoiceKey(key); const v = p && providerVoices(p.provider).find((x) => x.id === p.voice); return v ? v.name : ''; };
