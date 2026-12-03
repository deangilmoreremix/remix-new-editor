// @vitest-environment jsdom
// Edit Studio: the Batch view (one free tool over many pictures, results as a ZIP).
import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('../lib/muapi.js', () => ({
  muapi: { generateI2I: vi.fn(async () => ({ url: 'https://cdn.muapi.ai/result.png' })) },
}));
vi.mock('../lib/freeImageEdit/index.js', async (importOriginal) => ({
  ...(await importOriginal()),
  runFreeEdit: vi.fn(async (slug, { sourceUrl }) => {
    if (/bad/.test(sourceUrl)) throw Object.assign(new Error('This file is not an image the browser can open.'), { code: 'decode' });
    return { blob: new Blob([`result of ${sourceUrl}`], { type: 'image/png' }), url: `blob:result-${sourceUrl}`, width: 10, height: 10, type: 'image/png', note: '' };
  }),
}));
vi.mock('../lib/generationHistory.js', () => ({ registerGeneration: vi.fn() }));
vi.mock('../lib/studioChrome.js', () => ({ mountStudioChrome: vi.fn() }));
vi.mock('../components/AuthModal.js', () => ({ AuthModal: vi.fn() }));
vi.mock('../components/personalize/personalizePopover.js', () => ({ replaceTokensInPrompt: (text) => text }));
vi.mock('../lib/attachmentToolbar.js', () => ({ createAttachmentToolbar: vi.fn(() => ({})) }));
vi.mock('../lib/loading.js', () => ({ showToast: vi.fn() }));
vi.mock('../lib/thumbnails.js', () => ({
  createEditorBanner: vi.fn(() => document.createElement('div')),
  demoteBannerHeading: vi.fn((el) => {
    const h = el.querySelector('h1');
    if (h) { const d = document.createElement('div'); d.textContent = h.textContent; h.replaceWith(d); }
    return el;
  }),
  getToolThumbnail: (id) => `/thumbnails/tools/${id}.webp`,
  createThumbnailImg: (src, alt) => Object.assign(document.createElement('img'), { src, alt }),
  createStudioHeader: (_id, title, subtitle) => {
    const el = document.createElement('div');
    el.innerHTML = '<h2></h2><p></p>';
    el.querySelector('h2').textContent = title;
    el.querySelector('p').textContent = subtitle;
    return el;
  },
}));
const pickers = [];
vi.mock('../components/UploadPicker.js', () => ({
  createUploadPicker: vi.fn((opts) => {
    const picker = {
      opts,
      trigger: document.createElement('button'),
      panel: document.createElement('div'),
      reset: vi.fn(),
      setMaxImages: vi.fn(),
    };
    pickers.push(picker);
    return picker;
  }),
}));
vi.mock('../lib/muapiStudioMedia.js', () => ({
  resolveMuapiMediaRef: vi.fn(async (ref) => ref.url),
  resolveMuapiMediaRefs: vi.fn(async (refs) => refs.map((ref) => ref.url)),
  ingestStudioUpload: vi.fn(),
}));

import { EditStudio } from '../components/EditStudio.js';
import { runFreeEdit } from '../lib/freeImageEdit/index.js';
import { getBatchToolSlugs, BATCH_PRESETS, isPictureFile } from '../components/edit/batchView.js';
import { FREE_ENGINE_TOOLS } from '../lib/freeImageEdit/index.js';

// jsdom's Blob has no arrayBuffer(); real browsers do.
if (!Blob.prototype.arrayBuffer) {
  Blob.prototype.arrayBuffer = function arrayBuffer() {
    return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsArrayBuffer(this); });
  };
}

let urlCounter = 0;
const created = new Map(); // object URL -> Blob
beforeEach(() => {
  runFreeEdit.mockReset();
  runFreeEdit.mockImplementation(async (slug, { sourceUrl }) => {
    if (/bad/.test(sourceUrl)) throw Object.assign(new Error('This file is not an image the browser can open.'), { code: 'decode' });
    return { blob: new Blob([`result of ${sourceUrl}`], { type: 'image/png' }), url: `blob:result-${sourceUrl}`, width: 10, height: 10, type: 'image/png', note: '' };
  });
  window.history.replaceState(null, '', '/#/edit');
  URL.createObjectURL = vi.fn((blob) => { urlCounter += 1; const u = urlCounter && `blob:${blob instanceof File ? `src-${blob.name}` : `r${urlCounter}`}`; created.set(u, blob); return u; });
  URL.revokeObjectURL = vi.fn();
});

function mount() {
  pickers.length = 0;
  const el = EditStudio();
  document.body.innerHTML = '';
  document.body.appendChild(el);
  return el;
}
const q = (el, name) => el.querySelector(`[data-batch-${name}]`);
const file = (name, type = 'image/jpeg') => new File([`data of ${name}`], name, { type });
function addFiles(el, files) {
  const input = q(el, 'file-input');
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  input.dispatchEvent(new Event('change'));
}
const rows = (el) => [...el.querySelectorAll('[data-batch-row]')];

describe('Batch card and view', () => {
  test('the gallery has a Batch card with its own attribute; the 16 paid tools and the free-tool grid counts do not change', () => {
    const el = mount();
    const card = el.querySelector('[data-edit-batch="card"]');
    expect(card).toBeTruthy();
    expect(el.querySelectorAll('[data-edit-tool]').length).toBe(16);
    expect(el.querySelectorAll('[data-edit-free-tool]').length).toBe(FREE_ENGINE_TOOLS.length);
    expect(el.querySelector('[data-batch-view]')).toBeNull(); // built only when opened
  });

  test('clicking it opens the batch view (own URL), back returns to the gallery', () => {
    const el = mount();
    el.querySelector('[data-edit-batch="card"]').click();
    const view = q(el, 'view');
    expect(view.classList.contains('hidden')).toBe(false);
    expect(el.querySelector('[data-edit-view="gallery"]').classList.contains('hidden')).toBe(true);
    expect(new URLSearchParams(window.location.search).get('tool')).toBe('batch');
    q(el, 'back').click();
    expect(view.classList.contains('hidden')).toBe(true);
    expect(el.querySelector('[data-edit-view="gallery"]').classList.contains('hidden')).toBe(false);
    expect(new URLSearchParams(window.location.search).get('tool')).toBeNull();
  });

  test('a link to ?tool=batch opens it directly', () => {
    window.history.replaceState(null, '', '/?tool=batch#/edit');
    const el = mount();
    expect(q(el, 'view').classList.contains('hidden')).toBe(false);
  });

  test('lists every pixel tool plus Compress & Convert, Remove Metadata and Apply LUT, and nothing else', () => {
    const el = mount();
    el.querySelector('[data-edit-batch="card"]').click();
    const slugs = [...q(el, 'tool').querySelectorAll('option')].map((o) => o.value);
    expect(slugs).toEqual(getBatchToolSlugs());
    expect(slugs).toEqual(expect.arrayContaining(['resize', 'adjust-colors', 'apply-lut', 'compress-convert', 'remove-metadata']));
    expect(slugs).not.toContain('add-text');
    expect(slugs).not.toContain('vectorize');
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs.length).toBe(FREE_ENGINE_TOOLS.filter((t) => t.kind === 'pixels').length + 2);
  });

  test('renders the chosen tool controls with the studio renderer, including show-when', () => {
    const el = mount();
    el.querySelector('[data-edit-batch="card"]').click();
    const select = q(el, 'tool');
    select.value = 'apply-lut'; select.dispatchEvent(new Event('change'));
    const controls = q(el, 'controls');
    expect(controls.querySelector('[data-control-key="look"]')).toBeTruthy();
    expect(controls.querySelector('[data-control-wrap="lutText"]').classList.contains('hidden')).toBe(true);
    const look = controls.querySelector('[data-control-key="look"]');
    look.value = 'My own LUT (.cube file)'; look.dispatchEvent(new Event('change', { bubbles: true }));
    expect(controls.querySelector('[data-control-wrap="lutText"]').classList.contains('hidden')).toBe(false);
  });

  test('"Apply to all" presets pick the tool and set its values', () => {
    const el = mount();
    el.querySelector('[data-edit-batch="card"]').click();
    el.querySelector('[data-batch-preset="resize-1080"]').click();
    expect(q(el, 'tool').value).toBe('resize');
    expect(q(el, 'controls').querySelector('[data-control-key="mode"]').value).toBe('Longest side in pixels');
    expect(q(el, 'controls').querySelector('[data-control-key="edge"]').value).toBe('1080');
    el.querySelector('[data-batch-preset="webp"]').click();
    expect(q(el, 'tool').value).toBe('compress-convert');
    expect(q(el, 'controls').querySelector('[data-control-key="format"]').value).toBe('WebP');
    expect(BATCH_PRESETS.every((p) => getBatchToolSlugs().includes(p.slug))).toBe(true);
  });

  test('accepts pictures (including PSD / TIFF by extension) and skips other files', () => {
    expect(isPictureFile(file('a.jpg'))).toBe(true);
    expect(isPictureFile(file('a.PSD', ''))).toBe(true);
    expect(isPictureFile(file('a.tiff', ''))).toBe(true);
    expect(isPictureFile(file('notes.txt', 'text/plain'))).toBe(false);
    const el = mount();
    el.querySelector('[data-edit-batch="card"]').click();
    addFiles(el, [file('a.jpg'), file('notes.txt', 'text/plain'), file('layered.psd', '')]);
    expect(rows(el).map((r) => r.dataset.batchRow)).toEqual(['a.jpg', 'layered.psd']);
    expect(q(el, 'count').textContent).toBe('2 pictures');
  });

  test('drag and drop adds files too', () => {
    const el = mount();
    el.querySelector('[data-edit-batch="card"]').click();
    const ev = new Event('drop', { bubbles: true, cancelable: true });
    ev.dataTransfer = { files: [file('dropped.png', 'image/png')] };
    q(el, 'dropzone').dispatchEvent(ev);
    expect(rows(el).map((r) => r.dataset.batchRow)).toEqual(['dropped.png']);
  });

  test('runs the chosen tool over every picture; a bad one fails with its error and the others still finish', async () => {
    const el = mount();
    el.querySelector('[data-edit-batch="card"]').click();
    el.querySelector('[data-batch-preset="resize-1080"]').click();
    addFiles(el, [file('one.jpg'), file('bad.jpg'), file('three.png', 'image/png')]);
    q(el, 'run').click();
    await vi.waitFor(() => expect(q(el, 'run').textContent).toBe('Process again'));
    expect(runFreeEdit).toHaveBeenCalledTimes(3);
    expect(runFreeEdit.mock.calls.map((c) => c[0])).toEqual(['resize', 'resize', 'resize']);
    expect(runFreeEdit.mock.calls[0][1].values).toMatchObject({ mode: 'Longest side in pixels', edge: 1080 });
    expect(rows(el).map((r) => r.dataset.status)).toEqual(['done', 'failed', 'done']);
    const bad = rows(el)[1];
    expect(bad.textContent).toContain('Failed: This file is not an image the browser can open.');
    expect(rows(el)[0].querySelector('[data-batch-thumb]')).toBeTruthy();
    expect(rows(el)[0].querySelector('[data-batch-download]').getAttribute('download')).toBe('one.png');
    expect(q(el, 'summary').textContent).toBe('2 done, 1 failed of 3.');
    expect(q(el, 'progress').getAttribute('aria-valuenow')).toBe('100');
  });

  test('pictures are processed one after the other, not all at once', async () => {
    let active = 0; let maxActive = 0;
    runFreeEdit.mockImplementation(async () => {
      active += 1; maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 5));
      active -= 1;
      return { blob: new Blob(['x'], { type: 'image/png' }), url: 'blob:x', width: 1, height: 1, type: 'image/png' };
    });
    const el = mount();
    el.querySelector('[data-edit-batch="card"]').click();
    addFiles(el, [file('a.jpg'), file('b.jpg'), file('c.jpg')]);
    q(el, 'run').click();
    await vi.waitFor(() => expect(q(el, 'run').textContent).toBe('Process again'));
    expect(maxActive).toBe(1);
  });

  test('offers the ZIP of everything that worked, with the right files inside', async () => {
    const el = mount();
    el.querySelector('[data-edit-batch="card"]').click();
    expect(q(el, 'zip').disabled).toBe(true);
    addFiles(el, [file('one.jpg'), file('bad.jpg'), file('same.jpg'), file('same.jpg')]);
    q(el, 'run').click();
    await vi.waitFor(() => expect(q(el, 'zip').disabled).toBe(false));
    let clicked = null;
    const spy = vi.spyOn(window.HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { clicked = { href: this.href, name: this.download }; });
    q(el, 'zip').click();
    await vi.waitFor(() => expect(clicked).toBeTruthy());
    spy.mockRestore();
    expect(clicked.name).toBe('crop-rotate-batch.zip');
    const zip = created.get(clicked.href.replace(/^.*(blob:)/, '$1'));
    const bytes = new Uint8Array(await zip.arrayBuffer());
    expect([bytes[0], bytes[1]]).toEqual([0x50, 0x4b]);
    const text = new TextDecoder().decode(bytes);
    for (const name of ['one.png', 'same.png', 'same (2).png']) expect(text).toContain(name);
    expect(text).not.toContain('bad.jpg');
    expect(text).not.toContain('bad.png');
  });

  test('Cancel stops after the current picture and leaves the rest cancelled', async () => {
    let release;
    runFreeEdit.mockImplementation(() => new Promise((resolve) => { release = () => resolve({ blob: new Blob(['x'], { type: 'image/png' }), url: 'blob:x', width: 1, height: 1, type: 'image/png' }); }));
    const el = mount();
    el.querySelector('[data-edit-batch="card"]').click();
    addFiles(el, [file('a.jpg'), file('b.jpg'), file('c.jpg')]);
    q(el, 'run').click();
    await vi.waitFor(() => expect(runFreeEdit).toHaveBeenCalledTimes(1));
    expect(q(el, 'cancel').classList.contains('hidden')).toBe(false);
    q(el, 'cancel').click();
    release();
    await vi.waitFor(() => expect(q(el, 'cancel').classList.contains('hidden')).toBe(true));
    expect(runFreeEdit).toHaveBeenCalledTimes(1);
    expect(rows(el).map((r) => r.dataset.status)).toEqual(['done', 'cancelled', 'cancelled']);
  });
});
