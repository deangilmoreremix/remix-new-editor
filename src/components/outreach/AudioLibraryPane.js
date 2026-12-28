// src/components/outreach/AudioLibraryPane.js
//
// The music and sound-effect browser inside the editor's Audio tool. Loaded only when it is opened (dynamic import from AudioControls.js),
// so the search, import and generator code is not part of the studio's first load. It is the studio's one audio picker: free libraries
// (Openverse, Wikimedia Commons), sounds generated in the browser, and the customer's own files, all ending in the same recipe fields
// (edit.audio.music / edit.audio.sfx) that the preview and the export already play.
//
// mountAudioLibrary(box, { o, ui, mode }) → { destroy() }.   o = the editor tools' option object, ui = its small DOM helpers,
// mode = 'music' | 'sfx' | 'replace' (replace the background music).
import { searchAudio, TABS, CATEGORY_CHIPS, LENGTHS, PROVIDERS, AudioSearchError } from '../../lib/outreach/audio/audioSearch.js';
import { importAudio, AudioImportError } from '../../lib/outreach/audio/audioImport.js';
import { licenseRecord, uploadedLicense } from '../../lib/outreach/audio/audioLicense.js';
import { newSfx, MAX_SFX } from '../../lib/outreach/audio/audioMix.js';

// Kept across re-draws of the Audio tool (every change redraws it), so the search you were on is still there after you add something.
// `S.busyId` is kept here too: an add in progress outlives the pane that started it (the tool redraws), and the new pane must not start a second one.
const S = { status: '', tab: 'music', provider: 'openverse', query: '', chip: '', length: 'any', allowSA: false, seed: 1, busyId: '' };
const DEBOUNCE_MS = 350;
const TAB_LIST = [['music', 'Background music'], ['sfx', 'Sound effects'], ['ambient', 'Ambient'], ['generated', 'Generated (free, original)'], ['uploaded', 'My files']];
const fmtLen = (s) => (s > 0 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');

export function mountAudioLibrary(box, { o, ui, mode = 'music', fresh = true }) {
  const { el, btn, note } = ui;
  // The mode picks the tab when the picker is OPENED; later redraws keep the tab the customer chose (Generated, My files, ...).
  if (fresh) { if (mode === 'sfx') S.tab = 'sfx'; else if (mode === 'replace' || mode === 'music') { if (S.tab === 'sfx') S.tab = 'music'; } }
  let results = { items: [], hasMore: false, hidden: 0, loading: false, error: '', page: 1 };
  let searchCtl = null; let importCtl = null; let timer = null; let destroyed = false;
  let status = S.status; S.status = '';
  let previewSeq = 0; // each preview start takes a number; stopping or leaving invalidates it, so a slow start cannot play or leak a URL afterwards
  const audio = new Audio(); audio.preload = 'none';
  let playingId = ''; let objectUrl = '';
  const stopAudio = () => { previewSeq += 1; audio.pause(); audio.removeAttribute('src'); audio.load?.(); if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = ''; } playingId = ''; };
  audio.addEventListener('ended', () => { stopAudio(); paintList(); }); // a finished preview gives its object URL back at once
  audio.addEventListener('error', () => { if (!audio.getAttribute('src')) return; playingId = ''; status = 'That preview could not be played. Try another result.'; paintList(); });

  const wrap = el('div', 'flex flex-col gap-3 rounded-lg border border-white/10 bg-white/[0.02] p-3');
  wrap.setAttribute('data-audio-library', '');
  const tabsRow = el('div', 'flex flex-wrap gap-1'); tabsRow.setAttribute('role', 'tablist'); tabsRow.setAttribute('aria-label', 'Audio library');
  const filters = el('div', 'flex flex-col gap-2');
  const statusEl = el('p', 'text-[11px] text-white/60'); statusEl.setAttribute('role', 'status'); statusEl.setAttribute('aria-live', 'polite');
  const list = el('div', 'flex max-h-72 flex-col gap-2 overflow-y-auto');
  list.setAttribute('data-audio-results', ''); list.setAttribute('role', 'tabpanel'); list.id = 'audio-library-panel'; list.tabIndex = -1;
  wrap.append(tabsRow, filters, statusEl, list);
  box.replaceChildren(wrap);

  const setStatus = (t) => { status = t; S.status = t; statusEl.textContent = t; };

  function paintTabs() {
    const select = (k, focus) => { S.tab = k; S.chip = ''; stopAudio(); paintAll(); if (focus) tabsRow.querySelector(`[data-audio-tab="${k}"]`)?.focus(); if (isSearchTab()) runSearch(); };
    tabsRow.replaceChildren(...TAB_LIST.map(([k, label], i) => {
      const b = btn(label, { selected: S.tab === k }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(S.tab === k)); b.setAttribute('data-audio-tab', k);
      b.id = `audio-library-tab-${k}`; b.setAttribute('aria-controls', 'audio-library-panel'); b.tabIndex = S.tab === k ? 0 : -1; // one tab stop; the arrow keys move between tabs
      b.addEventListener('click', () => select(k, false));
      b.addEventListener('keydown', (ev) => {
        const to = ev.key === 'ArrowRight' ? (i + 1) % TAB_LIST.length : ev.key === 'ArrowLeft' ? (i + TAB_LIST.length - 1) % TAB_LIST.length : ev.key === 'Home' ? 0 : ev.key === 'End' ? TAB_LIST.length - 1 : -1;
        if (to < 0) return;
        ev.preventDefault(); select(TAB_LIST[to][0], true);
      });
      return b;
    }));
    list.setAttribute('aria-labelledby', `audio-library-tab-${S.tab}`);
  }
  const isSearchTab = () => !!TABS[S.tab];

  function paintFilters() {
    filters.replaceChildren();
    if (!isSearchTab()) return;
    const prov = el('div', 'flex flex-wrap items-center gap-2 text-xs');
    prov.append(el('span', 'w-20 text-white/55', 'Source'));
    Object.entries(PROVIDERS).filter(([, p]) => p.enabled).forEach(([id, p]) => {
      const b = btn(p.label, { selected: S.provider === id }); b.setAttribute('data-audio-provider', id);
      b.addEventListener('click', () => { S.provider = id; paintAll(); runSearch(); }); prov.appendChild(b);
    });
    const form = el('form', 'flex gap-2');
    const q = el('input', 'min-w-0 flex-1 rounded-lg border border-white/10 bg-transparent px-2 py-1 text-xs text-white/85');
    Object.assign(q, { type: 'search', value: S.query, placeholder: `Search ${TABS[S.tab].label.toLowerCase()}`, ariaLabel: 'Search audio' }); q.setAttribute('aria-label', 'Search audio'); q.setAttribute('data-audio-query', '');
    q.addEventListener('input', () => { S.query = q.value; clearTimeout(timer); timer = setTimeout(runSearch, DEBOUNCE_MS); });
    form.addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(timer); S.query = q.value; runSearch(); });
    const go = btn('Search'); go.type = 'submit'; // the shared button helper makes plain buttons; this one submits the form
    form.append(q, go);
    const chips = el('div', 'flex flex-wrap items-center gap-1');
    (CATEGORY_CHIPS[S.tab] || []).forEach(([word, label]) => {
      const b = btn(label, { selected: S.chip === word }); b.setAttribute('data-audio-chip', word);
      b.addEventListener('click', () => { S.chip = S.chip === word ? '' : word; paintFilters(); runSearch(); }); chips.appendChild(b);
    });
    const more = el('div', 'flex flex-wrap items-center gap-3 text-xs text-white/65');
    const len = el('select', 'rounded-lg border border-white/10 bg-[#111] px-2 py-1 text-xs text-white/85'); len.setAttribute('aria-label', 'Length'); len.setAttribute('data-audio-length', '');
    LENGTHS.forEach(([k, l]) => { const op = el('option', '', l); op.value = k; len.appendChild(op); }); len.value = S.length;
    len.addEventListener('change', () => { S.length = len.value; runSearch(); });
    const sa = el('label', 'flex items-center gap-2'); const cb = el('input', 'accent-[#d9ff00]'); cb.type = 'checkbox'; cb.checked = S.allowSA; cb.setAttribute('data-audio-sharealike', '');
    cb.addEventListener('change', () => { S.allowSA = cb.checked; runSearch(); });
    sa.append(cb, el('span', '', 'Also show CC BY-SA (share-alike conditions)'));
    more.append(len, sa);
    filters.append(prov, form, chips, more, note('Shown: CC0, public domain and CC BY (credit kept for you). Non-commercial and no-derivatives files are never shown.'));
  }

  async function runSearch(page = 1) {
    if (!isSearchTab() || destroyed) return;
    searchCtl?.abort(); searchCtl = new AbortController();
    const ctl = searchCtl;
    results = { ...(page > 1 ? results : { items: [], hidden: 0, unsupported: 0, tooLong: 0 }), loading: true, error: '', page }; paintList();
    try {
      const r = await searchAudio(S.provider, { tab: S.tab, query: S.query, chip: S.chip, length: S.length, allowShareAlike: S.allowSA, page, signal: ctl.signal });
      if (ctl.signal.aborted) return;
      const more = page > 1; // the counts add up across "Show more" instead of showing the last page's alone
      results = { items: more ? [...results.items, ...r.items] : r.items, hasMore: r.hasMore, hidden: (more ? results.hidden : 0) + r.hidden, unsupported: (more ? results.unsupported || 0 : 0) + (r.unsupported || 0), tooLong: (more ? results.tooLong || 0 : 0) + (r.tooLong || 0), loading: false, error: '', page };
    } catch (e) {
      if (e?.name === 'AbortError') return;
      results = { items: page > 1 ? results.items : [], hasMore: false, hidden: page > 1 ? results.hidden : 0, unsupported: page > 1 ? results.unsupported : 0, tooLong: page > 1 ? results.tooLong : 0, loading: false, error: e instanceof AudioSearchError ? e.message : 'The search failed. Try again.', page };
    }
    paintList();
  }

  function row(item, actions) {
    const r = el('div', 'flex flex-col gap-1 rounded-lg border border-white/[0.08] p-2 text-xs'); r.setAttribute('data-audio-item', item.id);
    const top = el('div', 'flex flex-wrap items-center gap-2');
    top.append(el('span', 'min-w-0 flex-1 truncate font-bold text-white/85', item.name), el('span', 'text-white/50', fmtLen(item.duration)));
    actions.forEach((a) => top.appendChild(a));
    r.appendChild(top);
    if (item.license) {
      const l = item.license; const by = item.creator ? `by ${item.creator}` : '';
      const line = el('div', 'flex flex-wrap items-center gap-x-2 text-[11px] text-white/50');
      line.append(el('span', '', [by, l.label, item.provider === 'openverse' ? `Openverse${item.origin ? ` / ${item.origin}` : ''}` : item.provider === 'wikimedia' ? 'Wikimedia Commons' : ''].filter(Boolean).join(' · ')));
      if (/^https:/.test(l.url || '')) { const a = el('a', 'underline', 'licence'); a.href = l.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; line.appendChild(a); }
      if (/^https:/.test(item.landingUrl || '')) { const a = el('a', 'underline', 'source'); a.href = item.landingUrl; a.target = '_blank'; a.rel = 'noopener noreferrer'; line.appendChild(a); }
      r.appendChild(line);
    }
    return r;
  }

  const playBtn = (id, startFn) => {
    const b = btn(playingId === id ? 'Pause' : 'Play'); b.setAttribute('data-audio-play', id);
    b.addEventListener('click', async () => {
      if (playingId === id) { stopAudio(); paintList(); return; }
      stopAudio(); setStatus('');
      const mine = previewSeq; // stopAudio() above took a number; a later stop or a newer Play makes this one stale
      try { await startFn(() => mine === previewSeq && !destroyed); if (mine !== previewSeq || destroyed) { if (mine === previewSeq) stopAudio(); return; } playingId = id; } catch { if (mine !== previewSeq) return; setStatus('That preview could not be played. Try another result.'); }
      paintList();
    });
    return b;
  };
  const addBtn = (label, id, fn) => {
    const b = btn(S.busyId === id ? 'Copying…' : label, { primary: true }); b.setAttribute('data-audio-add', id); b.disabled = !!S.busyId;
    b.addEventListener('click', fn); return b;
  };

  // The search results: each one streams only when played; nothing is copied until Add.
  function searchRow(item) {
    const target = S.tab === 'sfx' ? 'sfx' : 'music';
    const full = target === 'sfx' && (o.edit.audio.sfx || []).length >= MAX_SFX;
    const play = playBtn(item.id, async (live) => { audio.src = item.src; await audio.play(); if (!live()) audio.pause(); });
    const add = addBtn(mode === 'replace' && target === 'music' ? 'Use instead' : 'Add', item.id, () => insertFound(item, target)); add.disabled = add.disabled || full;
    return row(item, [play, add]);
  }

  function paintList() {
    if (destroyed) return;
    statusEl.textContent = status;
    list.replaceChildren();
    if (S.tab === 'generated') return paintGenerated();
    if (S.tab === 'uploaded') return paintUploaded();
    if (results.loading && !results.items.length) { list.appendChild(note('Searching…')); return; }
    if (results.error) { list.appendChild(el('p', 'text-xs text-amber-300', results.error)); }
    else if (!results.items.length) list.appendChild(note(results.hidden ? `Nothing usable here: ${results.hidden} result${results.hidden === 1 ? '' : 's'} left out because of their licence.` : results.tooLong ? `Nothing in that length: ${results.tooLong} result${results.tooLong === 1 ? ' is' : 's are'} shorter or longer. Try another length.` : 'Nothing found. Try another word.'));
    results.items.forEach((it) => list.appendChild(searchRow(it)));
    if (results.items.length && results.hidden) list.appendChild(note(`${results.hidden} more result${results.hidden === 1 ? ' was' : 's were'} left out because of their licence.`));
    if (results.items.length && results.tooLong) list.appendChild(note(`${results.tooLong} more result${results.tooLong === 1 ? ' is' : 's are'} outside the chosen length.`));
    if (results.hasMore) { const m = btn(results.loading ? 'Loading…' : 'Show more'); m.setAttribute('data-audio-more', ''); m.disabled = results.loading; m.addEventListener('click', () => runSearch(results.page + 1)); list.appendChild(m); }
    if (S.busyId) { const c = btn('Cancel'); c.setAttribute('data-audio-cancel', ''); c.addEventListener('click', () => importCtl?.abort()); list.prepend(c); }
  }

  // ---------------------------------------------------------------- generated sounds (original, made here)
  async function paintGenerated() {
    const gen = await import('../../lib/outreach/audio/soundGen.js');
    if (destroyed || S.tab !== 'generated') return;
    list.replaceChildren();
    const seedRow = el('div', 'flex flex-wrap items-center gap-2 text-xs text-white/60');
    const again = btn('New variation'); again.setAttribute('data-audio-variation', ''); again.addEventListener('click', () => { S.seed += 1; paintGenerated(); });
    seedRow.append(el('span', '', `Variation ${S.seed}`), again, el('span', '', 'Original sounds made in your browser: free, no credit needed.'));
    list.appendChild(seedRow);
    const section = (title, kind, presets) => {
      list.appendChild(el('div', 'pt-1 text-[11px] font-bold uppercase tracking-wide text-white/45', title));
      presets.forEach((p) => {
        const id = `gen-${kind}-${p.id}-${S.seed}`;
        const item = { id, name: p.label, duration: kind === 'music' ? p.seconds : 0, license: null };
        const play = playBtn(id, async (live) => {
          const g = gen.generate(kind, p.id, { seed: S.seed }); const { encodeWav } = await import('../../cinegen/lib/local-ai/wav');
          if (!live()) return; // stopped or replaced while the encoder loaded: no URL is made, so none can leak
          objectUrl = URL.createObjectURL(encodeWav(g.samples, g.sampleRate)); audio.src = objectUrl; await audio.play();
        });
        const add = addBtn('Add', id, () => insertGenerated(gen, kind, p));
        add.disabled = add.disabled || (kind === 'sfx' && (o.edit.audio.sfx || []).length >= MAX_SFX);
        const r = row(item, [play, add]); r.appendChild(el('div', 'text-[11px] text-white/50', `${p.category}${p.loop ? ' · loops seamlessly' : ''}`)); list.appendChild(r);
      });
    };
    section('Sound effects', 'sfx', gen.SFX_PRESETS);
    section('Music and stingers', 'music', gen.MUSIC_PRESETS);
  }

  // ---------------------------------------------------------------- the customer's own files
  function paintUploaded() {
    const mk = (label, kind) => {
      const f = el('input'); f.type = 'file'; f.accept = 'audio/*'; f.hidden = true; f.setAttribute(kind === 'music' ? 'data-audio-own-music' : 'data-audio-own-sfx', '');
      const b = btn(label); b.addEventListener('click', () => f.click()); if (kind === 'sfx' && sfxFull()) { b.disabled = true; b.title = `Up to ${MAX_SFX} sound effects`; } if (S.busyId) b.disabled = true;
      f.addEventListener('change', async () => { const file = f.files?.[0]; f.value = ''; if (file) await insertOwn(file, kind); });
      const w = el('span', 'inline-flex'); w.append(b, f); return w;
    };
    list.append(note('Files you add yourself. You confirm you have the rights to use them in your videos.'), mk('Add my own music', 'music'), mk('Add my own sound effect', 'sfx'));
  }

  // ---------------------------------------------------------------- putting a sound into the recipe
  const musicDefaults = (extra) => ({ volume: 0.35, at: 0, trimIn: 0, fadeIn: 1, fadeOut: 1.5, muted: false, ...extra });
  const setMusic = (m) => o.update((e) => { e.audio.music = m; if (!e.audio.duck) e.audio.duck = { on: true, amount: 0.35 }; });
  const addSfx = (fx) => o.update((e) => { e.audio.sfx = [...(e.audio.sfx || []), fx]; });

  const playhead = () => Math.max(0, o.now() || 0); // read when Add is pressed, not when the copy finishes
  const sfxFull = () => (o.edit.audio.sfx || []).length >= MAX_SFX;

  async function insertFound(item, target) {
    const at = playhead();
    stopAudio(); importCtl = new AbortController(); S.busyId = item.id; setStatus('Copying the file to your account…'); paintList();
    try {
      const got = await importAudio(item, { upload: (f) => o.actions.upload(f), duration: (f) => o.actions.mediaDuration(f), signal: importCtl.signal, onRetry: (n) => setStatus(`The download failed. Trying again (${n})…`) });
      const license = licenseRecord(item);
      if (target === 'sfx') addSfx(newSfx({ src: got.src, name: item.name.slice(0, 60), at, duration: got.duration, license }));
      else setMusic({ ...musicDefaults({ src: got.src, name: item.name.slice(0, 80), duration: got.duration, loop: got.duration > 0 && got.duration < (o.seconds || 0) - 0.5 }), license });
      S.busyId = ''; setStatus(`Added “${item.name}”.`);
    } catch (e) {
      S.busyId = '';
      setStatus(e?.name === 'AbortError' ? 'Stopped. Nothing was added.' : e instanceof AudioImportError ? `${e.message} Try another result.` : 'That file could not be added. Try another result.');
    }
    paintList();
  }

  async function insertGenerated(gen, kind, p) {
    const at = playhead();
    stopAudio(); S.busyId = `gen-${kind}-${p.id}-${S.seed}`; setStatus('Making the sound…'); paintList();
    try {
      const made = await gen.generatedFile(kind, p.id, { seed: S.seed });
      const src = await o.actions.upload(made.file);
      if (!src) throw new Error('upload');
      const license = gen.generatedLicense(made);
      if (kind === 'sfx') addSfx(newSfx({ src, name: made.name, at, duration: made.duration, license }));
      else setMusic({ ...musicDefaults({ src, name: made.name, duration: made.duration, loop: made.loop, fadeIn: made.loop ? 1 : 0, fadeOut: made.loop ? 1.5 : 0, volume: p.id === 'stinger' ? 0.8 : 0.35 }), license });
      S.busyId = ''; setStatus(`Added “${made.name}”.`);
    } catch { S.busyId = ''; setStatus('That sound could not be added. Try again.'); }
    paintList();
  }

  async function insertOwn(file, kind) {
    const at = playhead();
    if (kind === 'sfx' && sfxFull()) { setStatus(`You can add up to ${MAX_SFX} sound effects. Remove one first.`); paintList(); return; }
    S.busyId = 'own'; setStatus('Saving your file…'); paintList();
    try {
      const [src, duration] = await Promise.all([o.actions.upload(file), o.actions.mediaDuration(file)]);
      if (!src) throw new Error('upload');
      const name = file.name.replace(/\.[^.]+$/, '').slice(0, 60); const license = uploadedLicense(name);
      if (kind === 'sfx') { if (sfxFull()) throw new Error('full'); addSfx(newSfx({ src, name, at, duration, license })); }
      else setMusic({ ...musicDefaults({ src, name, duration, loop: duration > 0 && duration < (o.seconds || 0) - 0.5 }), license });
      S.busyId = ''; setStatus(`Added “${name}”.`);
    } catch { S.busyId = ''; setStatus('Your file could not be added. Try again.'); }
    paintList();
  }

  function paintAll() { paintTabs(); paintFilters(); paintList(); }
  paintAll();
  if (isSearchTab()) runSearch();
  // The tool redraws on every change and when another tab is opened: a pane that is no longer on the page stops its sound and requests.
  const watch = setInterval(() => { if (!box.isConnected) api.destroy(); }, 1000);

  const api = {
    destroy() {
      if (destroyed) return;
      clearInterval(watch); destroyed = true; clearTimeout(timer); searchCtl?.abort(); importCtl?.abort(); stopAudio(); box.replaceChildren();
    },
  };
  return api;
}
