// src/components/outreach/AudioControls.js
//
// The Audio tool's music, ducking and sound-effect controls, and the button that opens the library browser (AudioLibraryPane.js, loaded
// only then). Kept out of EditorTools.js, which passes in its small DOM helpers (`ui`), so this file has no import of it.
import { creditsFor, attributionSummary } from '../../lib/outreach/audio/audioLicense.js';

const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
let pickerMode = ''; // '' closed | 'music' | 'sfx' | 'replace' — kept across the tool's redraws (every change redraws it)
let paneHandle = null;
let pickerFresh = false; // true from the moment the picker is opened until its pane is first drawn: only then does the opened mode choose the tab
let soloStop = null; // stops the one sound being checked with Listen (only one plays at a time)

/** Close the browser (used when a project is closed, and by tests). */
export function closeAudioLibrary() { pickerMode = ''; pickerFresh = false; paneHandle?.destroy(); paneHandle = null; soloStop?.(); }

const pct = (v) => `${Math.round(v * 100)}%`;
const sec = (v) => `${v.toFixed(1)} s`;

function licenceLine(a, ui) {
  const l = a.license; if (!l) return null;
  const p = ui.el('p', 'text-[11px] text-white/50', l.kind === 'cc' ? `${l.title}${l.creator ? ` by ${l.creator}` : ''} · ${l.label}${l.provider ? ` · ${l.provider}` : ''}${l.attributionRequired ? ' · credit kept below' : ''}` : l.label);
  p.setAttribute('data-audio-licence', '');
  return p;
}

/** Plays one inserted sound on its own, to check it (the main preview plays everything together with the video). */
function soloPreview(src, ui) {
  const b = ui.btn('Listen', { attr: 'data-audio-solo' });
  let a = null;
  const stop = () => { if (a) { a.pause(); a.removeAttribute?.('src'); a = null; } b.textContent = 'Listen'; if (soloStop === stop) soloStop = null; };
  b.addEventListener('click', () => {
    if (a) { stop(); return; }
    soloStop?.(); // another sound that is playing stops first
    a = new Audio(src); b.textContent = 'Stop'; soloStop = stop;
    a.addEventListener('ended', stop);
    // The tool is redrawn on every change and when another tab opens, which removes this button: its sound stops with it (nothing else could stop it).
    a.addEventListener('timeupdate', () => { if (!b.isConnected) stop(); });
    a.play().catch(stop);
  });
  return b;
}

export function audioLibraryControls(body, o, ui) {
  const { el, btn, slider, check, note, heading } = ui;
  const a = o.edit.audio;
  const open = (mode) => { pickerMode = pickerMode === mode ? '' : mode; pickerFresh = !!pickerMode; o.setTab('audio'); }; // redraws the tool

  body.append(heading('Background music'));
  if (a.music) {
    const m = a.music;
    const row = el('div', 'flex flex-wrap items-center gap-2 text-xs'); row.setAttribute('data-music-row', '');
    const rm = btn('Remove', { attr: 'data-music-remove' }); rm.addEventListener('click', () => o.update((e) => { e.audio.music = null; }));
    const replace = btn('Replace', { attr: 'data-music-replace' }); replace.addEventListener('click', () => open('replace'));
    row.append(el('span', 'text-white/80', `♪ ${m.name}`), soloPreview(m.src, ui), replace, rm);
    body.append(row);
    const ll = licenceLine(m, ui); if (ll) body.append(ll);
    body.append(
      check('Mute the music', m.muted, (on) => o.update((e) => { e.audio.music.muted = on; }), 'data-music-mute'),
      slider('Music volume', m.volume, { min: 0, max: 1, show: pct, attr: 'data-music-volume' }, (v, soft) => o.update((e) => { e.audio.music.volume = v; }, { soft })),
      slider('Starts at', m.at, { min: 0, max: Math.max(1, Math.floor((o.seconds || 60))), step: 0.1, show: sec, attr: 'data-music-at' }, (v, soft) => o.update((e) => { e.audio.music.at = v; }, { soft })),
    );
    if (m.duration > 2) body.append(slider('Skip the first', m.trimIn, { min: 0, max: Math.max(0, Math.floor((m.duration - 1) * 10) / 10), step: 0.1, show: sec, attr: 'data-music-trim' }, (v, soft) => o.update((e) => { e.audio.music.trimIn = v; }, { soft })));
    body.append(
      slider('Fade in', m.fadeIn, { min: 0, max: 10, step: 0.1, show: sec, attr: 'data-music-fadein' }, (v, soft) => o.update((e) => { e.audio.music.fadeIn = v; }, { soft })),
      slider('Fade out', m.fadeOut, { min: 0, max: 10, step: 0.1, show: sec, attr: 'data-music-fadeout' }, (v, soft) => o.update((e) => { e.audio.music.fadeOut = v; }, { soft })),
      check('Repeat the music until the video ends', m.loop, (on) => o.update((e) => { e.audio.music.loop = on; }), 'data-music-loop'),
      check('Lower the music while someone is speaking (ducking)', a.duck.on, (on) => o.update((e) => { e.audio.duck.on = on; }), 'data-music-duck'),
    );
    if (a.duck.on) body.append(slider('Level under speech', a.duck.amount, { min: 0.05, max: 1, show: pct, attr: 'data-music-duck-amount' }, (v, soft) => o.update((e) => { e.audio.duck.amount = v; }, { soft })), note('Follows your captions when you have made them, otherwise the pauses in your voice, plus any voiceovers.'));
  } else {
    body.append(note('Music plays quietly under your voice. Pick free music, make a short piece here, or add your own file.'));
  }
  const browseM = btn(a.music ? 'Find different music' : 'Find free music', { primary: !a.music, attr: 'data-audio-browse-music' }); browseM.addEventListener('click', () => open('music'));
  body.append(browseM);

  body.append(heading('Sound effects'));
  (a.sfx || []).forEach((s, i) => {
    const row = el('div', 'flex flex-wrap items-center gap-2 text-xs'); row.setAttribute('data-sfx-row', s.id);
    const here = btn('Move to playhead', { attr: 'data-sfx-move' }); here.addEventListener('click', () => o.update((e) => { e.audio.sfx[i].at = Math.max(0, o.now() || 0); }));
    const mute = btn(s.muted ? 'Unmute' : 'Mute', { attr: 'data-sfx-mute' }); mute.addEventListener('click', () => o.update((e) => { e.audio.sfx[i].muted = !e.audio.sfx[i].muted; }));
    const rm = btn('Remove', { attr: 'data-sfx-remove' }); rm.addEventListener('click', () => o.update((e) => { e.audio.sfx = e.audio.sfx.filter((_, j) => j !== i); }));
    const at = el('input', 'w-20 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-white');
    Object.assign(at, { type: 'number', step: '0.1', min: '0', value: String(s.at) }); at.setAttribute('data-sfx-at', ''); at.setAttribute('aria-label', 'Plays at (seconds)');
    at.addEventListener('change', () => o.update((e) => { e.audio.sfx[i].at = Math.max(0, Number(at.value) || 0); }));
    row.append(el('span', 'text-white/80', `🔔 ${s.name} at ${fmt(s.at)}`), at, soloPreview(s.src, ui), here, mute, rm);
    body.append(row);
    const ll = licenceLine(s, ui); if (ll) body.append(ll);
    body.append(slider('Effect volume', s.volume, { min: 0, max: 1, show: pct, attr: 'data-sfx-volume' }, (v, soft) => o.update((e) => { e.audio.sfx[i].volume = v; }, { soft })));
  });
  const browseS = btn('Find a sound effect', { attr: 'data-audio-browse-sfx' }); browseS.addEventListener('click', () => open('sfx'));
  body.append(browseS, note('A sound effect is placed where the playhead is. Move the playhead first, or use Move to playhead afterwards.'));

  const paneBox = el('div', ''); paneBox.setAttribute('data-audio-pane', '');
  body.append(paneBox);
  paneHandle?.destroy(); paneHandle = null;
  if (pickerMode) {
    const mode = pickerMode;
    const fresh = pickerFresh;
    import('./AudioLibraryPane.js').then((m) => { if (paneBox.isConnected) { pickerFresh = false; paneHandle = m.mountAudioLibrary(paneBox, { o, ui, mode, fresh }); } });
  }

  const credits = creditsFor(o.edit);
  if (credits.length) {
    body.append(heading('Audio credits'));
    const pre = el('pre', 'whitespace-pre-wrap rounded-lg border border-white/10 p-2 text-[11px] text-white/70', attributionSummary(o.edit)); pre.setAttribute('data-audio-credits', '');
    const copy = btn('Copy credits', { attr: 'data-audio-credits-copy' });
    copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(attributionSummary(o.edit)); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select the text and copy it'; } });
    body.append(pre, copy, note('Paste these lines in the description or on the page where the video is shown. Own and generated sounds need none.'));
  }
}
