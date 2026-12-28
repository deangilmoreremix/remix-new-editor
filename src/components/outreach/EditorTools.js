// src/components/outreach/EditorTools.js
//
// The Video Outreach editor's tool panels (Record step → the scissors tool): Look, Background,
// Audio, Captions on the video, Text & graphics, B-roll, Chapters and Export. The recipe lives in
// draft.edit (src/lib/outreach/editTools.js); the studio previews it live and "Apply edits" renders it.
//
// renderEditorTools(o) → element. o:
//   tab, setTab(tab)
//   edit                     the recipe (normalized)
//   update(fn, { soft })     change the recipe: fn(edit) mutates it. soft = slider drag (refresh the
//                            preview only, no re-render of the panel)
//   now()                    the preview's current time (seconds), for where new things start
//   seconds                  length of the edited video
//   lines                    caption lines (or [])
//   chapters, setChapters(list)
//   actions                  { removeSilences(level), frameFace(), applyBackground(), upload(file) → url,
//                              picture(file, opts) → url, waveform() → Promise<bars>, makeCaptions(),
//                              captionsFile('srt'|'vtt'), makeChapters(), mediaDuration(file) → seconds }
//   cutPanel                 the Cut tab's element (trim, cuts, before/after), built by the studio
//   sender                   { name, title } from the Page step, for the name strap
import { PERF_PRESETS, recommendPreset, chosenPreset, choosePreset } from '../../lib/outreach/perfPresets.js';
import { listPresets, savePreset, deletePreset, applyPreset } from '../../lib/outreach/overlayPresets.js';
import { MAX_VOICEOVERS, newVoiceover } from '../../lib/outreach/audioInserts.js';
import { EXPORT_FORMATS, EXPORT_RESOLUTIONS, EXPORT_FPS, formatBytes } from '../../lib/outreach/exportPlan.js';
import { MAX_SEGMENTS, FREEZE_RANGE, MIN_PART, finishedDuration, frameReadout } from '../../lib/outreach/finishFilters.js';
import { ASPECTS, CAPTION_STYLES, TRANSITIONS, QUALITY, STICKERS, newOverlay, newBroll, isPersonal, placeItem, overlapsOf } from '../../lib/outreach/editTools.js';

const el = (tag, cls = '', txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; };
const LOOK = {
  plain: 'border border-white/[0.08] bg-transparent text-white/70 hover:text-white hover:bg-white/[0.06] hover:border-white/[0.18]',
  primary: 'border border-white/[0.12] border-l-2 border-l-primary bg-transparent text-white/90 hover:text-white hover:bg-white/[0.06]',
  selected: 'border border-primary/25 bg-primary/[0.08] text-white/90 hover:bg-primary/[0.14]',
};
function btn(label, { primary = false, selected = false, attr = '' } = {}) {
  const b = el('button', `inline-flex items-center justify-center gap-1.5 rounded-[10px] px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-40 ${LOOK[selected ? 'selected' : primary ? 'primary' : 'plain']}`, label);
  b.type = 'button';
  if (attr) b.setAttribute(attr, '');
  return b;
}
const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

export const TABS = [
  ['cut', 'Cut'], ['look', 'Look'], ['background', 'Background'], ['audio', 'Audio'], ['captions', 'Captions'],
  ['add', 'Text & graphics'], ['broll', 'B-roll'], ['chapters', 'Chapters'], ['export', 'Export'],
];

export function renderEditorTools(o) {
  const box = el('div', 'flex flex-col gap-4 rounded-xl border border-white/10 p-4');
  box.setAttribute('data-outreach-tools', o.tab);
  const tabs = el('div', 'flex flex-wrap gap-1');
  tabs.setAttribute('role', 'tablist');
  TABS.forEach(([k, label]) => {
    const t = btn(label, { selected: o.tab === k });
    t.setAttribute('role', 'tab'); t.setAttribute('aria-selected', String(o.tab === k)); t.setAttribute('data-tools-tab', k);
    t.addEventListener('click', () => o.setTab(k));
    tabs.appendChild(t);
  });
  if (o.history) {
    // Undo / redo of the recipe (the recording itself is never changed, so stepping back is always safe).
    const undo = btn('Undo', { attr: 'data-edit-undo' }); undo.disabled = !o.history.canUndo(); undo.title = 'Undo the last change';
    const redo = btn('Redo', { attr: 'data-edit-redo' }); redo.disabled = !o.history.canRedo(); redo.title = 'Redo the change you undid';
    undo.addEventListener('click', () => o.history.undo()); redo.addEventListener('click', () => o.history.redo());
    tabs.append(undo, redo);
  }
  box.appendChild(tabs);
  const body = el('div', 'flex flex-col gap-3');
  const pane = { cut, look, background, audio, captions, add, broll, chapters, exportTab }[o.tab === 'export' ? 'exportTab' : o.tab] || cut;
  pane(body, o);
  box.appendChild(body);
  return box;
}

// ---------------------------------------------------------------- controls

function slider(label, value, { min, max, step = 0.01, show = (v) => v.toFixed(2), attr }, onInput) {
  const row = el('label', 'flex items-center gap-3 text-xs');
  const r = el('input', 'flex-1 accent-[#d9ff00]');
  Object.assign(r, { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value) });
  if (attr) r.setAttribute(attr, '');
  const v = el('span', 'w-14 text-right tabular-nums text-white/60', show(Number(value)));
  r.addEventListener('input', () => { v.textContent = show(Number(r.value)); onInput(Number(r.value), true); });
  r.addEventListener('change', () => onInput(Number(r.value), false));
  row.append(el('span', 'w-28 text-white/55', label), r, v);
  return row;
}

function choices(label, list, current, onPick, attr) {
  const row = el('div', 'flex flex-wrap items-center gap-2 text-xs');
  if (label) row.appendChild(el('span', 'w-28 text-white/55', label));
  list.forEach(([k, name]) => {
    const b = btn(name, { selected: current === k });
    if (attr) b.setAttribute(attr, k);
    b.addEventListener('click', () => onPick(k));
    row.appendChild(b);
  });
  return row;
}

function check(label, on, onChange, attr) {
  const l = el('label', 'flex items-center gap-2 text-xs text-white/75');
  const c = el('input', 'accent-[#d9ff00]'); c.type = 'checkbox'; c.checked = !!on;
  if (attr) c.setAttribute(attr, '');
  c.addEventListener('change', () => onChange(c.checked));
  l.append(c, el('span', '', label));
  return l;
}

function filePick(label, accept, onFile, attr) {
  const f = el('input'); f.type = 'file'; f.accept = accept; f.hidden = true;
  if (attr) f.setAttribute(attr, '');
  const b = btn(label);
  b.addEventListener('click', () => f.click());
  f.addEventListener('change', () => { const file = f.files?.[0]; f.value = ''; if (file) onFile(file); });
  const w = el('span', 'inline-flex'); w.append(b, f);
  return w;
}

const note = (t) => el('p', 'text-[11px] leading-relaxed text-white/45', t);
const heading = (t) => el('div', 'text-sm font-bold', t);

function timeRange(item, o, onChange) {
  const row = el('div', 'flex flex-wrap items-center gap-2 text-xs');
  const num = (v, key) => {
    const i = el('input', 'w-20 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-white');
    Object.assign(i, { type: 'number', step: '0.1', min: '0', value: String(v) });
    i.setAttribute(`data-time-${key}`, '');
    i.addEventListener('change', () => onChange(key, Math.max(0, Number(i.value) || 0)));
    return i;
  };
  const here = btn('Start here');
  here.addEventListener('click', () => { const t = o.now(); onChange('start', t); onChange('end', Math.max(t + 0.5, t + (item.end - item.start))); });
  row.append(el('span', 'text-white/55', 'From'), num(item.start, 'start'), el('span', 'text-white/55', 'to'), num(item.end, 'end'), el('span', 'text-white/40', 's'), here);
  return row;
}

// ---------------------------------------------------------------- panes

// The last details read (the panel can be redrawn without reading the file again).
let detailsCache = null;
/** Video details (MediaInfo, in the browser) for the recording or imported video this edit starts from. */
function detailsPanel(body, o) {
  const box = el('div', 'flex flex-col gap-2 border-t border-white/10 pt-3');
  box.setAttribute('data-video-details', '');
  box.appendChild(heading('Video details'));
  const rows = el('dl', 'grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1 text-xs');
  const paint = (rowsList) => { rows.replaceChildren(); rowsList.forEach(([k, v]) => { const dt = el('dt', 'text-white/50', k); const dd = el('dd', 'text-white/85', v); dd.setAttribute('data-detail', k); rows.append(dt, dd); }); };
  const go = btn('Show video details', { attr: 'data-video-details-read' });
  go.addEventListener('click', async () => {
    go.disabled = true; go.textContent = 'Reading…';
    try { const r = await o.actions.mediaDetails(); if (r) { detailsCache = r; paint(r.rows); } go.textContent = 'Read again'; }
    catch { go.textContent = 'Could not read this video'; }
    go.disabled = false;
  });
  if (detailsCache && detailsCache.src === o.sourceUrl) paint(detailsCache.rows);
  box.append(go, rows, note('Read by MediaInfo in your browser (WebAssembly). Nothing is uploaded.'));
  body.appendChild(box);
}

function cut(body, o) {
  body.appendChild(o.cutPanel);
  const sil = el('div', 'flex flex-col gap-2 border-t border-white/10 pt-3');
  sil.appendChild(heading('Remove silences'));
  sil.appendChild(note('Finds the pauses in what you say and cuts them out (Web Audio, in your browser). The pause at the start, where the greeting plays, is kept.'));
  const row = el('div', 'flex flex-wrap items-center gap-2');
  [['light', 'Long pauses only'], ['normal', 'Normal'], ['tight', 'Tight']].forEach(([k, label]) => {
    const b = btn(label, { primary: k === 'normal' });
    b.setAttribute('data-silence', k);
    b.addEventListener('click', () => o.actions.removeSilences(k));
    row.appendChild(b);
  });
  sil.appendChild(row);
  body.appendChild(sil);
  splitTools(body, o);
  if (o.actions.mediaDetails) detailsPanel(body, o);
  const tr = el('div', 'flex flex-col gap-2 border-t border-white/10 pt-3');
  tr.appendChild(heading('Transitions'));
  tr.appendChild(choices('Where pieces meet', TRANSITIONS, o.edit.transition, (k) => o.update((e) => { e.transition = k; }), 'data-transition'));
  body.appendChild(tr);
}

// What the Freeze hold slider shows before a freeze frame exists.
let holdPref = 1;
const r1 = (n) => Math.round(n * 100) / 100;

/** Split at the playhead, put the parts in a new order, and hold a frame. All of it runs in the FFmpeg finishing pass when you apply. */
function splitTools(body, o) {
  const f = o.edit.finish;
  const total = Number(o.seconds) || 0;
  const parts = f.segments.length ? f.segments : (total > 0 ? [[0, r1(total)]] : []);
  const wrap = el('div', 'flex flex-col gap-2 border-t border-white/10 pt-3');
  wrap.setAttribute('data-split-tools', '');
  wrap.appendChild(heading('Split, reorder and freeze frame'));
  const msg = el('p', 'text-[11px] text-amber-300 empty:hidden'); msg.setAttribute('role', 'status'); msg.setAttribute('data-split-msg', '');
  const set = (fn) => o.update((e) => { fn(e.finish); const sg = e.finish.segments; if (sg.length === 1 && sg[0][0] <= 0.05 && sg[0][1] >= total - 0.05) e.finish.segments = []; });
  const at = () => r1(Number(o.now()) || 0);

  const row = el('div', 'flex flex-wrap items-center gap-2 text-xs');
  const split = btn('Split at playhead', { primary: true, attr: 'data-split-here' });
  split.disabled = f.segments.length >= MAX_SEGMENTS || (!f.segments.length && !(total > 0));
  split.addEventListener('click', () => {
    const t = at();
    const i = parts.findIndex(([a, b]) => t - a >= MIN_PART && b - t >= MIN_PART);
    if (i < 0) { msg.textContent = `Move the playhead at least ${MIN_PART} s inside a part first (play, or step with , and .), then split.`; return; }
    set((fin) => { const next = parts.map((p) => [...p]); next.splice(i, 1, [parts[i][0], t], [t, parts[i][1]]); fin.segments = next; });
  });
  const join = btn('Join all parts', { attr: 'data-split-join' });
  join.disabled = !f.segments.length;
  join.addEventListener('click', () => set((fin) => { fin.segments = []; }));
  row.append(split, join, el('span', 'text-white/50', `at ${at().toFixed(2)} s \u00b7 ${parts.length} part${parts.length === 1 ? '' : 's'} (up to ${MAX_SEGMENTS})`));
  wrap.append(row, msg);

  const list = el('div', 'flex flex-col gap-1 text-xs'); list.setAttribute('data-split-parts', '');
  parts.forEach(([a, b], i) => {
    const r = el('div', 'flex flex-wrap items-center gap-2 text-white/75');
    r.setAttribute('data-split-part', String(i));
    const mv = (to) => set((fin) => { const next = parts.map((p) => [...p]); const [x] = next.splice(i, 1); next.splice(to, 0, x); fin.segments = next; });
    const up = btn('Earlier', { attr: 'data-split-earlier' }); up.disabled = i === 0; up.setAttribute('data-split-earlier', String(i)); up.addEventListener('click', () => mv(i - 1));
    const dn = btn('Later', {}); dn.disabled = i === parts.length - 1; dn.setAttribute('data-split-later', String(i)); dn.addEventListener('click', () => mv(i + 1));
    const rm = btn('Delete part', {}); rm.disabled = parts.length < 2; rm.setAttribute('data-split-delete', String(i));
    rm.addEventListener('click', () => set((fin) => { fin.segments = parts.filter((_, k) => k !== i).map((p) => [...p]); }));
    r.append(el('span', 'w-44 tabular-nums', `Part ${i + 1}: ${a.toFixed(2)} s to ${b.toFixed(2)} s (${(b - a).toFixed(2)} s)`), up, dn, rm);
    list.appendChild(r);
  });
  wrap.appendChild(list);

  const z = f.freeze;
  const fr = el('div', 'flex flex-col gap-2 pt-1');
  fr.append(slider('Freeze for', z ? z.hold : holdPref, { min: FREEZE_RANGE[0], max: FREEZE_RANGE[1], step: 0.5, show: (v) => `${v.toFixed(1)} s`, attr: 'data-freeze-hold' },
    (v, soft) => { holdPref = v; if (z) o.update((e) => { if (e.finish.freeze) e.finish.freeze.hold = v; }, { soft }); }));
  const frow = el('div', 'flex flex-wrap items-center gap-2 text-xs');
  const go = btn(z ? 'Move freeze to playhead' : 'Freeze frame at playhead', { primary: true, attr: 'data-freeze-here' });
  go.addEventListener('click', () => o.update((e) => { e.finish.freeze = { at: at(), hold: z ? z.hold : holdPref }; }));
  const off = btn('Remove freeze', { attr: 'data-freeze-remove' }); off.disabled = !z;
  off.addEventListener('click', () => o.update((e) => { e.finish.freeze = null; }));
  frow.append(go, off, el('span', 'text-white/50', z ? `Holding the picture at ${z.at.toFixed(2)} s for ${z.hold.toFixed(1)} s (sound is silent meanwhile)` : 'No freeze frame'));
  fr.appendChild(frow);
  wrap.appendChild(fr);
  const out = finishedDuration(f, total);
  wrap.appendChild(note(`${frameReadout(at(), o.fps)}. Finished length after parts, freeze and speed: ${out > 0 ? `${out.toFixed(2)} s` : 'worked out when you apply'}. Part times are on the video as it plays in this preview (after your trim and cuts); change the trim or cuts later and check the parts again. Everything is done by FFmpeg when you press Apply edits.`));
  body.appendChild(wrap);
}

function look(body, o) {
  const l = o.edit.look;
  const set = (key) => (v, soft) => o.update((e) => { e.look[key] = v; }, { soft });
  body.append(
    choices('Shape', ASPECTS, l.aspect, (k) => o.update((e) => { e.look.aspect = k; }), 'data-look-aspect'),
    note('Same as recording keeps your whole picture with no black bars. Another shape crops the middle (zoom and the preview show what is kept).'),
  );
  // Face-aware framing: find the face once, in this browser, and keep it in the picture when a shape crops the sides.
  const face = el('div', 'flex flex-wrap items-center gap-2 text-xs');
  face.setAttribute('data-look-face-row', '');
  const findFace = btn(l.faceFrame && l.focal ? 'Find my face again' : 'Keep my face in the frame', { selected: !!(l.faceFrame && l.focal) });
  findFace.setAttribute('data-look-face', '');
  findFace.disabled = l.aspect === 'auto';
  findFace.addEventListener('click', () => o.actions.frameFace());
  face.appendChild(findFace);
  if (l.faceFrame) {
    const off = btn('Centre crop instead'); off.setAttribute('data-look-face-off', '');
    off.addEventListener('click', () => o.update((e) => { e.look.faceFrame = false; e.look.focal = null; }));
    face.appendChild(off);
  }
  body.append(face, note(l.aspect === 'auto'
    ? 'Choose another shape above first: the recording\'s own shape crops nothing.'
    : l.faceFrame && l.focal ? 'The crop is centred on your face (one position for the whole video, not a moving track). It is found in this browser; nothing is uploaded.'
      : 'Finds your face in a few frames of the recording, in this browser, so a tall or square shape does not cut through it. The first time downloads a face model of about 4 MB, which your browser then keeps.'));
  // A moving crop: it follows the presenter along a track found by the presenter check (Browser check), not one fixed spot.
  const follow = el('div', 'flex flex-wrap items-center gap-2 text-xs');
  follow.setAttribute('data-look-follow-row', '');
  if (l.follow && l.track) {
    follow.appendChild(el('span', 'font-bold text-emerald-300', `Following you${l.followHands ? ' and your hands' : ''}${l.autoZoom ? ', zooming when you sit back' : ''}`));
    const stop = btn('Stop following'); stop.setAttribute('data-look-follow-off', '');
    stop.addEventListener('click', () => o.update((e) => { e.look.follow = false; e.look.followHands = false; e.look.autoZoom = false; e.look.track = null; }));
    follow.appendChild(stop);
    body.append(follow, note('The crop glides along your face. It needs a tall or square shape, and holds still while the picture is rotated.'));
  } else {
    body.appendChild(note('Want the crop to move with you? Run "How you look on camera" under "Browser check", then choose "Follow my face".'));
  }
  const turn = el('div', 'flex flex-wrap items-center gap-2 text-xs');
  turn.appendChild(el('span', 'w-28 text-white/55', 'Rotate and flip'));
  const rot = btn(`Rotate 90° (${l.rotate}°)`); rot.setAttribute('data-look-rotate', '');
  rot.addEventListener('click', () => o.update((e) => { e.look.rotate = (e.look.rotate + 90) % 360; }));
  const fh = btn('Flip ↔', { selected: l.flipH }); fh.setAttribute('data-look-fliph', '');
  fh.addEventListener('click', () => o.update((e) => { e.look.flipH = !e.look.flipH; }));
  const fv = btn('Flip ↕', { selected: l.flipV });
  fv.addEventListener('click', () => o.update((e) => { e.look.flipV = !e.look.flipV; }));
  turn.append(rot, fh, fv);
  body.append(
    turn,
    slider('Zoom', l.zoom, { min: 1, max: 3, show: (v) => `${v.toFixed(2)}×`, attr: 'data-look-zoom' }, set('zoom')),
    slider('Brightness', l.brightness, { min: -1, max: 1, attr: 'data-look-brightness' }, set('brightness')),
    slider('Contrast', l.contrast, { min: 0.5, max: 1.5, attr: 'data-look-contrast' }, set('contrast')),
    slider('Saturation', l.saturation, { min: 0, max: 2, attr: 'data-look-saturation' }, set('saturation')),
    slider('Warmth', l.warmth, { min: -1, max: 1 }, set('warmth')),
    slider('Vignette', l.vignette, { min: 0, max: 1 }, set('vignette')),
  );
  const reset = btn('Reset look');
  reset.addEventListener('click', () => o.update((e) => { e.look = { ...e.look, rotate: 0, flipH: false, flipV: false, zoom: 1, brightness: 0, contrast: 1, saturation: 1, warmth: 0, vignette: 0 }; }));
  body.append(reset, note('Colour runs on your graphics card (Remotion effects) and is burned in when you apply.'));
  pictureFinish(body, o);
}

/** Picture finishing: FFmpeg filters run in the browser when you apply (sharpen, grain, exposure, shadows, shake). */
function pictureFinish(body, o) {
  const f = o.edit.finish;
  const set = (key) => (v, soft) => o.update((e) => { e.finish[key] = v; }, { soft });
  body.append(
    heading('Finishing touches (FFmpeg, when you apply)'),
    slider('Playback speed (sound and picture)', f.speed, { min: 0.5, max: 2, step: 0.25, show: (v) => `${v.toFixed(2).replace(/0$/, '')}×`, attr: 'data-finish-speed' }, set('speed')),
    slider('Sharpen', f.sharpen, { min: 0, max: 1, show: (v) => `${Math.round(v * 100)}%`, attr: 'data-finish-sharpen' }, set('sharpen')),
    slider('Shadows', f.shadows, { min: -1, max: 1, show: (v) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1)), attr: 'data-finish-shadows' }, set('shadows')),
    slider('Highlights', f.highlights, { min: -1, max: 1, show: (v) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1)), attr: 'data-finish-highlights' }, set('highlights')),
    check('Even out the exposure (dark and bright shots)', f.autoLight, (on) => o.update((e) => { e.finish.autoLight = on; }), 'data-finish-autolight'),
    check('Reduce picture grain', f.smooth, (on) => o.update((e) => { e.finish.smooth = on; }), 'data-finish-smooth'),
    check('Steady a shaky picture (mild: it crops a little)', f.steady, (on) => o.update((e) => { e.finish.steady = on; }), 'data-finish-steady'),
    note('These are signal filters, not AI, and they change the picture only when you press Apply. Skin smoothing is not offered.'),
  );
}

// The last before/after listen (object URLs), kept so the panel can be redrawn without losing it.
let rnPreview = null;
/** Background noise removal with the RNNoise model (off by default): strength, a before/after listen and the size note. */
function rnnoiseControls(f, o) {
  const box = el('div', 'flex flex-col gap-2 rounded-xl border border-white/[0.08] p-3');
  box.setAttribute('data-finish-rnnoise-box', '');
  box.append(
    el('div', 'text-xs font-bold text-white/85', 'Remove background noise (model)'),
    slider('Strength', f.rnnoise, { min: 0, max: 1, step: 0.05, show: (v) => (v === 0 ? 'Off' : `${Math.round(v * 100)}%`), attr: 'data-finish-rnnoise' }, (v, soft) => o.update((e) => { e.finish.rnnoise = v; }, { soft })),
    note('Takes out a fan, street, keyboard or room noise as well as hiss, using a small model that runs in your browser (RNNoise). It is off until you raise Strength. The first time it downloads about 149 KB, which your browser keeps; your sound never leaves this device. A voice can sound a little thinner at full strength, so listen first. If your browser cannot run it, Apply skips it and says so.'),
  );
  const row = el('div', 'flex flex-wrap items-center gap-2');
  const listen = btn('Listen: before and after', { attr: 'data-finish-rnnoise-preview' });
  listen.addEventListener('click', async () => {
    if (!o.actions?.denoisePreview) return;
    const r = await o.actions.denoisePreview(f.rnnoise > 0 ? f.rnnoise : 0.8);
    if (r) { rnPreview = r; o.update(() => {}); }
  });
  row.appendChild(listen);
  box.appendChild(row);
  if (rnPreview) {
    const player = (label, url, attr) => { const w = el('label', 'flex items-center gap-2 text-xs text-white/65'); const a = el('audio'); a.controls = true; a.src = url; a.setAttribute(attr, ''); a.className = 'h-8 flex-1'; w.append(el('span', 'w-14', label), a); return w; };
    box.append(player('Before', rnPreview.before, 'data-rnnoise-before'), player('After', rnPreview.after, 'data-rnnoise-after'), note(`The first ${Math.round(rnPreview.seconds)} seconds of your sound. Apply cleans the whole video.`));
  }
  return box;
}

/** Sound finishing: fades, a mute for chosen sections, and light clean-up, run by FFmpeg in the browser when you apply. */
function soundFinish(body, o) {
  const f = o.edit.finish;
  const set = (key) => (v, soft) => o.update((e) => { e.finish[key] = v; }, { soft });
  body.append(
    heading('Finishing touches (FFmpeg, when you apply)'),
    check('Reduce steady background noise (mild: a hum or fan, not a voice)', f.noise, (on) => o.update((e) => { e.finish.noise = on; }), 'data-finish-noise'),
    rnnoiseControls(f, o),
    check('Clearer voice (thins rumble and mud, lifts the presence)', f.voice, (on) => o.update((e) => { e.finish.voice = on; }), 'data-finish-voice'),
    check('Even out loud and quiet words', f.compress, (on) => o.update((e) => { e.finish.compress = on; }), 'data-finish-compress'),
    slider('Bass', f.bass, { min: -1, max: 1, show: (v) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1)), attr: 'data-finish-bass' }, set('bass')),
    slider('Treble', f.treble, { min: -1, max: 1, show: (v) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1)), attr: 'data-finish-treble' }, set('treble')),
    slider('Fade in', f.fadeIn, { min: 0, max: 10, step: 0.5, show: (v) => `${v.toFixed(1)} s`, attr: 'data-finish-fadein' }, (v, soft) => o.update((e) => { e.finish.fadeIn = v; }, { soft })),
    slider('Fade out', f.fadeOut, { min: 0, max: 10, step: 0.5, show: (v) => `${v.toFixed(1)} s`, attr: 'data-finish-fadeout' }, (v, soft) => o.update((e) => { e.finish.fadeOut = v; }, { soft })),
  );
  const list = el('div', 'flex flex-col gap-1 text-xs');
  list.setAttribute('data-finish-mutes', '');
  f.mute.forEach(([a, b], i) => {
    const row = el('div', 'flex items-center gap-2 text-white/75');
    const rm = btn('Remove');
    rm.setAttribute('data-finish-mute-remove', String(i));
    rm.addEventListener('click', () => o.update((e) => { e.finish.mute.splice(i, 1); }));
    row.append(el('span', '', `Sound off from ${a} s to ${b} s`), rm);
    list.appendChild(row);
  });
  const add = el('div', 'flex flex-wrap items-center gap-2 text-xs');
  const num = (label, attr) => { const i = el('input', 'w-20 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-white'); Object.assign(i, { type: 'number', min: '0', step: '0.1', placeholder: label }); i.setAttribute('aria-label', label); i.setAttribute(attr, ''); return i; };
  const from = num('From (s)', 'data-finish-mute-from'); const to = num('To (s)', 'data-finish-mute-to');
  const go = btn('Turn the sound off', { attr: 'data-finish-mute-add' });
  go.addEventListener('click', () => {
    const a = Number(from.value); const b = Number(to.value);
    if (!(a >= 0) || !(b - a >= 0.1)) return;
    o.update((e) => { e.finish.mute.push([a, b]); });
  });
  add.append(from, to, go);
  body.append(list, add, note('Seconds are on the finished video (after your cuts). The picture keeps playing; only the sound goes quiet. Useful for a slip of the tongue or a bleep.'));
}

function background(body, o) {
  const b = o.edit.background;
  body.append(
    heading('Background behind you'),
    note('MediaPipe finds you in every frame and changes what is behind you, in your browser. It is done when you click Apply edits, first, before text, captions and graphics are added, so they stay sharp. The first time takes about as long as the video plays; after that it is reused.'),
    choices('Background', [['none', 'Keep it'], ['blur', 'Blur'], ['image', 'Picture'], ['color', 'Solid colour']], b.mode, (k) => o.update((e) => { e.background.mode = k; }), 'data-bg-mode'),
  );
  if (b.mode === 'blur') body.appendChild(slider('Blur', b.blur, { min: 0, max: 1 }, (v, soft) => o.update((e) => { e.background.blur = v; }, { soft })));
  if (b.mode === 'image') {
    body.appendChild(choices('Picture', [['office', 'Office'], ['studio', 'Studio'], ['gradient', 'Gradient'], ...(/^https:/.test(b.image) ? [[b.image, 'Your picture']] : [])], b.image, (k) => o.update((e) => { e.background.image = k; })));
    body.appendChild(filePick('Upload a picture', 'image/*', async (file) => { const url = await o.actions.picture(file, { maxSize: 1920 }); if (url) o.update((e) => { e.background.image = url; }); }, 'data-bg-upload'));
  }
  if (b.mode === 'color') {
    const c = el('input', 'h-8 w-14 rounded border border-white/10 bg-transparent'); c.type = 'color'; c.value = b.color;
    c.addEventListener('change', () => o.update((e) => { e.background.color = c.value; }));
    body.appendChild(c);
  }
  if (b.mode !== 'none') body.appendChild(note('The preview shows the background once it has been applied.'));
}

function audio(body, o) {
  const a = o.edit.audio;
  const wave = el('div', 'flex h-12 items-end gap-px overflow-hidden rounded-lg bg-white/[0.03] px-1');
  wave.setAttribute('data-waveform', '');
  wave.appendChild(note('Loading the waveform…'));
  o.actions.waveform().then((bars) => {
    wave.replaceChildren();
    if (!bars?.length) { wave.appendChild(note('No sound in this video.')); return; }
    bars.forEach((v) => { const bar = el('span', 'flex-1 rounded-sm bg-primary/60'); bar.style.height = `${Math.max(4, Math.min(1, v * a.volume) * 100)}%`; wave.appendChild(bar); });
  }).catch(() => { wave.replaceChildren(note('Could not read the sound.')); });
  body.append(
    heading('Your voice'),
    wave,
    slider('Volume', a.volume, { min: 0, max: 1, show: (v) => `${Math.round(v * 100)}%`, attr: 'data-audio-volume' }, (v, soft) => o.update((e) => { e.audio.volume = v; }, { soft })),
    check('Make it louder and even (loudness to -16 LUFS with FFmpeg when you apply)', a.louder, (on) => o.update((e) => { e.audio.louder = on; }), 'data-audio-louder'),
  );
  soundFinish(body, o);
  body.append(heading('Background music'));
  if (a.music) {
    const row = el('div', 'flex flex-wrap items-center gap-2 text-xs');
    const rm = btn('Remove'); rm.addEventListener('click', () => o.update((e) => { e.audio.music = null; }));
    row.append(el('span', 'text-white/80', `♪ ${a.music.name}`), rm);
    body.append(row, slider('Music volume', a.music.volume, { min: 0, max: 1, show: (v) => `${Math.round(v * 100)}%`, attr: 'data-music-volume' }, (v, soft) => o.update((e) => { e.audio.music.volume = v; }, { soft })));
  } else {
    body.appendChild(filePick('Add music', 'audio/*', async (file) => {
      const [src, duration] = await Promise.all([o.actions.upload(file), o.actions.mediaDuration(file)]);
      if (src) o.update((e) => { e.audio.music = { src, name: file.name, volume: 0.15, duration }; });
    }, 'data-music-file'));
    body.appendChild(note('Music plays quietly under your voice. Use music you have the rights to.'));
  }
  voiceoverControls(body, o);
}

/** Voiceover insertion: a recorded, uploaded or locally spoken (Kokoro, free) clip placed at the playhead and mixed over the recording. */
function voiceoverControls(body, o) {
  const list = o.edit.audio.voiceovers || [];
  body.append(heading('Voiceovers'));
  list.forEach((v, i) => {
    const row = el('div', 'flex flex-wrap items-center gap-2 text-xs');
    row.setAttribute('data-voiceover-row', v.id);
    const rm = btn('Remove', { attr: 'data-voiceover-remove' });
    rm.addEventListener('click', () => o.update((e) => { e.audio.voiceovers = e.audio.voiceovers.filter((_, j) => j !== i); }));
    row.append(el('span', 'text-white/80', `\u{1F399} ${v.name} at ${fmt(v.at)}${v.duration ? ` (${v.duration.toFixed(1)} s)` : ''}`), rm);
    body.append(row, slider('Voiceover volume', v.volume, { min: 0, max: 1, show: (x) => `${Math.round(x * 100)}%`, attr: 'data-voiceover-volume' }, (x, soft) => o.update((e) => { e.audio.voiceovers[i].volume = x; }, { soft })));
  });
  const full = list.length >= MAX_VOICEOVERS;
  const add = (src, name, duration) => o.update((e) => { e.audio.voiceovers = [...e.audio.voiceovers, newVoiceover({ src, name, at: Math.max(0, o.now() || 0), duration, volume: 1 })]; });
  const pick = filePick('Add a voiceover (recording or audio file) at the playhead', 'audio/*', async (file) => {
    const [src, duration] = await Promise.all([o.actions.upload(file), o.actions.mediaDuration(file)]);
    if (src) add(src, file.name.replace(/\.[^.]+$/, ''), duration);
  }, 'data-voiceover-file');
  if (full) pick.querySelectorAll('input,button').forEach((n) => { n.disabled = true; });
  body.append(pick);
  if (o.actions.speakVoiceover) {
    const row = el('div', 'flex flex-wrap items-center gap-2');
    const text = el('input', 'min-w-[12rem] flex-1 rounded-lg border border-white/10 bg-transparent px-2 py-1 text-xs text-white/85');
    text.type = 'text'; text.placeholder = 'Type what to say (free local voice)'; text.setAttribute('data-voiceover-text', ''); text.setAttribute('aria-label', 'Voiceover text');
    const go = btn('Speak it at the playhead', { attr: 'data-voiceover-speak' }); go.disabled = full;
    go.addEventListener('click', async () => {
      const t = text.value.trim(); if (!t) return;
      const r = await o.actions.speakVoiceover(t);
      if (r?.src) add(r.src, t.slice(0, 40), r.duration || 0);
    });
    row.append(text, go);
    body.append(row);
  }
  body.append(note(`Voiceovers are mixed over your recording at the time shown. Up to ${MAX_VOICEOVERS}. The spoken ones use the free voice that runs in your browser.`));
}


function captions(body, o) {
  const c = o.edit.captions;
  if (!o.lines.length) {
    body.appendChild(note('Make captions first: Whisper writes them in your browser, free.'));
    const mk = btn('Make captions', { primary: true, attr: 'data-tools-make-captions' });
    mk.addEventListener('click', () => o.actions.makeCaptions());
    body.appendChild(mk);
    return;
  }
  body.append(
    check('Show captions on the video (burned in when you apply)', c.burn, (on) => o.update((e) => { e.captions.burn = on; }), 'data-captions-burn'),
    choices('Style', CAPTION_STYLES, c.preset, (k) => o.update((e) => { e.captions.preset = k; }), 'data-captions-style'),
    choices('Position', [['bottom', 'Bottom'], ['middle', 'Middle'], ['top', 'Top']], c.position, (k) => o.update((e) => { e.captions.position = k; })),
    slider('Size', c.size, { min: 3, max: 10, step: 0.5, show: (v) => v.toFixed(1) }, (v, soft) => o.update((e) => { e.captions.size = v; }, { soft })),
  );
  const color = el('label', 'flex items-center gap-3 text-xs');
  const ci = el('input', 'h-7 w-12 rounded border border-white/10 bg-transparent'); ci.type = 'color'; ci.value = c.color;
  ci.addEventListener('change', () => o.update((e) => { e.captions.color = ci.value; }));
  color.append(el('span', 'w-28 text-white/55', 'Colour'), ci);
  const files = el('div', 'flex flex-wrap gap-2');
  const srt = btn('Download .srt'); srt.setAttribute('data-captions-srt', ''); srt.addEventListener('click', () => o.actions.captionsFile('srt'));
  const vtt = btn('Download .vtt'); vtt.addEventListener('click', () => o.actions.captionsFile('vtt'));
  files.append(srt, vtt);
  body.append(color, files, note('Edit the words in the CC tool. The transcript on the page stays either way.'));
}

const POSITIONS = [['tl', 'Top left', 4, 5], ['tc', 'Top', null, 5], ['tr', 'Top right', -4, 5], ['bl', 'Bottom left', 4, -6], ['bc', 'Bottom', null, -6], ['br', 'Bottom right', -4, -6], ['c', 'Middle', null, null]];
function place(item, key) {
  const p = POSITIONS.find(([k]) => k === key);
  if (!p) return;
  const [, , x, y] = p;
  item.left = x == null ? (100 - item.width) / 2 : x >= 0 ? x : 100 - item.width + x;
  item.top = y == null ? (100 - item.height) / 2 : y >= 0 ? y : 100 - item.height + y;
}

function add(body, o) {
  const row = el('div', 'flex flex-wrap gap-2');
  const at = () => { const t = o.now(); return { start: t, end: Math.min(o.seconds, t + 5) }; };
  // Every new item goes where it covers nothing else on screen at that time (placeItem).
  const push = (item) => o.update((e) => { e.overlays.push(placeItem(item, e)); });
  const addText = btn('+ Text', { attr: 'data-add-text' }); addText.addEventListener('click', () => push(newOverlay('text', at())));
  const sender = o.sender || {};
  const addLower = btn('+ Name and title', { attr: 'data-add-lower' });
  addLower.addEventListener('click', () => push(newOverlay('lower', { ...at(), ...(sender.name ? { text: sender.name } : {}), ...(sender.title || sender.name ? { title: sender.title || '' } : {}) })));
  row.append(addText, addLower);
  const picOpts = { removeBackground: false, sharpen: false };
  const addPic = (kind) => filePick(kind === 'logo' ? '+ Logo' : '+ Picture', 'image/*', async (file) => {
    const src = await o.actions.picture(file, { removeBackground: picOpts.removeBackground, sharpen: picOpts.sharpen ? 0.6 : 0, maxSize: kind === 'logo' ? 600 : 1600 });
    if (src) push(newOverlay(kind, { ...(kind === 'logo' ? { start: 0, end: o.seconds } : at()), src }));
  }, `data-add-${kind}`);
  row.append(addPic('logo'), addPic('image'));
  body.appendChild(row);
  const opts = el('div', 'flex flex-wrap gap-4');
  opts.append(
    check('Remove the picture’s background (BG0, in your browser)', false, (on) => { picOpts.removeBackground = on; }, 'data-add-remove-bg'),
    check('Sharpen', false, (on) => { picOpts.sharpen = on; }),
  );
  body.appendChild(opts);
  const stickers = el('div', 'flex flex-wrap items-center gap-1.5');
  stickers.appendChild(el('span', 'mr-1 text-xs text-white/55', 'Animated stickers:'));
  STICKERS.forEach((s) => {
    const b = btn(s.name); b.setAttribute('data-add-sticker', s.name);
    b.addEventListener('click', () => push(newOverlay('sticker', { ...at(), src: s.src, name: s.name, end: Math.min(o.seconds, o.now() + 3) })));
    stickers.appendChild(b);
  });
  body.append(stickers, presetsRow(o, push), note('Write {{firstname}} or {{company}} in a text and each prospect sees their own: those texts are added to every prospect’s video, not burned in.'));
  o.edit.overlays.forEach((item, i) => body.appendChild(overlayCard(item, i, o)));
}

// Saved kits of text and graphics (kept in this browser only): save what is on the video, add it to another one.
function presetsRow(o, push) {
  const wrap = el('div', 'flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3');
  wrap.setAttribute('data-overlay-presets', '');
  const msg = el('p', 'text-[11px] text-white/55'); msg.setAttribute('role', 'status');
  const head = el('div', 'flex flex-wrap items-center gap-2');
  head.appendChild(el('span', 'text-xs font-bold text-white/70', 'Saved presets'));
  const save = btn('Save these as a preset', { attr: 'data-preset-save' });
  save.disabled = !o.edit.overlays.length;
  save.addEventListener('click', () => {
    const name = window.prompt('Name this preset (kept in this browser only):', 'My intro kit');
    if (name == null) return;
    const r = savePreset(name, o.edit.overlays);
    msg.textContent = r.ok ? `Saved “${r.preset.name}”.${r.skipped ? ` ${r.skipped} item${r.skipped === 1 ? ' was' : 's were'} left out (still uploading or not reusable).` : ''}` : r.reason;
    if (r.ok) o.update(() => {});
  });
  head.appendChild(save);
  wrap.appendChild(head);
  const list = listPresets();
  if (!list.length) wrap.appendChild(el('p', 'text-[11px] text-white/45', 'Nothing saved yet. Add text and graphics, then save them to use again on your next video.'));
  list.forEach((p) => {
    const row = el('div', 'flex items-center gap-2 text-xs');
    row.setAttribute('data-preset', p.id);
    const use = btn(`Add “${p.name}” (${p.items.length})`, { attr: 'data-preset-use' });
    use.addEventListener('click', () => {
      const items = applyPreset(p, { at: o.now(), seconds: o.seconds });
      if (!items.length) { msg.textContent = 'Nothing from this preset fits before the end of the video.'; return; }
      o.update((e) => { items.forEach((it) => e.overlays.push(it)); });
    });
    const del = btn('Delete', { attr: 'data-preset-delete' });
    del.setAttribute('aria-label', `Delete the preset ${p.name}`);
    del.addEventListener('click', () => {
      if (!deletePreset(p.id)) { msg.textContent = `Could not delete “${p.name}”: this browser would not save the change. Try again.`; return; }
      msg.textContent = `Deleted “${p.name}”.`; o.update(() => {});
    });
    row.append(use, del);
    wrap.appendChild(row);
  });
  wrap.appendChild(msg);
  return wrap;
}

function overlayCard(item, i, o) {
  const card = el('div', 'flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3');
  card.setAttribute('data-overlay', item.kind);
  const change = (fn, soft) => o.update((e) => { fn(e.overlays[i]); }, { soft });
  const head = el('div', 'flex items-center gap-2 text-xs');
  const label = { text: 'Text', lower: 'Name and title', logo: 'Logo', image: 'Picture', sticker: `Sticker: ${item.name || ''}` }[item.kind];
  head.append(el('span', 'font-bold text-white/85', label));
  if (isPersonal(item)) head.appendChild(el('span', 'rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] text-white', 'Personal'));
  const del = btn('Remove'); del.classList.add('ml-auto');
  del.addEventListener('click', () => o.update((e) => { e.overlays.splice(i, 1); }));
  head.appendChild(del);
  card.appendChild(head);
  card.appendChild(overlapNote(item, o, (e) => { e.overlays[i] = placeItem(e.overlays[i], e); }));
  if (item.kind === 'text' || item.kind === 'lower') {
    const t = el('input', 'w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-sm text-white'); t.value = item.text || '';
    t.setAttribute('data-overlay-text', '');
    t.addEventListener('change', () => change((x) => { x.text = t.value.slice(0, 120); }));
    card.appendChild(t);
    if (item.kind === 'lower') {
      const s = el('input', 'w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-sm text-white'); s.value = item.title || '';
      s.addEventListener('change', () => change((x) => { x.title = s.value.slice(0, 120); }));
      card.appendChild(s);
    }
    const col = el('input', 'h-7 w-12 rounded border border-white/10 bg-transparent'); col.type = 'color'; col.value = item.color || '#ffffff';
    col.addEventListener('change', () => change((x) => { x.color = col.value; }));
    const colRow = el('div', 'flex items-center gap-3 text-xs'); colRow.append(el('span', 'text-white/55', 'Colour'), col);
    if (item.kind === 'text') colRow.appendChild(check('Dark box behind', item.background, (on) => change((x) => { x.background = on; })));
    card.appendChild(colRow);
    if (item.kind === 'text') card.appendChild(slider('Text size', item.size || 5, { min: 3, max: 10, step: 0.5, show: (v) => v.toFixed(1), attr: 'data-overlay-size' }, (v, soft) => change((x) => { x.size = v; }, soft)));
  }
  if (item.kind !== 'lower') card.appendChild(choices('', POSITIONS.map(([k, n]) => [k, n]), '', (k) => change((x) => place(x, k))));
  if (item.kind !== 'lower' && item.kind !== 'text') card.appendChild(slider('Size', item.width, { min: 5, max: 60, step: 1, show: (v) => `${Math.round(v)}%` }, (v, soft) => change((x) => { const r = x.height / x.width; x.width = v; x.height = v * r; }, soft)));
  card.appendChild(timeRange(item, o, (k, v) => o.update((e) => {
    const x = e.overlays[i]; x[k] = v; if (x.end <= x.start) x.end = x.start + 0.5;
    // Moved to a time where it would cover something: find it a free spot.
    if (overlapsOf(x, e).length) e.overlays[i] = placeItem(x, e);
  })));
  return card;
}

/** "Overlaps …" with a Fix position button, or nothing. */
function overlapNote(item, o, fix) {
  const hits = overlapsOf(item, o.edit);
  const row = el('div', hits.length ? 'flex flex-wrap items-center gap-2 rounded-lg bg-amber-400/10 px-3 py-2 text-[11px] text-amber-200' : 'hidden');
  if (!hits.length) return row;
  row.setAttribute('data-overlaps', '');
  row.appendChild(el('span', '', `Overlaps ${hits.slice(0, 2).join(' and ')}${hits.length > 2 ? ` and ${hits.length - 2} more` : ''}.`));
  const b = btn('Fix position', { attr: 'data-fix-position' });
  b.addEventListener('click', () => o.update(fix));
  row.appendChild(b);
  return row;
}

function broll(body, o) {
  const at = () => { const t = o.now(); return { start: t, end: Math.min(o.seconds, t + 4) }; };
  const push = (item) => o.update((e) => { e.broll.push(item); });
  const row = el('div', 'flex flex-wrap gap-2');
  const fixBroll = (i) => (e) => { e.broll[i] = placeItem(e.broll[i], e); };
  row.append(
    filePick('+ Clip', 'video/*', async (file) => { const src = await o.actions.upload(file); if (src) push(newBroll('video', { ...at(), src, name: file.name })); }, 'data-broll-clip'),
    filePick('+ Picture', 'image/*', async (file) => { const src = await o.actions.picture(file, { maxSize: 1920 }); if (src) push(newBroll('image', { ...at(), src, name: file.name })); }, 'data-broll-picture'),
  );
  const site = btn('+ Their website', { attr: 'data-broll-website' });
  site.addEventListener('click', () => push(newBroll('website', { ...at(), name: 'Their website' })));
  row.appendChild(site);
  body.append(row, note('B-roll shows over your video for a few seconds: full screen, or small in a corner while you keep talking. “Their website” shows each prospect their own site, scrolling (captured with Playwright when you generate).'));
  o.edit.broll.forEach((b, i) => {
    const card = el('div', 'flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3');
    card.setAttribute('data-broll', b.kind);
    const head = el('div', 'flex items-center gap-2 text-xs');
    head.append(el('span', 'font-bold text-white/85', b.kind === 'website' ? 'Their website' : b.name || (b.kind === 'video' ? 'Clip' : 'Picture')));
    if (isPersonal(b)) head.appendChild(el('span', 'rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] text-white', 'Personal'));
    const del = btn('Remove'); del.classList.add('ml-auto');
    del.addEventListener('click', () => o.update((e) => { e.broll.splice(i, 1); }));
    head.appendChild(del);
    card.append(
      head,
      overlapNote(b, o, fixBroll(i)),
      choices('', [['full', 'Full screen'], ['pip', 'In a corner']], b.mode, (k) => o.update((e) => { e.broll[i].mode = k; if (k === 'pip') e.broll[i] = placeItem(e.broll[i], e); }), 'data-broll-mode'),
      timeRange(b, o, (k, v) => o.update((e) => {
        const x = e.broll[i]; x[k] = v; if (x.end <= x.start) x.end = x.start + 0.5;
        if (overlapsOf(x, e).length) e.broll[i] = placeItem(x, e);
      })),
    );
    body.appendChild(card);
  });
}

function chapters(body, o) {
  body.appendChild(note('Chapters show under the video on the prospect’s page; clicking one jumps there. They are made from your captions (where you pause between topics).'));
  const mk = btn(o.chapters.length ? 'Make them again' : 'Make chapters', { primary: !o.chapters.length, attr: 'data-chapters-make' });
  mk.disabled = !o.lines.length;
  mk.addEventListener('click', () => o.actions.makeChapters());
  body.appendChild(mk);
  if (!o.lines.length) body.appendChild(note('Make captions first (the Captions tab).'));
  o.chapters.forEach((c, i) => {
    const row = el('div', 'flex items-center gap-2 text-xs');
    row.setAttribute('data-chapter', String(i));
    const t = el('input', 'flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-sm text-white'); t.value = c.title;
    t.addEventListener('change', () => { const list = o.chapters.map((x) => ({ ...x })); list[i].title = t.value.slice(0, 80) || list[i].title; o.setChapters(list); });
    const rm = btn('Remove');
    rm.addEventListener('click', () => o.setChapters(o.chapters.filter((_, j) => j !== i)));
    row.append(el('span', 'w-12 tabular-nums text-white/55', fmt(c.startMs / 1000)), t, rm);
    body.appendChild(row);
  });
}

// A suggestion for this device, from what the browser says about itself. Choosing sets the file size, and the number of
// frames "Suggest best moments" looks at; it is remembered in this browser only.
function devicePresets(o) {
  const wrap = el('div', 'flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3');
  wrap.setAttribute('data-device-presets', '');
  const rec = recommendPreset();
  const now = chosenPreset();
  wrap.appendChild(el('p', 'text-xs text-white/70', `Suggested for this device: ${PERF_PRESETS[rec.id].label}. ${rec.reason}`));
  const row = el('div', 'flex flex-wrap gap-2');
  Object.entries(PERF_PRESETS).forEach(([id, p]) => {
    const b = btn(p.label, { selected: now === id, attr: 'data-device-preset' });
    b.dataset.devicePreset = id; b.setAttribute('aria-pressed', String(now === id)); b.title = p.about;
    b.addEventListener('click', () => { choosePreset(id); o.update((e) => { e.quality = p.quality; }); });
    row.appendChild(b);
  });
  wrap.appendChild(row);
  wrap.appendChild(el('p', 'text-[11px] text-white/45', PERF_PRESETS[now].about));
  return wrap;
}

// Format, resolution, frame rate and the estimated file size. Only what this browser can encode is offered (o.exportInfo()).
function outputChoices(body, o) {
  const info = o.exportInfo?.();
  if (!info) return;
  const set = (patch) => o.update((e) => { e.output = { ...e.output, ...patch }; });
  const wrap = el('div', 'flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3');
  wrap.setAttribute('data-export-output', '');
  const formats = EXPORT_FORMATS.map((f) => [f.id, `${f.label}${info.support && info.support.formats[f.id]?.ok === false ? ' (not in this browser)' : ''}`]);
  wrap.append(
    choices('Format', formats.filter(([id]) => !info.support || info.support.formats[id]?.ok !== false || id === info.output.format), info.output.format, (k) => set({ format: k }), 'data-export-format'),
    choices('Resolution', EXPORT_RESOLUTIONS, info.output.resolution, (k) => set({ resolution: k }), 'data-export-resolution'),
    choices('Frame rate', EXPORT_FPS.map((f) => [String(f), `${f} fps`]), String(info.output.fps), (k) => set({ fps: Number(k) }), 'data-export-fps'),
  );
  const size = el('p', 'text-xs text-white/70', `${info.size.width}×${info.size.height}, ${fmt(info.seconds)} long: up to about ${formatBytes(info.estimate.bytes)}. A quiet picture comes out smaller.`);
  size.setAttribute('data-export-estimate', '');
  wrap.appendChild(size);
  const chosen = info.support?.formats[info.output.format];
  if (chosen && !chosen.ok) wrap.appendChild(el('p', 'text-[11px] text-amber-300', `${chosen.reason} ${info.format !== info.output.format ? `${info.format.toUpperCase()} will be made instead.` : ''}`));
  info.warnings.forEach((w) => { const p = el('p', `text-[11px] ${w.severity === 'blocker' ? 'text-red-300' : 'text-amber-300'}`, w.message); p.setAttribute('data-export-warning', w.id); p.setAttribute('role', 'status'); wrap.appendChild(p); });
  wrap.appendChild(note('Rendered and encoded in this browser (WebCodecs); nothing is uploaded for it and nothing paid is used. Louder sound, noise removal, speed and the file-size presets below finish with FFmpeg and always make an MP4.'));
  body.appendChild(wrap);
}

function exportTab(body, o) {
  outputChoices(body, o);
  body.append(
    devicePresets(o),
    choices('File size', QUALITY.map(([k, n]) => [k, n]), o.edit.quality, (k) => o.update((e) => { e.quality = k; }), 'data-export-quality'),
    note('Small file and High quality re-encode the result with FFmpeg in your browser (H.264 MP4); Standard keeps the render as it is.'),
  );
}
