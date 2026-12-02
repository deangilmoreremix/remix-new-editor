/**
 * Free Photo Editor: a full-screen, layered, non-destructive editor that runs entirely in the browser.
 *
 *   import { openPhotoEditor } from './components/photo-editor/index.js';
 *   const handle = openPhotoEditor({ imageUrl, imageBlob, title, onDone, onCancel });
 *   handle.close();
 *
 * onDone({ blob, type, width, height, projectJson }) receives the exported picture (format/quality
 * from the Export tab, PNG by default) and the editable project as a JSON string.
 */
import { h, button } from './dom.js';
import { ICONS } from './icons.js';
import { injectStyles } from './styles.js';
import { createEditor } from './editor.js';
import { createUi } from './uiState.js';
import { createStage } from './stage.js';
import { createToolRail, createOptionsBar } from './toolbar.js';
import { createPanels } from './panels.js';
import { selectedLayer } from './model.js';
import { CANVAS_PRESETS } from './collage.js';
import { loadAutosave } from './persist.js';
import { saveProjectFile, openProjectFile, pickFiles, IMAGE_ACCEPT, downloadBlob, exportFilename } from './actions.js';

const isTyping = (t) => t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !['range', 'checkbox', 'color', 'button'].includes(t.type)) || t.tagName === 'SELECT' || t.isContentEditable);
const KEY_TOOLS = { v: 'move', c: 'crop', b: 'brush', e: 'eraser', m: 'mask', t: 'text', r: 'rect', o: 'ellipse', l: 'line', a: 'arrow', h: 'highlighter', x: 'remove', j: 'retouch', s: 'select', w: 'wand', k: 'pickobject' };

export function openPhotoEditor({ imageUrl, imageBlob, title, onDone, onCancel } = {}) {
  injectStyles();
  const editor = createEditor({ title: title || 'Photo' });
  const ui = createUi();
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const root = h('div', { class: 'pe-root', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Photo editor' });
  const stage = createStage(editor, ui);
  const busyEl = h('div', { class: 'pe-busy', hidden: true });
  let busyCount = 0; let busyMsg = '';
  const setBusy = (on, msg) => { busyCount = Math.max(0, busyCount + (on ? 1 : -1)); if (msg) busyMsg = msg; busyEl.hidden = busyCount === 0; busyEl.textContent = busyMsg; };
  let closed = false;
  let toastEl = null; let toastTimer = null;

  // ── panels ────────────────────────────────────────────────────────────
  async function addFiles(files, opts = {}) {
    const list = [...(files || [])];
    for (const f of list) {
      try {
        if (/\.json$/i.test(f.name) || f.type === 'application/json') { await openProjectFile(editor, f); stage.fit(); continue; }
        if (!/^image\//.test(f.type) && !/\.(png|jpe?g|webp|avif|gif|bmp|psd|tiff?|heic|heif)$/i.test(f.name)) { editor.toast(`"${f.name}" is not a picture.`, 'error'); continue; }
        const wasEmpty = editor.isEmpty();
        setBusy(true, 'Loading picture…');
        try { await editor.addImageFile(f, opts); } finally { setBusy(false); }
        if (wasEmpty) stage.fit();
      } catch (e) { editor.toast(e.message || `Could not open "${f.name}".`, 'error'); }
    }
  }
  const ctx = { addFiles, busy: setBusy, fit: () => stage.fit(), fitSoon: () => {} };
  const panels = createPanels(editor, ui, ctx);
  const rail = createToolRail(ui);
  const opts = createOptionsBar(editor, ui, stage);

  // ── top bar ───────────────────────────────────────────────────────────
  const zoomLbl = h('span', { class: 'pe-zoom' }, '100%');
  const undoBtn = h('button', { type: 'button', class: 'pe-btn pe-icon', title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', html: ICONS.undo });
  const redoBtn = h('button', { type: 'button', class: 'pe-btn pe-icon', title: 'Redo (Ctrl+Shift+Z)', 'aria-label': 'Redo', html: ICONS.redo });
  undoBtn.addEventListener('click', () => { document.activeElement?.blur?.(); editor.undo(); });
  redoBtn.addEventListener('click', () => { document.activeElement?.blur?.(); editor.redo(); });
  const holdBtn = h('button', { type: 'button', class: 'pe-btn', title: 'Hold to see the original (before your edits)' }, 'Hold: Before');
  const splitBtn = button('Compare', () => { ui.compare.mode = ui.compare.mode === 'split' ? 'off' : 'split'; ui.emit('compare'); syncTop(); }, { title: 'Before / after slider' });
  const startHold = (e) => { if (!editor.baseline) { editor.toast('Nothing to compare yet.'); return; } e.preventDefault(); holdBtn.setPointerCapture?.(e.pointerId); ui.compare.mode = 'hold'; ui.emit('compare'); };
  const endHold = () => { if (ui.compare.mode === 'hold') { ui.compare.mode = 'off'; ui.emit('compare'); } };
  holdBtn.addEventListener('pointerdown', startHold);
  holdBtn.addEventListener('pointerup', endHold);
  holdBtn.addEventListener('pointercancel', endHold);
  holdBtn.addEventListener('lostpointercapture', endHold);

  const doneBtn = button(onDone ? 'Use this image' : 'Download', () => finish(), { cls: 'pe-primary' });
  const top = h('header', { class: 'pe-top' },
    button('', () => cancel(), { cls: 'pe-icon', title: 'Close editor' }),
    h('span', { class: 'pe-title' }, title || 'Photo editor'),
    undoBtn, redoBtn,
    h('span', { class: 'pe-sep' }),
    button('−', () => stage.zoomBy(1 / 1.25), { cls: 'pe-icon', title: 'Zoom out (-)' }), zoomLbl,
    button('+', () => stage.zoomBy(1.25), { cls: 'pe-icon', title: 'Zoom in (+)' }),
    button('Fit', () => stage.fit(), { title: 'Fit to screen (0)' }),
    button('100%', () => stage.zoom100(), { cls: 'pe-hide-sm', title: 'Actual pixels (1)' }),
    h('span', { class: 'pe-sep' }),
    holdBtn, splitBtn,
    h('span', { class: 'pe-sp' }),
    button('Open project', async () => { const [f] = await pickFiles('.json,application/json'); if (f) await addFiles([f]); }, { cls: 'pe-hide-sm' }),
    button('Save project', async () => { try { await saveProjectFile(editor); editor.toast('Project saved.'); } catch (e) { editor.toast(e.message, 'error'); } }, { cls: 'pe-hide-sm' }),
    button('Export…', () => panels.setTab('export'), { cls: 'pe-hide-sm' }),
    doneBtn,
  );
  top.firstChild.innerHTML = ICONS.x;
  function syncTop() {
    undoBtn.disabled = !editor.canUndo; redoBtn.disabled = !editor.canRedo;
    splitBtn.classList.toggle('pe-on', ui.compare.mode === 'split');
    zoomLbl.textContent = `${Math.round(ui.view.zoom * 100)}%`;
    doneBtn.disabled = editor.isEmpty();
  }

  // ── empty state ───────────────────────────────────────────────────────
  const empty = h('div', { class: 'pe-empty' });
  const restoreBtn = button('Restore last session', async () => {
    const rec = await loadAutosave();
    if (!rec) return;
    try { await editor.loadProject(rec.json); stage.fit(); } catch (e) { editor.toast(`Could not restore: ${e.message}`, 'error'); }
  }, { hidden: true });
  restoreBtn.hidden = true;
  loadAutosave().then((rec) => { if (rec && !closed) { restoreBtn.hidden = false; restoreBtn.textContent = `Restore last session (${new Date(rec.savedAt).toLocaleString()})`; } });
  const urlIn = h('input', { class: 'pe-input', type: 'url', placeholder: 'or paste an image URL…' });
  urlIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') loadUrl(); });
  async function loadUrl() { const u = urlIn.value.trim(); if (!u) return; setBusy(true, 'Loading picture…'); try { await editor.addImageUrl(u); stage.fit(); } catch (e) { editor.toast(e.message || 'Could not load that image.', 'error'); } finally { setBusy(false); } }
  const blankSel = h('select', { class: 'pe-input', 'aria-label': 'Blank canvas size' }, CANVAS_PRESETS.filter((p) => p.w).map((p) => h('option', { value: `${p.w}x${p.h}` }, p.label)));
  empty.append(h('div', { class: 'pe-card' },
    h('h2', null, 'Free Photo Editor'),
    h('p', { class: 'pe-hint' }, 'Drop photos here, paste from the clipboard, or choose files. Everything runs on your device: no uploads, no credits.'),
    h('div', { class: 'pe-row' }, button('Choose photos', async () => addFiles(await pickFiles(IMAGE_ACCEPT, true)), { cls: 'pe-primary' }), button('Open project…', async () => { const [f] = await pickFiles('.json,application/json'); if (f) await addFiles([f]); })),
    h('div', { style: { display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px' } }, urlIn, button('Load', loadUrl)),
    h('div', { class: 'pe-row' }, h('span', { class: 'pe-hint' }, 'Or start blank:'), blankSel, button('Blank canvas', () => { const [w, hh] = blankSel.value.split('x').map(Number); editor.setCanvas({ width: w, height: hh }); ui.blank = true; syncEmpty(); stage.fit(); })),
    restoreBtn,
  ));
  function syncEmpty() { empty.hidden = !editor.isEmpty() || !!ui.blank; if (!editor.isEmpty()) ui.blank = false; }

  // ── toast ─────────────────────────────────────────────────────────────
  function showToast({ message, kind }) {
    toastEl?.remove(); clearTimeout(toastTimer);
    toastEl = h('div', { class: `pe-toast${kind === 'error' ? ' pe-error' : ''}`, role: 'status' }, message);
    stage.el.append(toastEl);
    toastTimer = setTimeout(() => toastEl?.remove(), kind === 'error' ? 6000 : 2800);
  }

  stage.el.append(busyEl, empty);
  root.append(top, rail, opts, stage.el, panels.el);
  document.body.append(root);

  // ── wiring ────────────────────────────────────────────────────────────
  let rafPanel = 0;
  const refreshAll = () => { if (rafPanel) return; rafPanel = requestAnimationFrame(() => { rafPanel = 0; if (closed) return; panels.refresh(); syncTop(); syncEmpty(); }); };
  const offs = [
    editor.on('state', refreshAll), editor.on('render', refreshAll),
    editor.on('toast', showToast),
    editor.on('busy', (b) => { if (typeof b === 'boolean') { busyEl.hidden = !b && busyCount === 0; if (b) busyEl.textContent = 'Processing effects…'; } }),
    ui.on((t) => { if (t === 'view' || t === 'compare') syncTop(); }),
  ];
  syncTop(); syncEmpty();

  // keep pointer/click events inside the overlay so a host modal's document-level handlers never see them
  ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'contextmenu'].forEach((t) => root.addEventListener(t, (e) => e.stopPropagation()));

  // drag & drop / paste
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  root.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); empty.classList.add('pe-drag'); } });
  root.addEventListener('dragleave', (e) => { if (e.target === empty || e.target === root) empty.classList.remove('pe-drag'); });
  root.addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); empty.classList.remove('pe-drag'); addFiles(e.dataTransfer.files); });
  const onPaste = (e) => {
    if (isTyping(e.target)) return;
    const files = [...(e.clipboardData?.files || [])].filter((f) => /^image\//.test(f.type));
    if (files.length) { e.preventDefault(); e.stopPropagation(); addFiles(files); }
  };
  document.addEventListener('paste', onPaste, true);

  // keyboard
  const nudge = (dx, dy) => {
    const l = selectedLayer(editor.state);
    if (!l || l.locked) return;
    if (l.type === 'group') editor.moveGroup(l.id, dx, dy, { key: `nudge:${l.id}` });
    else editor.updateLayer(l.id, { x: l.x + dx, y: l.y + dy }, { key: `nudge:${l.id}` });
  };
  const onKey = (e) => {
    if (closed) return;
    if (!root.contains(e.target) && e.target !== document.body) { /* focus outside the editor (should not happen) */ }
    e.stopPropagation(); e.stopImmediatePropagation();
    const mod = e.ctrlKey || e.metaKey; const k = e.key;
    const kl = k.length === 1 ? k.toLowerCase() : k;
    if (e.type === 'keyup') { if (k === ' ') stage.setSpace(false); return; }
    const typing = isTyping(e.target);
    if (mod && kl === 'z') { e.preventDefault(); document.activeElement?.blur?.(); if (e.shiftKey) editor.redo(); else editor.undo(); return; }
    if (mod && kl === 'y') { e.preventDefault(); editor.redo(); return; }
    if (typing) { if (k === 'Escape') e.target.blur(); return; }
    const l = selectedLayer(editor.state);
    if (mod && kl === 's') { e.preventDefault(); saveProjectFile(editor).then(() => editor.toast('Project saved.')).catch((er) => editor.toast(er.message, 'error')); return; }
    if (mod && kl === 'a') { e.preventDefault(); if (e.shiftKey) editor.selectNone(); else editor.selectAll(); return; }
    if (mod && e.shiftKey && kl === 'i') { e.preventDefault(); editor.invertSelection(); return; }
    if (mod && kl === 'd') { e.preventDefault(); if (l) editor.duplicateLayer(l.id); return; }
    if (mod && kl === 'e') { e.preventDefault(); if (l) editor.mergeDown(l.id).catch((er) => editor.toast(er.message, 'error')); return; }
    if (mod && (kl === '=' || kl === '+')) { e.preventDefault(); stage.zoomBy(1.25); return; }
    if (mod && kl === '-') { e.preventDefault(); stage.zoomBy(1 / 1.25); return; }
    if (mod && kl === '0') { e.preventDefault(); stage.fit(); return; }
    if (mod) return;
    if (k === ' ') { e.preventDefault(); stage.setSpace(true); return; }
    if (k === 'Escape') { if (stage.cancelPolygon()) return; if (ui.tool === 'crop') ui.setTool('move'); else if (['select', 'wand'].includes(ui.tool) && editor.selection) editor.selectNone(); else editor.selectLayer(null); return; }
    if (k === 'Enter' && ui.tool === 'crop') { stage.applyCrop(); return; }
    if (k === 'Enter' && ui.tool === 'select' && ui.poly) { e.preventDefault(); stage.finishPolygon(); return; }
    if ((k === 'Delete' || k === 'Backspace') && ['select', 'wand'].includes(ui.tool) && editor.selection) { e.preventDefault(); editor.deleteSelection(); return; }
    if (k === 'Delete' || k === 'Backspace') { if (l) { e.preventDefault(); editor.removeLayer(l.id); } return; }
    if (k === '[' && l) { editor.moveLayer(l.id, -1); return; }
    if (k === ']' && l) { editor.moveLayer(l.id, 1); return; }
    if (k.startsWith('Arrow')) { e.preventDefault(); const d = e.shiftKey ? 10 : 1; nudge(k === 'ArrowLeft' ? -d : k === 'ArrowRight' ? d : 0, k === 'ArrowUp' ? -d : k === 'ArrowDown' ? d : 0); return; }
    if (kl === '+' || kl === '=') { stage.zoomBy(1.25); return; }
    if (kl === '-') { stage.zoomBy(1 / 1.25); return; }
    if (kl === '0') { stage.fit(); return; }
    if (kl === '1') { stage.zoom100(); return; }
    if (kl === 'r' && e.shiftKey) { ui.setTool('rounded'); return; }
    if (KEY_TOOLS[kl]) ui.setTool(KEY_TOOLS[kl]);
  };
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('keyup', onKey, true);

  // ── finishing ─────────────────────────────────────────────────────────
  function teardown() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('keyup', onKey, true);
    document.removeEventListener('paste', onPaste, true);
    offs.forEach((f) => f());
    stage.destroy(); editor.dispose();
    cancelAnimationFrame(rafPanel);
    root.remove();
    document.body.style.overflow = prevOverflow;
  }
  function cancel() {
    if (editor.canUndo && !window.confirm('Close the editor and discard your changes?')) return;
    teardown(); onCancel?.();
  }
  async function finish() {
    if (editor.isEmpty()) { editor.toast('Add a photo first.'); return; }
    setBusy(true, 'Exporting…');
    try {
      const out = await editor.exportImage(ui.exportOpts);
      if (!onDone) { downloadBlob(out.blob, exportFilename(title, out.type)); editor.toast(`Saved ${out.width} × ${out.height}px ${out.type.replace('image/', '').toUpperCase()}. ${out.note || ''}`); return; }
      const projectJson = await editor.exportProjectString();
      teardown();
      onDone({ blob: out.blob, type: out.type, width: out.width, height: out.height, projectJson });
    } catch (e) { editor.toast(e.message || 'Export failed.', 'error'); } finally { if (!closed) setBusy(false); }
  }

  // initial picture
  (async () => {
    try {
      if (imageBlob) { await editor.addImageBlob(imageBlob, { name: title || 'Photo' }); stage.fit(); }
      else if (imageUrl) { setBusy(true, 'Loading picture…'); await editor.addImageUrl(imageUrl, { name: title || 'Photo' }); stage.fit(); }
    } catch (e) { editor.toast(e.message || 'Could not load the picture.', 'error'); } finally { if (imageUrl) setBusy(false); }
  })();

  return { close: teardown, editor, ui };
}
