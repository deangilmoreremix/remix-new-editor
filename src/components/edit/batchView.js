// Edit Studio — Batch view: run ONE free tool over many pictures, on this device, and download the
// results one by one or as a ZIP. Pictures are processed one after the other (the engine does the
// pixel work in a Worker), and a picture that fails never stops the others.
import { FREE_ENGINE_TOOLS } from '../../lib/freeImageEdit/index.js';
import { runBatch, buildZip, uniqueName } from '../../lib/freeImageEdit/batch.js';
import { SPECIAL_FORMAT_EXT } from '../../lib/freeImageEdit/importFormats.js';

const BTN = 'text-xs font-bold px-3 py-2 rounded-xl border border-white/10 bg-white/5 text-white/80 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed';
const BTN_PRIMARY = 'text-sm font-black px-5 py-2.5 rounded-xl bg-primary text-black hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed';
const PANEL = 'bg-white/[0.03] border border-white/5 rounded-2xl p-4 flex flex-col gap-3';
const LABEL = 'text-[11px] font-bold text-secondary uppercase tracking-wider';

export const MAX_BATCH_FILES = 100;
const EXTRA_BATCH_SLUGS = ['compress-convert', 'remove-metadata'];

/** The tools a batch can run: every pixel tool, plus Compress & Convert and Remove Metadata. */
export function getBatchToolSlugs() {
  return FREE_ENGINE_TOOLS.filter((t) => t.kind === 'pixels' || EXTRA_BATCH_SLUGS.includes(t.slug)).map((t) => t.slug);
}

/** One-click "apply to all" settings for the most common batch jobs. */
export const BATCH_PRESETS = [
  { id: 'resize-1080', label: 'Resize all to 1080 px', slug: 'resize', values: { mode: 'Longest side in pixels', edge: 1080, noUpscale: true } },
  { id: 'resize-50', label: 'Resize all to 50%', slug: 'resize', values: { mode: 'Percent of original', percent: 50 } },
  { id: 'webp', label: 'Convert all to WebP', slug: 'compress-convert', values: { format: 'WebP', quality: 82 } },
  { id: 'jpeg', label: 'Convert all to JPEG', slug: 'compress-convert', values: { format: 'JPEG', quality: 85 } },
];

/** Is this file something we should try to open as a picture? */
export function isPictureFile(file) {
  return /^image\//i.test(file.type || '') || SPECIAL_FORMAT_EXT.test(file.name || '');
}

export function formatSize(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const STATUS_TEXT = { waiting: 'Waiting', running: 'Working…', done: 'Done', failed: 'Failed', cancelled: 'Cancelled' };
const STATUS_CLASS = { waiting: 'text-muted', running: 'text-primary', done: 'text-emerald-400', failed: 'text-red-400', cancelled: 'text-muted' };

/** Set a rendered control (as built by the Edit Studio control factories) to a value. */
function setControl(root, key, value) {
  const el = root.querySelector(`[data-control-key="${key}"]`);
  if (!el) return;
  if (el.tagName === 'BUTTON') { if ((el.getAttribute('aria-pressed') === 'true') !== !!value) el.click(); return; }
  el.value = String(value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * @param {object} deps
 * @param {(target: HTMLElement, tool: object) => { read: () => object }} deps.mountControls  renders the tool's controls (same renderer as the studio)
 * @param {() => void} deps.onBack
 * @param {(message: string, type?: string) => void} [deps.toast]
 */
export function createBatchView({ mountControls, onBack, toast = () => {} }) {
  const slugs = getBatchToolSlugs();
  const tools = slugs.map((s) => FREE_ENGINE_TOOLS.find((t) => t.slug === s));
  let files = []; // { id, file, name, status, error, srcUrl, blob, type, resultUrl, outName, note }
  let seq = 0;
  let running = false;
  let abort = null;
  let controls = null;
  let currentTool = tools[0];
  let lastRunSlug = tools[0].slug;

  const el = document.createElement('div');
  el.dataset.batchView = 'true';
  el.className = 'hidden px-4 md:px-8 pt-6 pb-10 flex-col gap-5';

  const top = document.createElement('div');
  top.className = 'flex flex-wrap items-center gap-3';
  const back = document.createElement('button');
  back.type = 'button'; back.dataset.batchBack = 'true'; back.className = BTN; back.textContent = '← All tools'; back.onclick = () => { if (!running) onBack(); };
  const heading = document.createElement('div');
  heading.innerHTML = '<h1 class="text-xl font-black text-white">Batch</h1><p class="text-xs text-muted">Run one free tool over many pictures. Free: runs on your device, nothing is uploaded.</p>';
  top.append(back, heading);

  const grid = document.createElement('div');
  grid.className = 'grid grid-cols-1 lg:grid-cols-[minmax(320px,420px)_1fr] gap-5 items-start';
  const left = document.createElement('div'); left.className = 'flex flex-col gap-4';
  const right = document.createElement('div'); right.className = 'flex flex-col gap-4';
  grid.append(left, right);

  // 1. pictures
  const pics = document.createElement('div'); pics.className = PANEL;
  const picsLabel = document.createElement('div'); picsLabel.className = LABEL; picsLabel.textContent = '1. Pictures';
  const drop = document.createElement('div');
  drop.dataset.batchDropzone = 'true';
  drop.className = 'flex flex-col items-center justify-center gap-2 text-center rounded-xl border-2 border-dashed border-white/15 bg-white/[0.02] px-4 py-8 cursor-pointer hover:border-primary/50 transition-colors';
  drop.setAttribute('role', 'button'); drop.tabIndex = 0;
  drop.setAttribute('aria-label', 'Add pictures: click to choose files or drop them here');
  drop.innerHTML = '<span class="text-sm font-bold text-white">Drop pictures here or click to choose</span><span class="text-[11px] text-muted">JPG, PNG, WebP, GIF, AVIF, BMP, TIFF and PSD (HEIC in browsers that can open it)</span>';
  const input = document.createElement('input');
  input.type = 'file'; input.multiple = true; input.className = 'hidden'; input.dataset.batchFileInput = 'true';
  input.accept = 'image/*,.psd,.tif,.tiff,.heic,.heif';
  drop.onclick = () => input.click();
  drop.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } };
  input.onchange = () => { addFiles([...input.files]); input.value = ''; };
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('border-primary'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('border-primary'); }));
  drop.addEventListener('drop', (e) => addFiles([...(e.dataTransfer?.files || [])]));
  const picsInfo = document.createElement('div'); picsInfo.className = 'flex items-center justify-between gap-2 text-xs text-muted';
  const count = document.createElement('span'); count.dataset.batchCount = 'true';
  const clear = document.createElement('button'); clear.type = 'button'; clear.dataset.batchClear = 'true'; clear.className = 'text-xs font-bold text-red-400 hover:text-red-300 disabled:opacity-40'; clear.textContent = 'Remove all';
  clear.onclick = () => { if (!running) { files.forEach(releaseFile); files = []; render(); } };
  picsInfo.append(count, clear);
  pics.append(picsLabel, drop, input, picsInfo);

  // 2. tool + settings
  const toolPanel = document.createElement('div'); toolPanel.className = PANEL;
  const toolLabel = document.createElement('label'); toolLabel.className = LABEL; toolLabel.textContent = '2. Tool'; toolLabel.htmlFor = 'batch-tool-select';
  const toolSelect = document.createElement('select');
  toolSelect.id = 'batch-tool-select'; toolSelect.dataset.batchTool = 'true';
  toolSelect.className = 'w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-primary/50';
  const groups = [...new Set(tools.map((t) => t.group))];
  groups.forEach((g) => {
    const og = document.createElement('optgroup'); og.label = g;
    tools.filter((t) => t.group === g).forEach((t) => { const o = document.createElement('option'); o.value = t.slug; o.textContent = t.name; og.appendChild(o); });
    toolSelect.appendChild(og);
  });
  const toolHelp = document.createElement('p'); toolHelp.className = 'text-[11px] text-muted'; toolHelp.dataset.batchToolHelp = 'true';
  const presetRow = document.createElement('div'); presetRow.className = 'flex flex-wrap gap-2'; presetRow.dataset.batchPresets = 'true';
  const presetLabel = document.createElement('div'); presetLabel.className = LABEL; presetLabel.textContent = 'Apply to all';
  BATCH_PRESETS.forEach((p) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = BTN; b.dataset.batchPreset = p.id; b.textContent = p.label;
    b.onclick = () => { if (!running) selectTool(p.slug, p.values); };
    presetRow.appendChild(b);
  });
  const controlsBox = document.createElement('div'); controlsBox.dataset.batchControls = 'true'; controlsBox.className = 'flex flex-col gap-4';
  toolSelect.onchange = () => selectTool(toolSelect.value);
  toolPanel.append(toolLabel, toolSelect, toolHelp, presetLabel, presetRow, controlsBox);

  // 3. run
  const runPanel = document.createElement('div'); runPanel.className = PANEL;
  const runLabel = document.createElement('div'); runLabel.className = LABEL; runLabel.textContent = '3. Run';
  const runRow = document.createElement('div'); runRow.className = 'flex flex-wrap items-center gap-2';
  const runBtn = document.createElement('button'); runBtn.type = 'button'; runBtn.dataset.batchRun = 'true'; runBtn.className = BTN_PRIMARY; runBtn.textContent = 'Process all';
  const cancelBtn = document.createElement('button'); cancelBtn.type = 'button'; cancelBtn.dataset.batchCancel = 'true'; cancelBtn.className = `${BTN} hidden`; cancelBtn.textContent = 'Cancel';
  runRow.append(runBtn, cancelBtn);
  const bar = document.createElement('div'); bar.dataset.batchProgress = 'true'; bar.className = 'h-2 w-full rounded-full bg-white/10 overflow-hidden';
  bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-label', 'Batch progress'); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100'); bar.setAttribute('aria-valuenow', '0');
  const fill = document.createElement('div'); fill.className = 'h-full bg-primary transition-all'; fill.style.width = '0%'; bar.appendChild(fill);
  const summary = document.createElement('p'); summary.dataset.batchSummary = 'true'; summary.className = 'text-xs text-muted'; summary.setAttribute('role', 'status'); summary.setAttribute('aria-live', 'polite');
  runPanel.append(runLabel, runRow, bar, summary);
  left.append(pics, toolPanel, runPanel);

  // results
  const resPanel = document.createElement('div'); resPanel.className = PANEL;
  const resHead = document.createElement('div'); resHead.className = 'flex flex-wrap items-center justify-between gap-2';
  const resLabel = document.createElement('div'); resLabel.className = LABEL; resLabel.textContent = 'Results';
  const zipBtn = document.createElement('button'); zipBtn.type = 'button'; zipBtn.dataset.batchZip = 'true'; zipBtn.className = BTN_PRIMARY; zipBtn.textContent = 'Download all (ZIP)'; zipBtn.disabled = true;
  zipBtn.onclick = downloadZip;
  resHead.append(resLabel, zipBtn);
  const list = document.createElement('ul'); list.dataset.batchList = 'true'; list.className = 'flex flex-col gap-2';
  const empty = document.createElement('p'); empty.dataset.batchEmpty = 'true'; empty.className = 'text-sm text-muted'; empty.textContent = 'Add some pictures to start.';
  resPanel.append(resHead, empty, list);
  right.appendChild(resPanel);
  el.append(top, grid);

  function releaseFile(f) {
    if (f.resultUrl) URL.revokeObjectURL(f.resultUrl);
    if (f.srcUrl) URL.revokeObjectURL(f.srcUrl);
  }

  function selectTool(slug, presetValues) {
    currentTool = tools.find((t) => t.slug === slug) || tools[0];
    toolSelect.value = currentTool.slug;
    toolHelp.textContent = currentTool.description;
    controlsBox.innerHTML = '';
    const target = document.createElement('div'); target.className = 'flex flex-col gap-4';
    controlsBox.appendChild(target);
    controls = mountControls(target, currentTool);
    Object.entries(presetValues || {}).forEach(([k, v]) => setControl(target, k, v));
  }

  function addFiles(picked) {
    if (running) return;
    let skipped = 0; let over = 0;
    for (const file of picked) {
      if (!isPictureFile(file)) { skipped += 1; continue; }
      if (files.length >= MAX_BATCH_FILES) { over += 1; continue; }
      files.push({ id: ++seq, file, name: file.name || `picture-${seq}`, status: 'waiting', error: '', srcUrl: URL.createObjectURL(file), blob: null });
    }
    if (skipped) toast(`${skipped} file${skipped === 1 ? ' was' : 's were'} skipped: not a picture.`, 'warning');
    if (over) toast(`A batch holds up to ${MAX_BATCH_FILES} pictures: ${over} not added.`, 'warning');
    render();
  }

  function setProgress(done, total) {
    const pct = total ? Math.round((done / total) * 100) : 0;
    fill.style.width = `${pct}%`; bar.setAttribute('aria-valuenow', String(pct));
  }

  function counts() {
    const c = { waiting: 0, running: 0, done: 0, failed: 0, cancelled: 0 };
    files.forEach((f) => { c[f.status] += 1; });
    return c;
  }

  function renderRow(f) {
    const li = document.createElement('li');
    li.dataset.batchRow = f.name; li.dataset.status = f.status;
    li.className = 'flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-2';
    const thumb = document.createElement('div'); thumb.className = 'w-14 h-14 shrink-0 rounded-lg bg-white/5 overflow-hidden flex items-center justify-center text-[10px] text-muted';
    if (f.resultUrl && f.type !== 'image/svg+xml') {
      const img = document.createElement('img'); img.src = f.resultUrl; img.alt = `Result for ${f.name}`; img.dataset.batchThumb = 'true'; img.className = 'w-full h-full object-cover';
      thumb.appendChild(img);
    } else thumb.textContent = f.status === 'failed' ? '!' : '…';
    const info = document.createElement('div'); info.className = 'min-w-0 flex-1';
    const name = document.createElement('div'); name.className = 'text-sm font-bold text-white truncate'; name.textContent = f.name; name.title = f.name;
    const st = document.createElement('div'); st.dataset.batchStatus = 'true'; st.className = `text-xs ${STATUS_CLASS[f.status]}`;
    const sizeInfo = f.status === 'done' ? ` · ${formatSize(f.file.size)} → ${formatSize(f.blob.size)}${f.width ? ` · ${f.width}×${f.height}` : ''}` : '';
    st.textContent = f.status === 'failed' ? `${STATUS_TEXT.failed}: ${f.error}` : `${STATUS_TEXT[f.status]}${sizeInfo}`;
    info.append(name, st);
    if (f.status === 'done' && f.note) { const note = document.createElement('div'); note.className = 'text-[11px] text-muted truncate'; note.textContent = f.note; note.title = f.note; info.appendChild(note); }
    li.append(thumb, info);
    if (f.status === 'done') {
      const a = document.createElement('a'); a.dataset.batchDownload = f.name; a.className = BTN; a.textContent = 'Download';
      a.href = f.resultUrl; a.download = f.outName;
      li.appendChild(a);
    } else if (!running && f.status !== 'running') {
      const rm = document.createElement('button'); rm.type = 'button'; rm.className = 'text-xs font-bold text-red-400 hover:text-red-300'; rm.textContent = 'Remove'; rm.setAttribute('aria-label', `Remove ${f.name}`);
      rm.onclick = () => { releaseFile(f); files = files.filter((x) => x.id !== f.id); render(); };
      li.appendChild(rm);
    }
    return li;
  }

  function render() {
    list.innerHTML = '';
    files.forEach((f) => list.appendChild(renderRow(f)));
    empty.classList.toggle('hidden', files.length > 0);
    const c = counts();
    count.textContent = files.length ? `${files.length} picture${files.length === 1 ? '' : 's'}` : 'No pictures yet';
    clear.disabled = running || !files.length;
    runBtn.disabled = running || !files.length;
    runBtn.textContent = running ? 'Working…' : c.done || c.failed ? 'Process again' : 'Process all';
    cancelBtn.classList.toggle('hidden', !running);
    zipBtn.disabled = running || c.done === 0;
    toolSelect.disabled = running;
    presetRow.querySelectorAll('button').forEach((b) => { b.disabled = running; });
    if (c.done || c.failed) summary.textContent = `${c.done} done${c.failed ? `, ${c.failed} failed` : ''}${c.cancelled ? `, ${c.cancelled} cancelled` : ''} of ${files.length}.`;
    else summary.textContent = '';
  }

  async function run() {
    if (running || !files.length) return;
    running = true; abort = new AbortController();
    files.forEach((f) => {
      if (f.resultUrl) URL.revokeObjectURL(f.resultUrl);
      Object.assign(f, { status: 'waiting', error: '', blob: null, resultUrl: null, outName: '', note: '', width: 0, height: 0 });
    });
    const values = controls?.read() || {};
    const slug = currentTool.slug;
    lastRunSlug = slug;
    const taken = new Set();
    setProgress(0, files.length); render();
    const batch = [...files];
    for (let i = 0; i < batch.length; i += 1) {
      const f = batch[i];
      if (abort.signal.aborted) { f.status = 'cancelled'; continue; }
      f.status = 'running'; render(); summary.textContent = `Picture ${i + 1} of ${batch.length}: ${f.name}`;
      try {
        // One picture at a time through runBatch: a failure is reported for that picture only.
        const { results } = await runBatch({ sources: [{ name: f.name, url: f.srcUrl }], slug, values, signal: abort.signal });
        const r = results[0];
        if (r.ok) {
          const ext = r.name.includes('.') ? r.name.slice(r.name.lastIndexOf('.')) : '';
          Object.assign(f, { status: 'done', blob: r.blob, type: r.type, width: r.width, height: r.height, note: r.note || '', outName: uniqueName(`${f.name.replace(/\.[^.]+$/, '')}${ext}`, taken) });
          f.resultUrl = URL.createObjectURL(r.blob);
        } else Object.assign(f, { status: 'failed', error: r.error || 'Failed' });
      } catch (err) {
        if (err?.code === 'cancelled' || abort.signal.aborted) f.status = 'cancelled';
        else Object.assign(f, { status: 'failed', error: err?.message || 'Failed' });
      }
      setProgress(batch.filter((x) => x.status === 'done' || x.status === 'failed').length, batch.length);
      render();
    }
    const cancelled = abort.signal.aborted;
    running = false; abort = null;
    batch.forEach((f) => { if (f.status === 'waiting' || f.status === 'running') f.status = 'cancelled'; });
    render();
    const c = counts();
    if (cancelled) toast('Batch cancelled.', 'info');
    else if (c.failed) toast(`${c.done} done, ${c.failed} failed. The ZIP has the ${c.done} that worked.`, c.done ? 'warning' : 'error');
    else toast(`All ${c.done} pictures are ready.`, 'success');
  }
  runBtn.onclick = run;
  cancelBtn.onclick = () => abort?.abort();

  async function downloadZip() {
    const ready = files.filter((f) => f.status === 'done' && f.blob);
    if (!ready.length) return;
    const entries = [];
    for (const f of ready) entries.push({ name: f.outName, bytes: new Uint8Array(await f.blob.arrayBuffer()) });
    const blob = new Blob([buildZip(entries)], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${lastRunSlug}-batch.zip`; a.dataset.batchZipLink = 'true';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  selectTool(tools[0].slug);
  render();

  return {
    element: el,
    tools,
    open() { el.classList.remove('hidden'); el.classList.add('flex'); },
    close() { el.classList.add('hidden'); el.classList.remove('flex'); },
    destroy() { abort?.abort(); files.forEach(releaseFile); files = []; },
    // exposed for tests
    get files() { return files; },
  };
}
