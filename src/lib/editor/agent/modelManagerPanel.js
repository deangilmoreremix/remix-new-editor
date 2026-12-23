/**
 * "Model manager" section of the Smart Speech window: what this browser can run, what is stored (per model, with Delete), the storage
 * limit, the run mode, and the pinned Supertonic download with progress, Cancel, Retry and resume. Logic is in modelManager.js.
 */
import {
  detectBrowserCapabilities, RUN_MODES, getRunMode, setRunMode, getCacheLimitMB, setCacheLimitMB, listStorage, totalBytes, deleteModel,
  PACKS, downloadPack, isCached, partialBytes, fmtBytes,
} from './modelManager.js';

const state = { open: false, caps: null, rows: null, status: '', error: '', busy: '', progress: null, controller: null, partial: 0, cached: false, warm: {} };

async function refresh(redraw) {
  const pack = PACKS.supertonic;
  state.rows = await listStorage();
  state.cached = await isCached(pack).catch(() => false);
  state.partial = state.cached ? 0 : (await Promise.all(pack.files.map((f) => partialBytes(f.url)))).reduce((a, b) => a + b, 0);
  redraw();
}

const ICON = (ok) => (ok ? 'yes' : 'no');
const capRow = (esc, k, label, value) => `<li data-mm-cap="${esc(k)}" data-value="${esc(String(value))}"><span>${esc(label)}</span> <b>${esc(String(value))}</b></li>`;

export function modelManagerHtml(storage, esc) {
  if (!state.open) return '<button type="button" class="speech-modal__ghost" data-act="mm-toggle" data-testid="mm-toggle">Model manager: downloads, storage, run mode</button>';
  const c = state.caps;
  const pack = PACKS.supertonic;
  const mode = getRunMode(storage);
  const limit = getCacheLimitMB(storage);
  const total = state.rows ? totalBytes(state.rows) : 0;
  const pct = state.progress ? Math.round((state.progress.loaded / state.progress.total) * 100) : 0;
  return `<section class="speech-modal__worker" aria-label="Model manager" data-testid="model-manager">
    <p class="speech-modal__note">Models run on this device, in their own workers. Nothing is downloaded until you agree, and every download shows its size first.</p>
    <details open><summary>This browser can run</summary>
      ${c ? `<ul class="speech-modal__caps" data-mm-caps>
        ${capRow(esc, 'webgpu', 'WebGPU', ICON(c.webgpu))}${capRow(esc, 'wasm', 'WebAssembly', ICON(c.wasm))}${capRow(esc, 'simd', 'WASM SIMD', ICON(c.wasmSimd))}${capRow(esc, 'threads', 'WASM threads', ICON(c.wasmThreads))}
        ${capRow(esc, 'cores', 'CPU cores', c.cpuCores ?? 'unknown')}${capRow(esc, 'memory', 'Device memory (GB)', c.deviceMemoryGB ?? 'unknown')}
        ${capRow(esc, 'encoder-h264', 'H.264 encoder', ICON(c.encoders.h264))}${capRow(esc, 'encoder-aac', 'AAC encoder', ICON(c.encoders.aac))}${capRow(esc, 'encoder-recorder', 'MediaRecorder', ICON(c.encoders.mediaRecorder))}
        ${capRow(esc, 'storage-quota', 'Storage quota (MB)', c.storage.quotaMB ?? 'unknown')}${capRow(esc, 'storage-used', 'Storage used (MB)', c.storage.usageMB ?? 'unknown')}${capRow(esc, 'opfs', 'Private file storage', ICON(c.storage.opfs))}
      </ul>` : '<small>Checking this browser…</small>'}
    </details>
    <label class="speech-modal__field"><span>Run mode</span>
      <select data-mm="mode" data-testid="mm-mode">${Object.entries(RUN_MODES).map(([id, m]) => `<option value="${id}"${id === mode ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select></label>
    <small data-mm-mode-note>${esc(RUN_MODES[mode].note)}</small>
    <div class="speech-modal__row">
      <label class="speech-modal__field"><span>Storage limit (MB, 0 = none)</span><input type="number" min="0" step="50" data-mm="limit" data-testid="mm-limit" value="${limit}"/></label>
      <button type="button" class="speech-modal__btn" data-act="mm-save-limit">Save limit</button>
      <button type="button" class="speech-modal__ghost" data-act="mm-release">Release loaded models</button>
    </div>
    <h4>Stored models <small data-mm-total="${total}">${esc(fmtBytes(total))}${limit ? ` of ${limit} MB` : ''}</small></h4>
    <ul class="speech-modal__caps" data-mm-rows>
      ${(state.rows || []).map((r) => `<li data-mm-row="${esc(r.id)}" data-bytes="${r.bytes}"><span>${esc(r.label)}</span> <b>${esc(fmtBytes(r.bytes))}</b> <small>${r.files} file${r.files === 1 ? '' : 's'}</small>
        <button type="button" class="speech-modal__ghost" data-act="mm-delete" data-id="${esc(r.id)}">Delete</button></li>`).join('') || '<li data-mm-empty>No models stored in this browser.</li>'}
    </ul>
    <h4>${esc(pack.label)}</h4>
    <small data-mm-pack-status="${state.cached ? 'ready' : state.partial ? 'partial' : 'missing'}">${esc(`About ${pack.sizeMB} MB · pinned revision ${pack.revision.slice(0, 10)} · each file is checked against its SHA-256`)}
      · ${state.cached ? 'downloaded' : state.partial ? `interrupted, ${fmtBytes(state.partial)} kept (it will continue from there)` : 'not downloaded'}</small>
    ${state.progress ? `<progress max="100" value="${pct}" data-mm-progress="${pct}"></progress> <small data-mm-progress-text>${esc(`${fmtBytes(state.progress.loaded)} of ${fmtBytes(state.progress.total)} · ${state.progress.file || ''}`)}</small>` : ''}
    <div class="speech-modal__row">
      <button type="button" class="speech-modal__btn" data-act="mm-download" data-testid="mm-download"${state.busy ? ' disabled' : ''}>${state.partial && !state.cached ? 'Continue download' : 'Download'}</button>
      <button type="button" class="speech-modal__ghost" data-act="mm-cancel"${state.busy === 'download' ? '' : ' disabled'}>Cancel</button>
      <button type="button" class="speech-modal__ghost" data-act="mm-warm" data-engine="supertonic"${state.busy ? ' disabled' : ''}>Warm up</button>
    </div>
    <small role="status" data-mm-status>${esc(state.status)}</small>
    ${state.error ? `<p class="speech-modal__errors" role="alert" data-mm-error>${esc(state.error)}
      <span class="speech-modal__row"><button type="button" class="speech-modal__btn" data-act="mm-download" data-testid="mm-retry">Try again</button>
      <button type="button" class="speech-modal__ghost" data-act="mm-delete-partial">Delete the unfinished download</button>
      <button type="button" class="speech-modal__ghost" data-act="mm-toggle">Close and pick another engine</button></span></p>` : ''}
    <div class="speech-modal__row"><button type="button" class="speech-modal__ghost" data-act="mm-toggle">Close</button></div>
  </section>`;
}

export async function modelManagerAction(act, el, { storage, redraw, root }) {
  if (act === 'mm-toggle') {
    state.open = !state.open;
    redraw();
    if (state.open) { state.caps = await detectBrowserCapabilities(); await refresh(redraw); }
    return true;
  }
  if (act === 'mm-save-limit') {
    const n = setCacheLimitMB(root.querySelector('[data-mm="limit"]').value, storage);
    state.status = n ? `Storage limit set to ${n} MB.` : 'No storage limit.'; redraw(); return true;
  }
  if (act === 'mm-delete') {
    const row = (state.rows || []).find((r) => r.id === el.dataset.id);
    if (!row) return true;
    if (!globalThis.confirm?.(`Delete ${row.label} (${fmtBytes(row.bytes)})? It downloads again the next time you use it.`)) return true;
    await deleteModel(row); state.status = `Deleted ${row.label}.`; await refresh(redraw); return true;
  }
  if (act === 'mm-delete-partial') {
    const c = await caches.open('remix-model-partials'); for (const k of await c.keys()) await c.delete(k);
    state.error = ''; state.status = 'Unfinished download deleted.'; await refresh(redraw); return true;
  }
  if (act === 'mm-release') {
    const { terminateLocalAI } = await import('../ml/mlClient.js'); terminateLocalAI();
    state.status = 'Loaded models released from memory (the files stay stored).'; redraw(); return true;
  }
  if (act === 'mm-cancel') { state.controller?.abort(); return true; }
  if (act === 'mm-download') {
    if (state.busy) return true;
    const pack = PACKS.supertonic;
    if (!state.cached && !globalThis.confirm?.(`Download ${pack.label}? About ${pack.sizeMB} MB, once. It is kept in this browser and runs on this device.`)) { state.status = 'Download not started.'; redraw(); return true; }
    state.busy = 'download'; state.error = ''; state.status = 'Downloading…'; state.controller = new AbortController(); redraw();
    try {
      const r = await downloadPack(pack, { signal: state.controller.signal, onProgress: (p) => { state.progress = p; const bar = root.querySelector('[data-mm-progress]'); if (bar) { bar.value = Math.round((p.loaded / p.total) * 100); bar.dataset.mmProgress = String(bar.value); const t = root.querySelector('[data-mm-progress-text]'); if (t) t.textContent = `${fmtBytes(p.loaded)} of ${fmtBytes(p.total)} · ${p.file || ''}`; } else redraw(); } });
      state.status = r.reused === pack.files.length ? 'Already downloaded, reused.' : `Downloaded${r.resumedFrom ? ` (continued from ${fmtBytes(r.resumedFrom)})` : ''} and verified.`;
    } catch (e) {
      state.status = '';
      state.error = e?.name === 'AbortError' ? '' : String(e?.message || e);
      if (e?.name === 'AbortError') state.status = 'Cancelled. What was downloaded is kept, so Continue picks up from there.';
    }
    state.busy = ''; state.progress = null; state.controller = null;
    await refresh(redraw); return true;
  }
  if (act === 'mm-warm') {
    if (state.busy) return true;
    const pack = PACKS.supertonic;
    if (!state.cached && !globalThis.confirm?.(`Warming up loads ${pack.label}, about ${pack.sizeMB} MB to download once. Continue?`)) return true;
    state.busy = 'warm'; state.error = ''; state.status = 'Warming up…'; redraw();
    const t0 = performance.now();
    try {
      const { runSupertonicTask } = await import('../ml/mlClient.js');
      await runSupertonicTask('preload', {}, { onProgress: (p) => { state.status = `Warming up… ${Math.round((p.progress || 0) * 100)}%`; const s = root.querySelector('[data-mm-status]'); if (s) s.textContent = state.status; } });
      state.warm.supertonic = Math.round(performance.now() - t0);
      state.status = `Supertonic is loaded and ready (${(state.warm.supertonic / 1000).toFixed(1)} s).`;
    } catch (e) { state.status = ''; state.error = String(e?.message || e); }
    state.busy = ''; await refresh(redraw); return true;
  }
  return false;
}

export function modelManagerInput(e, { storage, redraw }) {
  if (e.target?.dataset?.mm === 'mode') { setRunMode(e.target.value, storage); redraw(); return true; }
  return false;
}
